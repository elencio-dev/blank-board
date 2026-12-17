import { rotatePoint } from './angle';
import { isLinear } from './elements';
import type { Bounds, HandleName, Point, SceneElement, Side } from './types';

export const MIN_SIZE = 4;

export const DEFAULT_CURVE = 0.3;
export const MAX_CURVE = 1.5;

/** Is this a line or arrow drawn as a curve? */
export function isCurved(el: SceneElement): el is Extract<SceneElement, { points: unknown }> & { curve: number } {
  return (el.type === 'arrow' || el.type === 'line') && typeof el.curve === 'number' && el.curve !== 0 && el.points.length >= 2;
}

/** The control point of a curve, relative to the element: beside the middle of the chord by curve × length. */
export function curveControl(points: readonly Point[], curve: number): Point {
  const a = points[0]!;
  const b = points[points.length - 1]!;
  return [(a[0] + b[0]) / 2 - (b[1] - a[1]) * curve, (a[1] + b[1]) / 2 + (b[0] - a[0]) * curve];
}

/** The middle of the curve itself (halfway between the chord and the control point). */
export function curveApex(points: readonly Point[], curve: number): Point {
  const a = points[0]!;
  const b = points[points.length - 1]!;
  const c = curveControl(points, curve);
  return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]];
}

