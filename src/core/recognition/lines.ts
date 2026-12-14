import { dilate, labelInk } from './regions';
import type { Ink } from './raster';
import { medianColor, pixelAt, toHex } from './raster';
import { outline, type Pt, type ShapeDetection } from './shapes';

/** A line or arrow found in the image. Points are image pixels, the head (if any) at the last one. */
export interface LineDetection {
  points: Pt[];
  arrow: boolean;
  /** Only right angles: the corners are snapped so every leg is exactly horizontal or vertical. */
  elbow: boolean;
  strokeWidth: number;
  strokeColor: string;
  dashed: boolean;
  /** Ink was found at both ends, so the other head was dropped. */
  twoHeaded: boolean;
  confidence: number;
  /** Set when the stroke is one smooth arc (then `points` has just its two ends): see `curve` on arrows in the editor. */
  curve?: number;
  /** Dashed, but the pieces are too uneven for a dash pattern: probably scraps of other things strung together. */
  irregular?: boolean;
}

const GAP = 4; // dashes closer than this (px, each side) are read as one line
const MIN_LENGTH = 25;
const MAX_VERTICES = 6;
const HEAD_RADIUS = 10;
const HEAD_RATIO = 1.4;
const MIN_CURVE = 0.12; // below this sag (share of the length) a stroke is just straight
const MAX_CURVE_FIT = 1.5;
const KEEP_AWAY = 8; // ink this close to a line's centre line belongs to it; further is something else (a label)

/**
 * Fits the editor's curve (a quadratic whose control point is beside the middle of the chord) to a path:
 * in the chord's frame that is a parabola, so one least-squares number says how far it bulges.
 * `curve` is positive to the right of the direction of travel on screen. Null when it does not fit.
 */
function fitCurve(path: readonly Pt[], a: Pt, b: Pt): number | null {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < MIN_LENGTH) return null;
  const ux = (b[0] - a[0]) / length;
  const uy = (b[1] - a[1]) / length;
  let num = 0;
  let den = 0;
  const samples = path.map((p) => {
    const s = Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / length));
    const v = (p[0] - a[0]) * -uy + (p[1] - a[1]) * ux; // the same side as the editor's normal (−dy, dx)
    const w = 4 * s * (1 - s);
    num += v * w;
    den += w * w;
    return { v, w };
  });
  if (den === 0) return null;
  const h = num / den;
  const rms = Math.sqrt(samples.reduce((sum, q) => sum + (q.v - h * q.w) ** 2, 0) / samples.length);
  const curve = (2 * h) / length;
  if (Math.abs(curve) < MIN_CURVE || Math.abs(curve) > MAX_CURVE_FIT || rms > Math.max(2.5, 0.025 * length)) return null;
  return curve;
}

/**
 * Is this a dash pattern? Along the path, the pieces of ink and the gaps between them should each be of
 * about one size. Text and strays strung together give very different pieces.
 */
export function evenDashes(hits: readonly boolean[]): boolean {
  const runs: Array<{ ink: boolean; length: number }> = [];
  for (const hit of hits) {
    const last = runs[runs.length - 1];
    if (last && last.ink === hit) last.length++;
    else runs.push({ ink: hit, length: 1 });
  }
  // The first and last pieces are cut by the ends of the path: judge the ones in between.
  const middle = runs.slice(1, -1);
  const spread = (xs: number[]) => {
    if (xs.length < 2) return 0;
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return mean === 0 ? 0 : Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length) / mean;
  };
  return spread(middle.filter((r) => r.ink).map((r) => r.length)) <= 0.85 && spread(middle.filter((r) => !r.ink).map((r) => r.length)) <= 0.7;
}

/** Thins a blob to a 1px skeleton (Zhang-Suen). `m` has a 1px empty margin. */
function skeletonize(m: Uint8Array, w: number, h: number): void {
  const at = (x: number, y: number) => m[y * w + x]!;
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const remove: number[] = [];
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          if (!at(x, y)) continue;
          const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
          const ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          const n = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          let transitions = 0;
          for (let i = 0; i < 8; i++) if (ring[i] === 0 && ring[i + 1] === 1) transitions++;
          if (n < 2 || n > 6 || transitions !== 1) continue;
          const ok = pass === 0 ? p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0 : p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0;
          if (ok) remove.push(y * w + x);
        }
      for (const i of remove) m[i] = 0;
      if (remove.length) changed = true;
    }
  }
}

/** The longest path through a skeleton, as pixel coordinates (found by two sweeps of breadth-first search). */
function longestPath(m: Uint8Array, w: number, h: number): Pt[] {
  const start = m.indexOf(1);
  if (start < 0) return [];
  const sweep = (from: number) => {
    const parent = new Int32Array(w * h).fill(-2);
    const queue = [from];
    parent[from] = -1;
    let far = from;
    for (let head = 0; head < queue.length; head++) {
      const p = queue[head]!;
      far = p;
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const q = (y + dy) * w + x + dx;
          if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && m[q] && parent[q] === -2) {
            parent[q] = p;
            queue.push(q);
          }
        }
    }
    return { far, parent };
  };
  const first = sweep(start);
  const second = sweep(first.far);
  const path: Pt[] = [];
  for (let p = second.far; p >= 0; p = second.parent[p]!) path.push([p % w, Math.floor(p / w)]);
  return path;
}

