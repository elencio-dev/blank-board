import type { Side } from '../types';
import type { LineDetection } from './lines';
import type { Pt, ShapeDetection } from './shapes';

export interface EndLink {
  /** Index into the list of detected shapes. */
  shape: number;
  side: Side;
}

export interface ArrowLinks {
  start: EndLink | null;
  end: EndLink | null;
}

/** How far a point is from a shape's outline (px). */
function distanceToOutline(s: ShapeDetection, p: Pt): number {
  const a = s.width / 2;
  const b = s.height / 2;
  const dx = p[0] - (s.x + a);
  const dy = p[1] - (s.y + b);
  if (s.type === 'rectangle') {
    const ox = Math.abs(dx) - a;
    const oy = Math.abs(dy) - b;
    return ox > 0 || oy > 0 ? Math.hypot(Math.max(ox, 0), Math.max(oy, 0)) : -Math.max(ox, oy);
  }
  if (s.type === 'ellipse') return Math.abs(Math.hypot(dx / a, dy / b) - 1) * Math.min(a, b);
  return (Math.abs(Math.abs(dx) / a + Math.abs(dy) / b - 1) * a * b) / Math.hypot(a, b);
}

function sideOf(s: ShapeDetection, p: Pt): Side {
  const dx = (p[0] - (s.x + s.width / 2)) / (s.width / 2);
  const dy = (p[1] - (s.y + s.height / 2)) / (s.height / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'bottom' : 'top';
}

function nearest(shapes: readonly ShapeDetection[], p: Pt): EndLink | null {
  let best: { index: number; d: number } | null = null;
  shapes.forEach((s, index) => {
    const d = distanceToOutline(s, p);
    if (d > 14 + 2 * s.strokeWidth) return;
    const smaller = best && Math.abs(d - best.d) < 1 && s.width * s.height < shapes[best.index]!.width * shapes[best.index]!.height;
    if (!best || d < best.d - 1 || smaller) best = { index, d };
  });
  const found = best as { index: number; d: number } | null;
  return found ? { shape: found.index, side: sideOf(shapes[found.index]!, p) } : null;
}

/** For each line, the shapes its two ends touch. Only arrows attach; a plain line stays loose. */
export function linkArrows(lines: readonly LineDetection[], shapes: readonly ShapeDetection[]): ArrowLinks[] {
  return lines.map((line) => (line.arrow ? { start: nearest(shapes, line.points[0]!), end: nearest(shapes, line.points[line.points.length - 1]!) } : { start: null, end: null }));
}
