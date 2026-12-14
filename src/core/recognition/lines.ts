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

  // Dashes are separate small pieces: chain them, and the arrowhead after them, before the rest is looked at.
  const chained = chainDashes(ink, residual, typicalStroke);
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
  return { lines: [...chained, ...lines], leftover };
}

interface Piece {
  pixels: number[];
  kind: 'dash' | 'head';
  /** Wide for its length at some point: an arrowhead (alone, or touching the last dash). */
  lump: boolean;
  length: number;
  thick: number;
  /** The two ends along the main axis, with the direction pointing out of the piece at each. */
  ends: [{ at: Pt; out: Pt }, { at: Pt; out: Pt }];
}

const MAX_DASH = 70;

/** Small pieces of ink with their shape: a thin one is a dash (or dot), a compact fat one may be an arrowhead. */
function findPieces(ink: Ink, mask: Uint8Array, stroke: number): Piece[] {
  const { width, height } = ink;
  const { labels, blobs } = labelInk(mask, width, height);
  const pieces: Piece[] = [];
  for (const blob of blobs) {
    const bw = blob.x1 - blob.x0 + 1;
    const bh = blob.y1 - blob.y0 + 1;
    if (blob.area < 3 || Math.max(bw, bh) > MAX_DASH + 20) continue;
    const pixels: number[] = [];
    let cx = 0;
    let cy = 0;
    for (let y = blob.y0; y <= blob.y1; y++)
      for (let x = blob.x0; x <= blob.x1; x++)
        if (labels[y * width + x] === blob.id) {
          pixels.push(y * width + x);
          cx += x;
          cy += y;
        }
    cx /= pixels.length;
    cy /= pixels.length;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const i of pixels) {
      const dx = (i % width) - cx;
      const dy = Math.floor(i / width) - cy;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const ux = Math.cos(theta);
    const uy = Math.sin(theta);
    let tmin = Infinity;
    let tmax = -Infinity;
    for (const i of pixels) {
      const t = ((i % width) - cx) * ux + (Math.floor(i / width) - cy) * uy;
      if (t < tmin) tmin = t;
      if (t > tmax) tmax = t;
    }
    const length = tmax - tmin + 1;
    const thick = pixels.length / length;
    const slim = thick <= 1.4 * stroke + 0.7; // a dash is as thick as the stroke; words and icons are thicker
    let kind: Piece['kind'] | null = null;
    if (slim && length <= MAX_DASH) kind = 'dash';
    else if (!slim && length <= 8 * stroke + 18 && pixels.length >= 2.5 * stroke * stroke && pixels.length <= 50 * stroke * stroke) kind = 'head';
    if (!kind) continue;
    // A head touching its last dash makes one piece: a wide lump on a thin one. A head alone is wide too.
    let lump = kind === 'head';
    if (kind === 'dash' && length >= 8) {
      const bins = new Array<number>(Math.ceil(length) + 1).fill(0);
      for (const i of pixels) bins[Math.min(bins.length - 1, Math.floor(((i % width) - cx) * ux + (Math.floor(i / width) - cy) * uy - tmin))]!++;
      const typical = [...bins].sort((x, y) => x - y)[Math.floor(bins.length / 2)]!;
      const widest = Math.max(...bins);
      lump = widest >= 2.4 * stroke + 2 && widest >= 1.8 * typical;
    }
    pieces.push({
      pixels,
      kind,
      lump,
      length,
      thick,
      ends: [
        { at: [cx + ux * tmin, cy + uy * tmin], out: [-ux, -uy] },
        { at: [cx + ux * tmax, cy + uy * tmax], out: [ux, uy] },
      ],
    });
  }
  return pieces;
}