/** Ramer-Douglas-Peucker: the fewest points that stay within `eps` of the path. */
function simplify(points: readonly Pt[], eps: number): Pt[] {
  if (points.length < 3) return [...points];
  const [a, b] = [points[0]!, points[points.length - 1]!];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
    if (d > worst) (worst = d), (at = i);
  }
  if (worst <= eps) return [a, b];
  return [...simplify(points.slice(0, at + 1), eps).slice(0, -1), ...simplify(points.slice(at), eps)];
}

const pathLength = (pts: readonly Pt[]) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]) : 0), 0);

/** If every leg is near horizontal or vertical, returns the points with the corners made exact. */
function snapToRightAngles(pts: readonly Pt[]): Pt[] | null {
  if (pts.length < 3) return null;
  const legs = pts.slice(1).map((p, i) => {
    const dx = p[0] - pts[i]![0];
    const dy = p[1] - pts[i]![1];
    if (Math.abs(dy) <= Math.abs(dx) * 0.18) return 'h' as const;
    if (Math.abs(dx) <= Math.abs(dy) * 0.18) return 'v' as const;
    return null;
  });
  if (legs.some((l) => l === null)) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  legs.forEach((leg, i) => {
    if (leg === 'h') ys[i] = ys[i + 1] = (ys[i]! + ys[i + 1]!) / 2;
    else xs[i] = xs[i + 1] = (xs[i]! + xs[i + 1]!) / 2;
  });
  return pts.map((_, i): Pt => [xs[i]!, ys[i]!]);
}

/**
 * Finds the lines and arrows: whatever ink is left once the outlines of the shapes are taken away and
 * is long and thin. Also returns the ink that belongs to neither (text, icons) for the text step.
 */