/** The curve as a polyline, for hit tests and bounds. */
export function curvedPoints(points: readonly Point[], curve: number, segments = 24): Point[] {
  const a = points[0]!;
  const b = points[points.length - 1]!;
  const c = curveControl(points, curve);
  const out: Point[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}

export function getBounds(el: SceneElement): Bounds {
  if (isLinear(el)) {
    const shown = isCurved(el) ? curvedPoints(el.points, el.curve) : el.points;
    const xs = shown.map((p) => p[0]);
    const ys = shown.map((p) => p[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { x: el.x + minX, y: el.y + minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
  }
  return { x: el.x, y: el.y, width: el.width, height: el.height };
}

export function unionBounds(list: Bounds[]): Bounds {
  const minX = Math.min(...list.map((b) => b.x));
  const minY = Math.min(...list.map((b) => b.y));
  const maxX = Math.max(...list.map((b) => b.x + b.width));
  const maxY = Math.max(...list.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function containsBounds(outer: Bounds, inner: Bounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function rectFromPoints(a: Point, b: Point): Bounds {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(a[0] - b[0]), height: Math.abs(a[1] - b[1]) };
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function insidePolygon(p: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function nearPolyline(p: Point, points: Point[], distance: number, closed: boolean): boolean {
  const count = closed ? points.length : points.length - 1;
  if (points.length === 1) return Math.hypot(p[0] - points[0]![0], p[1] - points[0]![1]) <= distance;
  for (let i = 0; i < count; i++) {
    if (distanceToSegment(p, points[i]!, points[(i + 1) % points.length]!) <= distance) return true;
  }
  return false;
}

export function diamondVertices(b: Bounds): Point[] {
  return [
    [b.x + b.width / 2, b.y],
    [b.x + b.width, b.y + b.height / 2],
    [b.x + b.width / 2, b.y + b.height],
    [b.x, b.y + b.height / 2],
  ];
}

/** How wide a label may spread inside a shape, or null where it is not wrapped (arrows, frames). */
export function labelWidth(el: SceneElement): number | null {
  switch (el.type) {
    case 'rectangle':
    case 'cylinder':
      return Math.max(10, el.width - 16);
    case 'ellipse':
      return Math.max(10, el.width * 0.75 - 8);
    case 'diamond':
      return Math.max(10, el.width * 0.55 - 8);
    default:
      return null;
  }
}

/** Where an element's label sits: the middle of a shape, or along an arrow's length (halfway unless moved). */
export function anchorOf(el: SceneElement): Point {
  if (el.type === 'frame') return [el.x + el.width / 2, el.y + 18];
  if (el.type !== 'arrow' && el.type !== 'line') return [el.x + el.width / 2, el.y + el.height / 2];
  const pts: readonly Point[] = isCurved(el) ? curvedPoints(el.points, el.curve) : el.points;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  let left = total * ((el as { labelAt?: number }).labelAt ?? 0.5);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len && len > 0) {
      const t = left / len;
      return [el.x + a[0] + (b[0] - a[0]) * t, el.y + a[1] + (b[1] - a[1]) * t];
    }
    left -= len;
  }
  const last = pts[pts.length - 1]!;
  return [el.x + last[0], el.y + last[1]];
}

/** The dots drawn just outside a selected shape's sides; dragging one starts an arrow from that side. Positions are in the shape's own (unrotated) frame. */
export function connectDots(el: SceneElement, zoom: number): Array<{ side: Side; at: Point }> {
  const b = getBounds(el);
  const gap = CONNECT_GAP_PX / zoom;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  // The turn handle sits above the top side, so that dot is set further out.
  const top = (ROTATE_HANDLE_PX + CONNECT_GAP_PX) / zoom;
  return [
    { side: 'top', at: [cx, b.y - top] },
    { side: 'right', at: [b.x + b.width + gap, cy] },
    { side: 'bottom', at: [cx, b.y + b.height + gap] },
    { side: 'left', at: [b.x - gap, cy] },
  ];
}

export const CONNECT_GAP_PX = 16;
const ROTATE_HANDLE_PX = 24;

/** Is the scene point `p` on the element? `tolerance` is in scene units. */
export function hitTest(el: SceneElement, point: Point, tolerance: number): boolean {
  // A rotated element is tested in its own frame: turn the pointer back by the same angle.
  const p = !isLinear(el) && el.angle ? rotatePoint(point, [el.x + el.width / 2, el.y + el.height / 2], -el.angle) : point;
  const filled = el.backgroundColor !== 'transparent';
  const pad = tolerance + el.strokeWidth / 2;
  switch (el.type) {
    case 'rectangle':
    case 'cylinder':
    case 'frame': {
      const { x, y, width: w, height: h } = el;
      const outer = p[0] >= x - pad && p[0] <= x + w + pad && p[1] >= y - pad && p[1] <= y + h + pad;
      if (filled) return outer;
      const inner = p[0] > x + pad && p[0] < x + w - pad && p[1] > y + pad && p[1] < y + h - pad;
      return outer && !inner;
    }
    case 'ellipse': {
      const rx = el.width / 2;
      const ry = el.height / 2;
      if (rx === 0 || ry === 0) return false;
      const d = Math.hypot((p[0] - (el.x + rx)) / rx, (p[1] - (el.y + ry)) / ry);
      const scale = Math.min(rx, ry);
      return filled ? d <= 1 + pad / scale : Math.abs(d - 1) * scale <= pad;
    }
    case 'diamond': {
      const vertices = diamondVertices(el);
      if (filled && insidePolygon(p, vertices)) return true;
      return nearPolyline(p, vertices, pad, true);
    }
    case 'line':
    case 'arrow':
    case 'freedraw':
      return nearPolyline([p[0] - el.x, p[1] - el.y], isCurved(el) ? curvedPoints(el.points, el.curve) : (el.points as Point[]), pad, false);
    case 'text':
    case 'formula':
    case 'image':
    case 'icon':
      return p[0] >= el.x - tolerance && p[0] <= el.x + el.width + tolerance && p[1] >= el.y - tolerance && p[1] <= el.y + el.height + tolerance;
  }
}

/** Does this elbow arrow start by going sideways (otherwise it starts vertically)? */
export function elbowStartsHorizontal(el: { points: readonly Point[] }): boolean {
  return el.points[0]![1] === el.points[1]![1];
}

/** Where to grab the middle segment of an elbow arrow to move the bend. */
export function bendHandlePosition(el: SceneElement): Point | null {
  if (isCurved(el)) {
    const apex = curveApex(el.points, el.curve);
    return [el.x + apex[0], el.y + apex[1]];
  }
  if (!isLinear(el) || !el.elbow || el.points.length !== 4) return null;
  const a = el.points[1]!;
  const b = el.points[2]!;
  return [el.x + (a[0] + b[0]) / 2, el.y + (a[1] + b[1]) / 2];
}

export const HANDLES: HandleName[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function handlePosition(b: Bounds, handle: HandleName): Point {
  const x = handle.includes('w') ? b.x : handle.includes('e') ? b.x + b.width : b.x + b.width / 2;
  const y = handle.includes('n') ? b.y : handle.includes('s') ? b.y + b.height : b.y + b.height / 2;
  return [x, y];
}

/** How round the corners are when the user asks for rounded ones (limited to half the short side). */
export const ROUND_RADIUS = 24;

export function hitHandle(b: Bounds, p: Point, radius: number): HandleName | null {
  for (const handle of HANDLES) {
    const [hx, hy] = handlePosition(b, handle);
    if (Math.hypot(p[0] - hx, p[1] - hy) <= radius) return handle;
  }
  return null;
}

/** New bounds after dragging `handle` to `p`. Flips when dragged past the opposite side. */
export function resizeBounds(b: Bounds, handle: HandleName, p: Point, keepRatio: boolean): Bounds {
  let left = b.x;
  let top = b.y;
  let right = b.x + b.width;
  let bottom = b.y + b.height;
  if (handle.includes('w')) left = p[0];
  if (handle.includes('e')) right = p[0];
  if (handle.includes('n')) top = p[1];
  if (handle.includes('s')) bottom = p[1];

  let width = Math.max(MIN_SIZE, Math.abs(right - left));
  let height = Math.max(MIN_SIZE, Math.abs(bottom - top));
  let x = Math.min(left, right);
  let y = Math.min(top, bottom);

  if (keepRatio && b.width > 0 && b.height > 0) {
    const corner = handle.length === 2;
    const scale = corner
      ? Math.max(width / b.width, height / b.height)
      : handle === 'e' || handle === 'w'
        ? width / b.width
        : height / b.height;
    width = Math.max(MIN_SIZE, b.width * scale);
    height = Math.max(MIN_SIZE, b.height * scale);
    // Anchor the side that is not being dragged.
    x = handle.includes('w') ? b.x + b.width - width : handle.includes('e') ? b.x : b.x + (b.width - width) / 2;
    y = handle.includes('n') ? b.y + b.height - height : handle.includes('s') ? b.y : b.y + (b.height - height) / 2;
  }
  return { x, y, width, height };
}

/** Fits the element into `target`, scaling points and font size along with it. */
export function applyBounds(el: SceneElement, target: Bounds): SceneElement {
  const old = getBounds(el);
  if (isLinear(el)) {
    const sx = old.width === 0 ? 1 : target.width / old.width;
    const sy = old.height === 0 ? 1 : target.height / old.height;
    const points = el.points.map(
      (pt): Point => [target.x - el.x + (pt[0] + el.x - old.x) * sx, target.y - el.y + (pt[1] + el.y - old.y) * sy],
    );
    return { ...el, points, width: target.width, height: target.height };
  }
  if (el.type === 'text' || el.type === 'formula') {
    const ratio = old.height === 0 ? 1 : target.height / old.height;
    return { ...el, x: target.x, y: target.y, width: target.width, height: target.height, fontSize: el.fontSize * ratio };
  }
  return { ...el, x: target.x, y: target.y, width: target.width, height: target.height };
}
