import { rotatePoint } from './angle';
import { isLinear } from './elements';
import { getBounds } from './geometry';
import { angleOf, boundsCenter } from './rotation';
import type { Binding, Bounds, LinearElement, Point, SceneElement, Side } from './types';

type Axis = 'h' | 'v';

export const BIND_MARGIN_PX = 10;
const MIN_RATIO = 0.08;
const MAX_RATIO = 0.92;
const MIDDLE_PULL = 0.12;

/** Shapes, text and formulas can hold arrows; lines and free drawings cannot. */
function isBindable(el: SceneElement): boolean {
  // A frame only groups things; an arrow started inside it must not stick to it.
  return !isLinear(el) && el.type !== 'frame';
}

export function canBind(el: SceneElement): el is LinearElement {
  return el.type === 'arrow';
}

function axisOf(side: Side): Axis {
  return side === 'left' || side === 'right' ? 'h' : 'v';
}

/** Where a binding really is on the board. */
export function bindingPoint(el: SceneElement, binding: Binding): Point {
  return sidePoint(el, binding.side, binding.ratio);
}

/** The middle of one side of the element's box, where that side really is on the board. */
export function sidePoint(el: SceneElement, side: Side, ratio = 0.5): Point {
  const b = getBounds(el);
  let p: Point;
  switch (side) {
    case 'top':
      p = [b.x + b.width * ratio, b.y];
      break;
    case 'bottom':
      p = [b.x + b.width * ratio, b.y + b.height];
      break;
    case 'left':
      p = [b.x, b.y + b.height * ratio];
      break;
    case 'right':
      p = [b.x + b.width, b.y + b.height * ratio];
      break;
  }
  return rotatePoint(p, boundsCenter(b), angleOf(el));
}

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

/** The side as seen on the board: a shape turned a quarter turn has its right side at the bottom. */
export function worldSide(el: SceneElement, side: Side): Side {
  const quarters = Math.round(angleOf(el) / (Math.PI / 2));
  return SIDES[(((SIDES.indexOf(side) + quarters) % 4) + 4) % 4]!;
}

/** `worldSide` for a binding, or undefined when there is none. */
export function sideFor(elements: readonly SceneElement[], binding: Binding | null | undefined): Side | undefined {
  if (!binding) return undefined;
  const el = elements.find((x) => x.id === binding.elementId);
  return el ? worldSide(el, binding.side) : undefined;
}

function nearestSide(b: Bounds, p: Point): Side {
  const candidates: Array<[Side, number]> = [
    ['top', Math.abs(p[1] - b.y)],
    ['right', Math.abs(p[0] - (b.x + b.width))],
    ['bottom', Math.abs(p[1] - (b.y + b.height))],
    ['left', Math.abs(p[0] - b.x)],
  ];
  return candidates.reduce((best, c) => (c[1] < best[1] ? c : best))[0];
}

/** The shape under `p` (with a little margin around it) and the side nearest to `p`. */
export function findBinding(elements: readonly SceneElement[], p: Point, margin: number, excludeId?: string): Binding | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i]!;
    if (el.id === excludeId || !isBindable(el)) continue;
    const b = getBounds(el);
    // Look in the shape's own frame, so a turned shape attaches to the side you can see.
    const q = rotatePoint(p, boundsCenter(b), -angleOf(el));
    if (q[0] >= b.x - margin && q[0] <= b.x + b.width + margin && q[1] >= b.y - margin && q[1] <= b.y + b.height + margin) {
      const side = nearestSide(b, q);
      const along = side === 'top' || side === 'bottom' ? (q[0] - b.x) / (b.width || 1) : (q[1] - b.y) / (b.height || 1);
      const ratio = Math.round(Math.min(MAX_RATIO, Math.max(MIN_RATIO, along)) * 100) / 100;
      // Near the middle it sticks there, so a casual drop still lands where it always did.
      return Math.abs(ratio - 0.5) <= MIDDLE_PULL ? { elementId: el.id, side } : { elementId: el.id, side, ratio };
    }
  }
  return null;
}