export function detectLines(ink: Ink, shapes: readonly ShapeDetection[]): { lines: LineDetection[]; leftover: Uint8Array } {
  const { width, height } = ink;
  const residual = Uint8Array.from(ink.mask);
  const erase = (cx: number, cy: number, r: number, from: Uint8Array = residual) => {
    for (let y = Math.max(0, Math.round(cy) - r); y <= Math.min(height - 1, Math.round(cy) + r); y++)
      for (let x = Math.max(0, Math.round(cx) - r); x <= Math.min(width - 1, Math.round(cx) + r); x++) from[y * width + x] = 0;
  };
  for (const s of shapes) {
    const r = Math.ceil(s.strokeWidth / 2) + 2;
    for (const p of outline(s.type, s.x, s.y, s.width, s.height)) erase(p[0], p[1], r);
    // The sharp outline misses the rounded corners: walk their arcs too.
    if (s.radius) {
      for (const [cx, cy, ax, ay] of [[s.x + s.radius, s.y + s.radius, 180, 270], [s.x + s.width - s.radius, s.y + s.radius, 270, 360], [s.x + s.width - s.radius, s.y + s.height - s.radius, 0, 90], [s.x + s.radius, s.y + s.height - s.radius, 90, 180]] as const)
        for (let a = ax; a <= ay; a += 3) erase(cx + s.radius * Math.cos((a * Math.PI) / 180), cy + s.radius * Math.sin((a * Math.PI) / 180), r);
    }
  }

  const widths = shapes.map((s) => s.strokeWidth).sort((a, b) => a - b);
  const typicalStroke = widths.length ? widths[Math.floor(widths.length / 2)]! : 3;
  const maxThickness = 1.5 * (typicalStroke + 2 * GAP);
  // An arrowhead is a lump about as wide as a few strokes: it adds that much area to a short line.
  const headAllowance = (5 * typicalStroke + 2 * GAP) ** 2;

  const closed = dilate(residual, width, height, GAP);
  const { labels, blobs } = labelInk(closed, width, height);
  const lines: LineDetection[] = [];
  const leftover = Uint8Array.from(residual);

  for (const blob of blobs) {
    const bw = blob.x1 - blob.x0 + 1;
    const bh = blob.y1 - blob.y0 + 1;
    if (Math.max(bw, bh) < MIN_LENGTH) continue;

    const lw = bw + 2;
    const lh = bh + 2;
    const local = new Uint8Array(lw * lh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (labels[(blob.y0 + y) * width + blob.x0 + x] === blob.id) local[(y + 1) * lw + x + 1] = 1;
    skeletonize(local, lw, lh);
    const raw = longestPath(local, lw, lh).map((p): Pt => [p[0] + blob.x0 - 1, p[1] + blob.y0 - 1]);
    const length = pathLength(raw);
    // Text and icons are fat for their length; an arrowhead adds a fixed lump, which matters on a short arrow.
    if (length < MIN_LENGTH || blob.area > maxThickness * length + headAllowance) continue;

    let pts = simplify(raw, 2.5);
    // The skeleton of a filled head runs out to one of its corners: that short last leg is not part of the line.
    while (pts.length > 2 && Math.hypot(pts[pts.length - 1]![0] - pts[pts.length - 2]![0], pts[pts.length - 1]![1] - pts[pts.length - 2]![1]) < 10) pts.pop();
    while (pts.length > 2 && Math.hypot(pts[1]![0] - pts[0]![0], pts[1]![1] - pts[0]![1]) < 10) pts.shift();
    // One smooth arc? Then it is a curved line with two points, not a polyline.
    const arc = pts.length >= 3 && snapToRightAngles(pts) === null ? fitCurve(raw, pts[0]!, pts[pts.length - 1]!) : null;
    if (arc !== null) pts = [pts[0]!, pts[pts.length - 1]!];
    if (pts.length > MAX_VERTICES) continue;

    // How much of the path is real ink (a dashed line has gaps).
    let onInk = 0;
    const hits: boolean[] = [];
    for (const p of raw) {
      let hit = false;
      for (let dy = -2; dy <= 2 && !hit; dy++)
        for (let dx = -2; dx <= 2 && !hit; dx++) {
          const x = Math.round(p[0]) + dx;
          const y = Math.round(p[1]) + dy;
          if (x >= 0 && y >= 0 && x < width && y < height && residual[y * width + x]) hit = true;
        }
      hits.push(hit);
      if (hit) onInk++;
    }
    const coverage = onInk / raw.length;
    if (coverage < 0.4) continue;
    const dashed = coverage < 0.85;
    const irregular = dashed && !evenDashes(hits);

    // Own ink around the path: its colour, and thickness for a solid line.
    const colors = [] as ReturnType<typeof pixelAt>[];
    let inkArea = 0;
    for (let y = blob.y0; y <= blob.y1; y++)
      for (let x = blob.x0; x <= blob.x1; x++) {
        if (!residual[y * width + x] || labels[y * width + x] !== blob.id) continue;
        inkArea++;
        if (colors.length < 400 && (x + y) % 3 === 0) colors.push(pixelAt(ink.raster, x, y));
      }
    const stroke = Math.max(1, Math.min(12, dashed ? typicalStroke : inkArea / length));

    // A head is a lump of extra ink next to an end.
    const lump = (end: Pt) => {
      let count = 0;
      for (let y = Math.max(0, Math.round(end[1]) - HEAD_RADIUS); y <= Math.min(height - 1, Math.round(end[1]) + HEAD_RADIUS); y++)
        for (let x = Math.max(0, Math.round(end[0]) - HEAD_RADIUS); x <= Math.min(width - 1, Math.round(end[0]) + HEAD_RADIUS); x++)
          if (residual[y * width + x] && Math.hypot(x - end[0], y - end[1]) <= HEAD_RADIUS) count++;
      return count / (HEAD_RADIUS * stroke * Math.max(coverage, 0.5));
    };
    const headAtStart = lump(pts[0]!) > HEAD_RATIO;
    const headAtEnd = lump(pts[pts.length - 1]!) > HEAD_RATIO;
    const reversed = headAtStart && !headAtEnd;
    if (reversed) pts = [...pts].reverse();
    // The skeleton stops short of the real end of a stroke: walk on while there is still ink.
    const extend = (end: Pt, from: Pt): Pt => {
      const len = Math.hypot(end[0] - from[0], end[1] - from[1]) || 1;
      const [ux, uy] = [(end[0] - from[0]) / len, (end[1] - from[1]) / len];
      let [x, y] = end;
      for (let i = 0; i < 16; i++) {
        const nx = x + ux;
        const ny = y + uy;
        const px = Math.round(nx);
        const py = Math.round(ny);
        if (px < 0 || py < 0 || px >= width || py >= height || !residual[py * width + px]) break;
        [x, y] = [nx, ny];
      }
      return [x, y];
    };
    pts[0] = extend(pts[0]!, pts[1]!);
    pts[pts.length - 1] = extend(pts[pts.length - 1]!, pts[pts.length - 2]!);

    // Fitted again on the final ends (they may have moved a little); turned round, the bulge changes side.
    const curve = arc === null ? null : fitCurve(raw, pts[0]!, pts[1]!);
    const snapped = curve === null ? snapToRightAngles(pts) : null;
    lines.push({
      ...(curve === null ? {} : { curve }),
      points: snapped ?? pts,
      arrow: headAtStart || headAtEnd,
      elbow: snapped !== null,
      strokeWidth: stroke,
      strokeColor: toHex(medianColor(colors)),
      dashed,
      ...(irregular ? { irregular } : {}),
      twoHeaded: headAtStart && headAtEnd,
      confidence: Math.min(0.95, 0.55 + 0.4 * Math.min(1, coverage / 0.9)) - (dashed ? 0.1 : 0),
    });
    for (const p of raw) erase(p[0], p[1], KEEP_AWAY, leftover);
  }
  return { lines, leftover };
}