/** Every dash-like and head-like piece strung together along a smooth path becomes one dashed line. */
function chainDashes(ink: Ink, leftover: Uint8Array, stroke: number): LineDetection[] {
  const { width } = ink;
  const pieces = findPieces(ink, leftover, stroke);
  if (pieces.length < 3) return [];
  const reach = Math.max(10, Math.min(48, 6 * stroke + 8));

  // For every end, the best piece end to continue with.
  type End = { piece: number; end: 0 | 1 };
  const best = new Map<string, { to: End; score: number }>();
  const key = (e: End) => `${e.piece}:${e.end}`;
  const offer = (from: End, to: End, score: number) => {
    const current = best.get(key(from));
    if (!current || score < current.score) best.set(key(from), { to, score });
  };
  for (let i = 0; i < pieces.length; i++)
    for (const a of [0, 1] as const) {
      const ea = pieces[i]!.ends[a];
      for (let j = 0; j < pieces.length; j++) {
        if (j === i) continue;
        const target = pieces[j]!;
        if (pieces[i]!.kind === 'head') continue; // seen from the dash that leads to it, below
        if (target.kind === 'head') {
          // A head's own axis is no guide (a triangle has none worth the name): come in at its nearest pixel.
          let near = Infinity;
          let np: Pt = ea.at;
          for (const px of target.pixels) {
            const d = Math.hypot((px % width) - ea.at[0], Math.floor(px / width) - ea.at[1]);
            if (d < near) {
              near = d;
              np = [px % width, Math.floor(px / width)];
            }
          }
          if (near > reach) continue;
          const cosA = near < 0.5 ? 1 : ((np[0] - ea.at[0]) * ea.out[0] + (np[1] - ea.at[1]) * ea.out[1]) / near;
          if (cosA < 0.82) continue;
          const closer = (k: 0 | 1) => Math.hypot(target.ends[k].at[0] - np[0], target.ends[k].at[1] - np[1]);
          const b: 0 | 1 = closer(0) <= closer(1) ? 0 : 1;
          const score = near + 15 * (1 - cosA);
          offer({ piece: i, end: a }, { piece: j, end: b }, score);
          offer({ piece: j, end: b }, { piece: i, end: a }, score);
          continue;
        }
        for (const b of [0, 1] as const) {
          const eb = target.ends[b];
          const d = Math.hypot(eb.at[0] - ea.at[0], eb.at[1] - ea.at[1]);
          if (d > reach) continue;
          const [vx, vy] = d < 0.5 ? [ea.out[0], ea.out[1]] : [(eb.at[0] - ea.at[0]) / d, (eb.at[1] - ea.at[1]) / d];
          const cosA = vx * ea.out[0] + vy * ea.out[1];
          const cosB = -(vx * eb.out[0] + vy * eb.out[1]);
          if (cosA < 0.82 || cosB < 0.82) continue;
          offer({ piece: i, end: a }, { piece: j, end: b }, d + 15 * (1 - cosA) + 15 * (1 - cosB));
        }
      }
    }
  // Only mutual choices become links.
  const link = new Map<string, End>();
  for (const [k, v] of best) {
    const back = best.get(key(v.to));
    if (back && key(back.to) === k) link.set(k, v.to);
  }

  const lines: LineDetection[] = [];
  const seen = new Set<number>();
  const linked = (p: number) => ([0, 1] as const).filter((e) => link.has(key({ piece: p, end: e })));
  for (let start = 0; start < pieces.length; start++) {
    if (seen.has(start) || linked(start).length !== 1) continue;
    // Walk from this end of the chain to the other, noting where each piece is entered and left.
    const order: Array<{ piece: number; enter: 0 | 1; leave: 0 | 1 }> = [];
    let cur: End | null = { piece: start, end: linked(start)[0]! };
    let enter: 0 | 1 = cur.end === 0 ? 1 : 0;
    while (cur && !seen.has(cur.piece)) {
      seen.add(cur.piece);
      order.push({ piece: cur.piece, enter, leave: cur.end });
      const next: End | undefined = link.get(key(cur));
      if (!next) break;
      enter = next.end;
      const leaveEnd: 0 | 1 = next.end === 0 ? 1 : 0;
      cur = link.has(key({ piece: next.piece, end: leaveEnd })) ? { piece: next.piece, end: leaveEnd } : null;
      if (!cur) {
        seen.add(next.piece);
        order.push({ piece: next.piece, enter, leave: leaveEnd });
      }
    }
    // Arrows laid end to end link up through the head of one and the tail of the next: cut after each head
    // (or before each, when the walk came from the head side).
    const links = order.map((o) => ({ ...o, p: pieces[o.piece]! }));
    const cuts: number[] = [];
    const headFirst = links[0]!.p.lump && !links[links.length - 1]!.p.lump;
    links.forEach((c, i) => {
      if (c.p.lump && headFirst && i > 0) cuts.push(i);
      else if (c.p.lump && !headFirst && i < links.length - 1) cuts.push(i + 1);
    });
    const bounds = [0, ...cuts, links.length];
    for (let k = 0; k + 1 < bounds.length; k++) {
      const part = links.slice(bounds[k], bounds[k + 1]);
      const line = buildChain(ink, part, stroke, width);
      if (line) {
        lines.push(line);
        for (const o of part) for (const i of o.p.pixels) leftover[i] = 0;
      }
    }
  }
  return lines;
}

/** Does this piece narrow away from the point the line comes from, as an arrowhead does? */
function tapersToTip(piece: Piece, from: Pt, width: number): boolean {
  let tip: Pt = piece.ends[1].at;
  let far = -1;
  for (const i of piece.pixels) {
    const d = Math.hypot((i % width) - from[0], Math.floor(i / width) - from[1]);
    if (d > far) {
      far = d;
      tip = [i % width, Math.floor(i / width)];
    }
  }
  const vx = (tip[0] - from[0]) / (far || 1);
  const vy = (tip[1] - from[1]) / (far || 1);
  const ts = piece.pixels.map((i) => ((i % width) - from[0]) * vx + (Math.floor(i / width) - from[1]) * vy);
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  if (t1 - t0 < 4) return false;
  const extent = (lo: number, hi: number) => {
    let a = Infinity;
    let b = -Infinity;
    piece.pixels.forEach((i, k) => {
      if (ts[k]! < lo || ts[k]! > hi) return;
      const n = -((i % width) - from[0]) * vy + (Math.floor(i / width) - from[1]) * vx;
      if (n < a) a = n;
      if (n > b) b = n;
    });
    return b - a + 1;
  };
  const third = (t1 - t0) / 3;
  return extent(t1 - third, t1) <= 0.75 * extent(t0, t1);
}