/** Right-angle route from (0,0) to (dx,dy). `bend` places the middle segment (0 = start, 1 = end). */
export function elbowRoute(dx: number, dy: number, startAxis: Axis, endAxis: Axis, bend = 0.5): Point[] {
  if (dx === 0 || dy === 0) return [[0, 0], [dx, dy]];
  if (startAxis === 'h' && endAxis === 'h') return [[0, 0], [dx * bend, 0], [dx * bend, dy], [dx, dy]];
  if (startAxis === 'v' && endAxis === 'v') return [[0, 0], [0, dy * bend], [dx, dy * bend], [dx, dy]];
  if (startAxis === 'h') return [[0, 0], [dx, 0], [dx, dy]];
  return [[0, 0], [0, dy], [dx, dy]];
}

type Ends = { startSide?: Side | null; endSide?: Side | null };

/** An arrow from `start` to `end` (scene coordinates), keeping its style, elbow and bend. */
export function routeArrow(el: LinearElement, start: Point, end: Point, { startSide, endSide }: Ends = {}): LinearElement {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  let points: Point[];
  if (el.elbow) {
    const dominant: Axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    const endAxis0 = endSide ? axisOf(endSide) : null;
    const startAxis = startSide ? axisOf(startSide) : (endAxis0 ?? dominant);
    const endAxis = endAxis0 ?? startAxis;
    points = elbowRoute(dx, dy, startAxis, endAxis, el.bend ?? 0.5);
  } else {
    points = [[0, 0], [dx, dy]];
  }
  const xs = points.map((q) => q[0]);
  const ys = points.map((q) => q[1]);
  return { ...el, x: start[0], y: start[1], points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);
}

function sameBinding(a: Binding | null | undefined, b: Binding | null | undefined): boolean {
  return (a ?? null) === (b ?? null) || (!!a && !!b && a.elementId === b.elementId && a.side === b.side && (a.ratio ?? 0.5) === (b.ratio ?? 0.5));
}

/**
 * Makes every bound arrow agree with where its shapes are now. Dangling links (the shape was
 * deleted) are dropped, keeping the line where it was. Returns the same array when nothing changed.
 */
export function reconcileBindings(elements: readonly SceneElement[]): readonly SceneElement[] {
  if (!elements.some((e) => e.type === 'arrow' && (e.startBinding || e.endBinding))) return elements;
  const byId = new Map(elements.map((e) => [e.id, e]));
  let changed = false;
  const next = elements.map((el) => {
    if (el.type !== 'arrow' || (!el.startBinding && !el.endBinding)) return el;
    const startBinding = el.startBinding && byId.has(el.startBinding.elementId) ? el.startBinding : null;
    const endBinding = el.endBinding && byId.has(el.endBinding.elementId) ? el.endBinding : null;
    const first = el.points[0]!;
    const last = el.points[el.points.length - 1]!;
    const start: Point = startBinding ? bindingPoint(byId.get(startBinding.elementId)!, startBinding) : [el.x + first[0], el.y + first[1]];
    const end: Point = endBinding ? bindingPoint(byId.get(endBinding.elementId)!, endBinding) : [el.x + last[0], el.y + last[1]];
    const routed = routeArrow(el, start, end, { startSide: sideFor(elements, startBinding), endSide: sideFor(elements, endBinding) });
    const same =
      routed.x === el.x && routed.y === el.y && samePoints(routed.points, el.points) && sameBinding(startBinding, el.startBinding) && sameBinding(endBinding, el.endBinding);
    if (same) return el;
    changed = true;
    return { ...routed, startBinding, endBinding };
  });
  return changed ? next : elements;
}

/** Arrows that move without the shapes they are attached to come loose. */
export function detachMoved(elements: readonly SceneElement[], movedIds: ReadonlySet<string>): readonly SceneElement[] {
  let changed = false;
  const next = elements.map((el) => {
    if (el.type !== 'arrow' || !movedIds.has(el.id)) return el;
    const keep = (b: Binding | null | undefined) => (b && movedIds.has(b.elementId) ? b : null);
    const startBinding = keep(el.startBinding);
    const endBinding = keep(el.endBinding);
    if (sameBinding(startBinding, el.startBinding) && sameBinding(endBinding, el.endBinding)) return el;
    changed = true;
    return { ...el, startBinding, endBinding };
  });
  return changed ? next : elements;
}
