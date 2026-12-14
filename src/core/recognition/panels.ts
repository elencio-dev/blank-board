import { colorDistance, pageColor, pixelAt, toHex, type Raster, type Rgb } from './raster';
import type { ShapeType } from './shapes';

/** A region of one flat colour with no outline of its own, as in infographics: coloured bands and cards. */
export interface Panel {
  type: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color: Rgb;
  fill: string;
  /** Share of the panel's extent that is really its colour (the rest is text or icons on top). */
  fillRatio: number;
}

const TOLERANCE = 30; // how far (sum of channel differences) a pixel may be from the seed and still be "the same colour"
const MIN_SIDE = 24;
const MIN_SURROUND_DISTANCE = 24;

const nearestType = (ratio: number): ShapeType | null => (ratio >= 0.9 ? 'rectangle' : null);

/** How well the row-by-row width of a region follows an ellipse or a diamond (0 = perfectly). */
function profileError(spans: Int32Array, bh: number, bw: number, kind: 'ellipse' | 'diamond'): number {
  const [a, b] = [bw / 2, bh / 2];
  let total = 0;
  let n = 0;
  for (let row = 0; row < bh; row += Math.max(1, Math.floor(bh / 40))) {
    const dy = Math.abs(row + 0.5 - b) / b;
    const expected = kind === 'ellipse' ? a * Math.sqrt(Math.max(0, 1 - dy * dy)) : a * (1 - dy);
    total += Math.abs((spans[row * 2 + 1]! - spans[row * 2]! + 1) / 2 - expected) / a;
    n++;
  }
  return total / n;
}

/**
 * Finds the flat-coloured regions big enough to be panels. `labels` gives, for every pixel, the panel
 * it lies on (text and icons on a panel included; the smallest nested panel wins) or -1 for page, so
 * the ink step can judge text against the colour it sits on.
 */
export function findPanels(img: Raster): { panels: Panel[]; labels: Int32Array } {
  const { width, height } = img;
  const page = pageColor(img);
  const minArea = Math.max(500, 0.003 * width * height);
  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const found: Array<{ panel: Panel; spans: Int32Array; hull: number }> = [];

  for (let seed = 0; seed < seen.length; seed++) {
    if (seen[seed]) continue;
    const sx = seed % width;
    const sy = (seed - sx) / width;
    const color = pixelAt(img, sx, sy);
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    seen[seed] = 1;
    let [x0, y0, x1, y1] = [sx, sy, sx, sy];
    let border = false;
    while (head < tail) {
      const p = queue[head++]!;
      const x = p % width;
      const y = (p - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) border = true;
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1]) {
        if (q < 0 || seen[q]) continue;
        const c = pixelAt(img, q % width, Math.floor(q / width));
        if (Math.abs(c[0] - color[0]) + Math.abs(c[1] - color[1]) + Math.abs(c[2] - color[2]) <= TOLERANCE) {
          seen[q] = 1;
          queue[tail++] = q;
        }
      }
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (tail < minArea || bw < MIN_SIDE || bh < MIN_SIDE) continue;
    if (border && colorDistance(color, page) < MIN_SURROUND_DISTANCE) continue; // that is the page itself

    // Colour just outside the region must differ, or it is not a separate thing.
    const around: Rgb[] = [];
    const cx = Math.round((x0 + x1) / 2);
    const cy = Math.round((y0 + y1) / 2);
    for (const [px, py] of [[x0 - 3, cy], [x1 + 3, cy], [cx, y0 - 3], [cx, y1 + 3]] as const) if (px >= 0 && py >= 0 && px < width && py < height) around.push(pixelAt(img, px, py));
    if (around.length && around.filter((c) => colorDistance(c, color) >= MIN_SURROUND_DISTANCE).length < Math.ceil(around.length / 2)) continue;

    // Row by row extent: lets the shape be told apart, and covers text sitting on the panel.
    const spans = new Int32Array(bh * 2);
    for (let r = 0; r < bh; r++) (spans[r * 2] = width), (spans[r * 2 + 1] = -1);
    for (let i = 0; i < tail; i++) {
      const p = queue[i]!;
      const x = p % width;
      const row = (p - x) / width - y0;
      if (x < spans[row * 2]!) spans[row * 2] = x;
      if (x > spans[row * 2 + 1]!) spans[row * 2 + 1] = x;
    }
    let hull = 0;
    for (let r = 0; r < bh; r++) if (spans[r * 2 + 1]! >= spans[r * 2]!) hull += spans[r * 2 + 1]! - spans[r * 2]! + 1;
    const fillRatio = tail / hull;
    if (fillRatio < 0.3) continue; // a ring: the outline of a shape, not a panel
    const ratio = hull / (bw * bh);
    let type = nearestType(ratio);
    if (!type && ratio >= 0.55 && profileError(spans, bh, bw, 'ellipse') < 0.1) type = 'ellipse';
    if (!type && ratio >= 0.35 && ratio < 0.65 && profileError(spans, bh, bw, 'diamond') < 0.1) type = 'diamond';
    if (!type) continue;

    found.push({ panel: { type, x: x0, y: y0, width: bw, height: bh, color, fill: toHex(color), fillRatio }, spans, hull: type === 'rectangle' ? bw * bh : hull });
  }

  found.sort((a, b) => b.hull - a.hull);
  const labels = new Int32Array(width * height).fill(-1);
  found.forEach(({ panel, spans }, index) => {
    for (let r = 0; r < panel.height; r++) for (let x = spans[r * 2]!; x <= spans[r * 2 + 1]!; x++) labels[(panel.y + r) * width + x] = index;
    // A rectangle owns its whole box, so text and icons inside it count as on the panel.
    if (panel.type === 'rectangle') for (let r = 0; r < panel.height; r++) labels.fill(index, (panel.y + r) * width + panel.x, (panel.y + r) * width + panel.x + panel.width);
  });
  return { panels: found.map((f) => f.panel), labels };
}