/** The line a chain of pieces makes, or null when it is not convincing. */
function buildChain(ink: Ink, chain: Array<{ p: Piece; enter: 0 | 1; leave: 0 | 1 }>, stroke: number, width: number): LineDetection | null {
  let list = chain;
  // The head, if there is one, is at an end of the chain; make it the last piece.
  // The head, if there is one, is at an end of the chain; make it the last piece.
  const first = list[0]!;
  const last = list[list.length - 1]!;
  if (first.p.lump && last.p.lump) return null;
  if (first.p.lump) list = [...list].reverse().map((c) => ({ p: c.p, enter: c.leave, leave: c.enter }));
  // A lump anywhere else along the chain means this is not one arrow.
  if (list.slice(0, -1).some((c) => c.p.lump)) return null;
  let head = list[list.length - 1]!.p.lump;
  // What looks like a head must narrow toward the tip; a letter or an icon corner does not.
  if (head && list.length > 1 && !tapersToTip(list[list.length - 1]!.p, list[list.length - 2]!.p.ends[list[list.length - 2]!.leave].at, width)) {
    list = list.slice(0, -1);
    head = false;
  }
  const dashes = list.filter((c) => c.p.kind === 'dash' && !c.p.lump);
  if (head ? list.length < 3 : dashes.length < 3) return null;

  const samples: Pt[] = [];
  for (let i = 0; i < list.length; i++) {
    const { p, enter, leave } = list[i]!;
    const withHead = i === list.length - 1 && head;
    if (!withHead) samples.push(p.ends[enter].at, p.ends[leave].at);
    else {
      if (p.kind === 'dash') samples.push(p.ends[enter].at);
      // The tip of a head is its pixel farthest from where the line comes from.
      const from = samples[samples.length - 1]!;
      let tip: Pt = p.ends[leave].at;
      let far = -1;
      for (const px of p.pixels) {
        const d = Math.hypot((px % width) - from[0], Math.floor(px / width) - from[1]);
        if (d > far) {
          far = d;
          tip = [px % width, Math.floor(px / width)];
        }
      }
      samples.push(tip);
    }
  }
  const a = samples[0]!;
  const b = samples[samples.length - 1]!;
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < MIN_LENGTH) return null;

  let pts = simplify(samples, 2.5);
  for (const eps of [4, 6, 9]) if (pts.length > MAX_VERTICES) pts = simplify(samples, eps);
  const arc = pts.length >= 3 && snapToRightAngles(pts) === null ? fitCurve(samples, a, b) : null;
  const snapped = arc === null ? snapToRightAngles(pts) : null;
  if (arc === null && pts.length > MAX_VERTICES) return null;

  // Even dashes and even gaps, as a dash pattern is; otherwise it may be letters in a row.
  const lens = dashes.map((c) => c.p.length);
  const gaps: number[] = [];
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1]!;
    const here = list[i]!;
    if (list[i]!.p.kind === 'head') continue;
    gaps.push(Math.hypot(here.p.ends[here.enter].at[0] - prev.p.ends[prev.leave].at[0], here.p.ends[here.enter].at[1] - prev.p.ends[prev.leave].at[1]));
  }
  const cv = (xs: number[]) => {
    if (xs.length < 2) return 0;
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    return mean === 0 ? 0 : Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length) / mean;
  };
  const middle = (xs: number[]) => (xs.length >= 5 ? xs.slice(1, -1) : xs); // the ends of a path are cut short
  const irregular = cv(middle(lens)) > 0.85 || cv(gaps) > 0.7;

  const colors = dashes.flatMap((c) => c.p.pixels.filter((_, i) => i % 3 === 0).slice(0, 40).map((i) => pixelAt(ink.raster, i % width, Math.floor(i / width))));
  const thick = dashes.map((c) => c.p.thick).sort((x, y) => x - y)[Math.floor(dashes.length / 2)]!;
  return {
    ...(arc === null ? {} : { curve: arc }),
    points: arc === null ? (snapped ?? pts) : [a, b],
    arrow: head,
    elbow: snapped !== null,
    strokeWidth: Math.max(1, Math.min(12, thick || stroke)),
    strokeColor: toHex(medianColor(colors)),
    dashed: true,
    ...(irregular ? { irregular } : {}),
    twoHeaded: false,
    confidence: (head ? 0.8 : 0.45) - (irregular ? 0.15 : 0),
  };
}
