import { rotatePoint, normalizeAngle, tidy } from './angle';
import { isLinear } from './elements';
import { getBounds, unionBounds } from './geometry';
import type { Bounds, LinearElement, Point, SceneElement } from './types';

export const ROTATE_HANDLE_PX = 24;

export function boundsCenter(b: Bounds): Point {
  return [b.x + b.width / 2, b.y + b.height / 2];
}

/** Centre of the element's own (unrotated) box, which is what it turns around. */
export function centerOf(el: SceneElement): Point {
  return boundsCenter(getBounds(el));
}

export function angleOf(el: SceneElement): number {
  return isLinear(el) ? 0 : (el.angle ?? 0);
}

/** The corners of the element's box as they appear on the board. */
function cornersOf(el: SceneElement): Point[] {
  const b = getBounds(el);
  const c = boundsCenter(b);
  const a = angleOf(el);
  return ([[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]] as Point[]).map((p) => rotatePoint(p, c, a));
}

/** The smallest upright box around the element as it appears (after rotation). */
export function getAABB(el: SceneElement): Bounds {
  const a = angleOf(el);
  if (a === 0) return getBounds(el);
  const corners = cornersOf(el);
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** `rotate(deg cx cy)` for an SVG transform, or undefined when the element is not turned. */
export function rotateTransform(el: SceneElement): string | undefined {
  const angle = angleOf(el);
  if (!angle) return undefined;
  const [cx, cy] = centerOf(el);
  return `rotate(${(angle * 180) / Math.PI} ${cx} ${cy})`;
}

export function selectionAABB(list: readonly SceneElement[]): Bounds | null {
  return list.length === 0 ? null : unionBounds(list.map(getAABB));
}

/** Where to grab to rotate a single element: above the top side, in the element's own frame. */
export function rotateHandlePosition(el: SceneElement, offset: number): Point {
  const b = getBounds(el);
  return rotatePoint([b.x + b.width / 2, b.y - offset], boundsCenter(b), angleOf(el));
}

/** Turns the elements by `delta` around the centre of the whole selection. */
export function rotateElements(elements: readonly SceneElement[], ids: ReadonlySet<string>, delta: number): SceneElement[] {
  const chosen = elements.filter((e) => ids.has(e.id));
  const area = selectionAABB(chosen);
  if (!area) return [...elements];
  const pivot = boundsCenter(area);
  return elements.map((el) => {
    if (!ids.has(el.id)) return el;
    if (isLinear(el)) {
      const points = el.points.map((p): Point => {
        const r = rotatePoint([el.x + p[0], el.y + p[1]], pivot, delta);
        return [tidy(r[0] - el.x), tidy(r[1] - el.y)];
      });
      const xs = points.map((p) => p[0]);
      const ys = points.map((p) => p[1]);
      const turned: LinearElement = { ...el, points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
      return turned;
    }
    const c = rotatePoint(centerOf(el), pivot, delta);
    return { ...el, x: tidy(c[0] - el.width / 2), y: tidy(c[1] - el.height / 2), angle: normalizeAngle((el.angle ?? 0) + delta) };
  });
}
