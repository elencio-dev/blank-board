import { labelBackground, type Hole } from './regions';
import { colorDistance, medianColor, pixelAt, toHex, type Ink, type Rgb } from './raster';

export type ShapeType = 'rectangle' | 'ellipse' | 'diamond';

/** A closed shape found in the image. The box is the centre line of its outline, in image pixels. */
export interface ShapeDetection {
  type: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeWidth: number;
  strokeColor: string;
  backgroundColor: string;
  /** 0..1: how much of the ideal outline is really there. */
  confidence: number;
  /** Other shapes that fit almost as well (an ellipse and a rounded rectangle can look alike). */
  alternatives?: ShapeType[];
  /** Rectangles with round corners: the radius, in pixels. Absent when the corners are square. */
  radius?: number;
  /** The page inside the outline. */
  inside: { x: number; y: number; width: number; height: number };
}

const MIN_COVERAGE = 0.8;
const ALT_MARGIN = 0.1;
const TYPES: ShapeType[] = ['rectangle', 'ellipse', 'diamond']; // a tie goes to the first

export type Pt = readonly [number, number];

/** Points spread along the ideal outline of a shape whose centre-line box is (x, y, w, h). */
export function outline(type: ShapeType, x: number, y: number, w: number, h: number): Pt[] {
  const step = 3;
  const out: Pt[] = [];
  const segment = (a: Pt, b: Pt) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 0; i < n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  };
  if (type === 'ellipse') {
    const a = w / 2;
    const b = h / 2;
    const n = Math.max(48, Math.ceil((Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))) / step));
    for (let i = 0; i < n; i++) out.push([x + a + a * Math.cos((2 * Math.PI * i) / n), y + b + b * Math.sin((2 * Math.PI * i) / n)]);
    return out;
  }
  const corners: Pt[] =
    type === 'rectangle'
      ? [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
      : [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]];
  corners.forEach((c, i) => segment(c, corners[(i + 1) % 4]!));
  return out;
}

/** The first ink pixel within `r` of (x, y), if any. */
function inkAround(ink: Ink, x: number, y: number, r: number): Rgb | null {
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const px = cx + dx;
      const py = cy + dy;
      if (px >= 0 && py >= 0 && px < ink.width && py < ink.height && ink.mask[py * ink.width + px]) return pixelAt(ink.raster, px, py);
    }
  return null;
}

/** Thickness of the outline just outside the hole, measured along rows and columns. */
function outlineThickness(ink: Ink, labels: Int32Array, hole: Hole): number {
  const { width, height, mask } = ink;
  const w = hole.x1 - hole.x0 + 1;
  const h = hole.y1 - hole.y0 + 1;
  const found: number[] = [];
  const walk = (x: number, y: number, dx: number, dy: number) => {
    let n = 0;
    while (n < 40 && x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x]) {
      n++;
      x += dx;
      y += dy;
    }
    if (n > 0) found.push(n);
  };
  for (const f of [0.35, 0.5, 0.65]) {
    const row = Math.round(hole.y0 + h * f);
    let left = hole.x0;
    while (left <= hole.x1 && labels[row * width + left] !== hole.id) left++;
    let right = hole.x1;
    while (right >= hole.x0 && labels[row * width + right] !== hole.id) right--;
    walk(left - 1, row, -1, 0);
    walk(right + 1, row, 1, 0);
    const col = Math.round(hole.x0 + w * f);
    let top = hole.y0;
    while (top <= hole.y1 && labels[top * width + col] !== hole.id) top++;
    let bottom = hole.y1;
    while (bottom >= hole.y0 && labels[bottom * width + col] !== hole.id) bottom--;
    walk(col, top - 1, 0, -1);
    walk(col, bottom + 1, 0, 1);
  }
  // The smallest reading: an arrow leaving the box makes some readings too long.
  return found.length ? Math.min(...found) : 1;
}

/**
 * Three or more small shapes side by side with hardly any gap are the counters of letters in a line of
 * text ("o", "d", "e"...), not boxes of a diagram, which are bigger and leave room for arrows.
 */
function dropLetterRuns(shapes: ShapeDetection[], longestSide: number): ShapeDetection[] {
  const small = shapes.filter((s) => Math.min(s.width, s.height) <= 0.07 * longestSide).sort((a, b) => a.x - b.x);
  const drop = new Set<ShapeDetection>();
  let run: ShapeDetection[] = [];
  const flush = () => {
    if (run.length >= 3) run.forEach((s) => drop.add(s));
    run = [];
  };
  for (const s of small) {
    const last = run[run.length - 1];
    const tall = last ? Math.max(last.height, s.height) : 0;
    const sameLine = last && Math.abs(s.y + s.height / 2 - (last.y + last.height / 2)) <= 0.6 * tall;
    const close = last && s.x - (last.x + last.width) <= 1.0 * tall;
    if (!(sameLine && close)) flush();
    run.push(s);
  }
  flush();
  return shapes.filter((s) => !drop.has(s));
}

