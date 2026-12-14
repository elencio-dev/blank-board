import { isLinear } from './elements';
import { applyBounds, getBounds } from './geometry';
import { angleOf, centerOf, getAABB } from './rotation';
import type { Bounds, SceneElement } from './types';

export type Align = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type Axis = 'horizontal' | 'vertical';

function shifted(el: SceneElement, dx: number, dy: number): SceneElement {
  return dx === 0 && dy === 0 ? el : { ...el, x: el.x + dx, y: el.y + dy };
}

/** Lines the selected elements up with the edges or the middle of the box around all of them. */
export function alignElements(elements: readonly SceneElement[], ids: ReadonlySet<string>, kind: Align): SceneElement[] {
  const chosen = elements.filter((e) => ids.has(e.id));
  if (chosen.length < 2) return [...elements];
  const boxes = chosen.map(getAABB);
  const left = Math.min(...boxes.map((b) => b.x));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const top = Math.min(...boxes.map((b) => b.y));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return elements.map((el) => {
    if (!ids.has(el.id)) return el;
    const b = getAABB(el);
    switch (kind) {
      case 'left':
        return shifted(el, left - b.x, 0);
      case 'right':
        return shifted(el, right - (b.x + b.width), 0);
      case 'centerX':
        return shifted(el, (left + right) / 2 - (b.x + b.width / 2), 0);
      case 'top':
        return shifted(el, 0, top - b.y);
      case 'bottom':
        return shifted(el, 0, bottom - (b.y + b.height));
      case 'centerY':
        return shifted(el, 0, (top + bottom) / 2 - (b.y + b.height / 2));
    }
  });
}

/** Leaves the same gap between neighbours; the first and the last stay where they are. Needs three or more. */
export function distributeElements(elements: readonly SceneElement[], ids: ReadonlySet<string>, axis: Axis): SceneElement[] {
  const chosen = elements.filter((e) => ids.has(e.id));
  if (chosen.length < 3) return [...elements];
  const horizontal = axis === 'horizontal';
  const start = (b: Bounds) => (horizontal ? b.x : b.y);
  const size = (b: Bounds) => (horizontal ? b.width : b.height);
  const sorted = chosen.map((el) => ({ el, box: getAABB(el) })).sort((a, b) => start(a.box) - start(b.box));
  const first = sorted[0]!.box;
  const last = sorted[sorted.length - 1]!.box;
  const span = start(last) + size(last) - start(first);
  const gap = (span - sorted.reduce((sum, s) => sum + size(s.box), 0)) / (sorted.length - 1);
  const delta = new Map<string, number>();
  let cursor = start(first);
  for (const { el, box } of sorted) {
    delta.set(el.id, cursor - start(box));
    cursor += size(box) + gap;
  }
  return elements.map((el) => {
    const d = delta.get(el.id);
    return d === undefined ? el : horizontal ? shifted(el, d, 0) : shifted(el, 0, d);
  });
}

/**
 * Stretches the selected elements as the box `from` around them becomes `to`. With a uniform scale
 * (the caller guarantees `to` keeps the proportion) turned shapes can be scaled too; otherwise they
 * would have to shear.
 */
export function scaleElements(elements: readonly SceneElement[], ids: ReadonlySet<string>, from: Bounds, to: Bounds): SceneElement[] {
  const sx = from.width === 0 ? 1 : to.width / from.width;
  const sy = from.height === 0 ? 1 : to.height / from.height;
  return elements.map((el) => {
    if (!ids.has(el.id)) return el;
    const a = getAABB(el);
    if (isLinear(el) || angleOf(el) === 0) {
      return applyBounds(el, { x: to.x + (a.x - from.x) * sx, y: to.y + (a.y - from.y) * sy, width: a.width * sx, height: a.height * sy });
    }
    const [cx, cy] = centerOf(el);
    const width = el.width * sx;
    const height = el.height * sx;
    const scaled = { ...el, width, height, x: to.x + (cx - from.x) * sx - width / 2, y: to.y + (cy - from.y) * sy - height / 2 };
    return scaled.type === 'text' || scaled.type === 'formula' ? { ...scaled, fontSize: scaled.fontSize * sx } : scaled;
  });
}

/** The elements lying wholly inside any of the selected frames: they travel with the frame when it is moved. */
export function frameContents(elements: readonly SceneElement[], selected: readonly SceneElement[]): ReadonlySet<string> {
  const frames = selected.filter((s) => s.type === 'frame').map((f) => getBounds(f));
  const chosen = new Set(selected.map((s) => s.id));
  const inside = new Set<string>();
  if (frames.length === 0) return inside;
  for (const el of elements) {
    if (chosen.has(el.id)) continue;
    const a = getAABB(el);
    if (frames.some((f) => a.x >= f.x && a.y >= f.y && a.x + a.width <= f.x + f.width && a.y + a.height <= f.y + f.height)) inside.add(el.id);
  }
  return inside;
}