/**
 * How round the corners of a rectangle are. Along each diagonal the outline of a rounded corner sits at
 * r·(√2−1) from the sharp corner; the stroke is measured by where its ink starts and stops on that line.
 */
export function cornerRadius(ink: Ink, x: number, y: number, w: number, h: number, stroke: number): number {
  const { width, height, mask } = ink;
  const limit = Math.min(w, h) / 2;
  const radii: number[] = [];
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) {
    let first = -1;
    let last = -1;
    for (let d = 0; d <= limit * Math.SQRT2; d += 0.5) {
      const px = Math.round(cx + (sx * d) / Math.SQRT2);
      const py = Math.round(cy + (sy * d) / Math.SQRT2);
      const on = px >= 0 && py >= 0 && px < width && py < height && mask[py * width + px] === 1;
      if (on && first < 0) first = d;
      if (on) last = d;
      else if (first >= 0) break;
    }
    if (first < 0) return 0;
    radii.push(((first + last) / 2) / (Math.SQRT2 - 1));
  }
  radii.sort((a, b) => a - b);
  const mid = (radii[1]! + radii[2]!) / 2;
  const agree = radii.filter((r) => Math.abs(r - mid) <= 0.3 * mid).length;
  return agree >= 3 && mid >= 3 * stroke && mid <= limit * 1.05 ? Math.round(mid) : 0;
}

export function detectShapes(ink: Ink): ShapeDetection[] {
  const { width, height } = ink;
  const { labels, holes } = labelBackground(ink.mask, width, height);
  // Smaller than this is a letter's counter, not a shape.
  const minInside = Math.max(16, 0.02 * Math.max(width, height));
  const found: ShapeDetection[] = [];
  for (const hole of holes) {
    const iw = hole.x1 - hole.x0 + 1;
    const ih = hole.y1 - hole.y0 + 1;
    if (hole.border || iw < minInside || ih < minInside || hole.area / (iw * ih) < 0.2) continue;

    const t = outlineThickness(ink, labels, hole);
    const x = hole.x0 - t / 2;
    const y = hole.y0 - t / 2;
    const w = iw + t;
    const h = ih + t;
    const r = Math.max(2, Math.ceil(t * 0.75) + 1);

    const scored = TYPES.map((type) => {
      const points = outline(type, x, y, w, h);
      const colors: Rgb[] = [];
      for (const p of points) {
        const c = inkAround(ink, p[0], p[1], r);
        if (c) colors.push(c);
      }
      return { type, coverage: colors.length / points.length, colors };
    }).sort((a, b) => b.coverage - a.coverage || TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
    const best = scored[0]!;
    if (best.coverage < MIN_COVERAGE) continue;

    // Fill: the page colour inside the outline, unless it is the colour of the page itself.
    const samples: Rgb[] = [];
    const stride = Math.max(1, Math.floor(Math.sqrt((iw * ih) / 1500)));
    for (let py = hole.y0; py <= hole.y1; py += stride)
      for (let px = hole.x0; px <= hole.x1; px += stride) if (labels[py * width + px] === hole.id) samples.push(pixelAt(ink.raster, px, py));
    const fill = samples.length ? medianColor(samples) : ink.background;

    const alternatives = scored.slice(1).filter((s) => s.coverage >= MIN_COVERAGE && s.coverage >= best.coverage - ALT_MARGIN).map((s) => s.type);
    const radius = best.type === 'rectangle' ? cornerRadius(ink, x, y, w, h, t) : 0;
    found.push({
      type: best.type,
      x,
      y,
      width: w,
      height: h,
      strokeWidth: t,
      strokeColor: toHex(medianColor(best.colors)),
      backgroundColor: colorDistance(fill, ink.background) < 24 ? 'transparent' : toHex(fill),
      confidence: Math.min(1, best.coverage),
      ...(alternatives.length ? { alternatives } : {}),
      ...(radius ? { radius } : {}),
      inside: { x: hole.x0, y: hole.y0, width: iw, height: ih },
    });
  }
  return dropLetterRuns(found, Math.max(width, height));
}
