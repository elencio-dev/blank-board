import { normalizeAngle, rotatePoint } from './angle';
import { BIND_MARGIN_PX, bindingPoint, canBind, detachMoved, findBinding, routeArrow, sideFor } from './binding';
import { scaleElements } from './arrange';
import { frameContents } from './arrange';
import { createElement, isLinear, isShape } from './elements';
import { ROTATE_HANDLE_PX, angleOf, boundsCenter, getAABB, rotateHandlePosition, selectionAABB } from './rotation';
import {
  applyBounds,
  DEFAULT_CURVE,
  MAX_CURVE,
  bendHandlePosition,
  elbowStartsHorizontal,
  isCurved,
  containsBounds,
  getBounds,
  hitHandle,
  hitTest,
  rectFromPoints,
  resizeBounds,
  unionBounds,
  connectDots,
} from './geometry';
import type { EditorStore } from './store';
import type { Binding, Bounds, HandleName, LinearElement, Point, SceneElement } from './types';

export interface PointerInfo {
  /** Position in scene coordinates. */
  scene: Point;
  /** Position in screen pixels (for panning). */
  screen: Point;
  shift: boolean;
  /** 0 = main button, 1 = middle. */
  button: number;
  /** Space bar held: drag pans. */
  space?: boolean;
  /** 'touch' makes handles and thin lines easier to hit. */
  pointerType?: string;
}

type Gesture =
  | { kind: 'draw'; id: string; start: Point; startBinding: Binding | null; before: readonly SceneElement[] }
  | { kind: 'endpoint'; id: string; which: 'start' | 'end'; before: readonly SceneElement[] }
  | { kind: 'move'; before: readonly SceneElement[]; last: Point; moved: boolean; /** What rides along with a frame being moved. */ carry: ReadonlySet<string> }
  | { kind: 'resize'; id: string; handle: HandleName; original: SceneElement; bounds: Bounds; before: readonly SceneElement[] }
  | { kind: 'marquee'; start: Point; additive: boolean; base: readonly string[] }
  | { kind: 'pan'; last: Point }
  | { kind: 'place'; editor: 'text' | 'formula'; at: Point }
  | { kind: 'groupResize'; ids: ReadonlySet<string>; handle: HandleName; box: Bounds; originals: readonly SceneElement[]; uniform: boolean; before: readonly SceneElement[] }
  | { kind: 'rotate'; id: string; center: Point; before: readonly SceneElement[] }
  | { kind: 'bend'; id: string; before: readonly SceneElement[] }
  | { kind: 'erase'; before: readonly SceneElement[]; last: Point };

const HIT_PX = 6;
const HANDLE_PX = 9;
// A fingertip is far less exact than a mouse pointer.
const TOUCH_HIT_PX = 14;
const TOUCH_HANDLE_PX = 22;
const MIN_DRAG = 3;
const HOVER_REACH_PX = 22;
const ROTATE_REACH_PX = 24;
const SNAP = Math.PI / 12;

const DRAWING = new Set(['rectangle', 'diamond', 'ellipse', 'cylinder', 'frame', 'arrow', 'line', 'elbow', 'curve', 'freedraw']);

/** Turns pointer events into editor actions. Knows nothing about React or the DOM. */
export class Gestures {
  private gesture: Gesture | null = null;
  private coarse = false;

  constructor(private readonly store: EditorStore) {}

  /** Radius (scene units) for grabbing a handle. */
  private get handleRadius(): number {
    return (this.coarse ? TOUCH_HANDLE_PX : HANDLE_PX) / this.zoom;
  }

  private get zoom(): number {
    return this.store.getState().camera.zoom;
  }

  private topHit(p: Point): SceneElement | undefined {
    const tolerance = (this.coarse ? TOUCH_HIT_PX : HIT_PX) / this.zoom;
    const list = this.store.getState().elements;
    for (let i = list.length - 1; i >= 0; i--) if (hitTest(list[i]!, p, tolerance)) return list[i];
    return undefined;
  }

  /** A shape whose inside holds the point, even when it has no fill (so a double-click in the middle labels it). */
  private shapeContaining(p: Point): SceneElement | undefined {
    const list = this.store.getState().elements;
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i]!;
      if (!isShape(el) || el.type === 'frame') continue;
      if (hitTest({ ...el, backgroundColor: '#000' }, p, 0)) return el;
    }
    return undefined;
  }

  /** The start or end point of the selected arrow or line, if the pointer is on it. */
  private endpointHit(p: Point): { el: LinearElement; which: 'start' | 'end' } | null {
    const selected = this.store.getSelected();
    const el = selected.length === 1 ? selected[0]! : null;
    if (!el || (el.type !== 'arrow' && el.type !== 'line')) return null;
    const radius = this.handleRadius;
    const first = el.points[0]!;
    const last = el.points[el.points.length - 1]!;
    if (Math.hypot(p[0] - (el.x + last[0]), p[1] - (el.y + last[1])) <= radius) return { el, which: 'end' };
    if (Math.hypot(p[0] - (el.x + first[0]), p[1] - (el.y + first[1])) <= radius) return { el, which: 'start' };
    return null;
  }

  private bendHandleHit(p: Point): SceneElement | null {
    const selected = this.store.getSelected();
    if (selected.length !== 1) return null;
    const handle = bendHandlePosition(selected[0]!);
    if (!handle) return null;
    return Math.hypot(p[0] - handle[0], p[1] - handle[1]) <= this.handleRadius ? selected[0]! : null;
  }

  private selectionHandle(p: Point): { el: SceneElement; handle: HandleName } | null {
    const selected = this.store.getSelected();
    if (selected.length !== 1) return null;
    const el = selected[0]!;
    if (el.type === 'arrow' || el.type === 'line') return null; // those have end-point handles instead
    const b = getBounds(el);
    // The handles turn with the element, so look for the pointer in the element's own frame.
    const local = rotatePoint(p, boundsCenter(b), -angleOf(el));
    // On a small shape a fingertip-sized radius would cover the whole shape: keep the middle for moving it.
    const radius = Math.min(this.handleRadius, Math.max(HANDLE_PX / this.zoom, Math.min(b.width, b.height) / 3));
    const handle = hitHandle(b, local, radius);
    return handle ? { el, handle } : null;
  }

  /** A corner or side handle of the box around several selected elements. */
  private groupHandleHit(p: Point): { box: Bounds; handle: HandleName } | null {
    const selected = this.store.getSelected();
    if (selected.length < 2) return null;
    const box = selectionAABB(selected)!;
    const radius = Math.min(this.handleRadius, Math.max(HANDLE_PX / this.zoom, Math.min(box.width, box.height) / 3));
    const handle = hitHandle(box, p, radius);
    return handle ? { box, handle } : null;
  }

  /** Anything but a line or a frame can start an arrow: the single selected element, or else the one being hovered. */
  private connectTarget(): SceneElement | null {
    const state = this.store.getState();
    const selected = this.store.getSelected();
    const el = selected.length === 1 ? selected[0]! : selected.length === 0 ? (state.elements.find((x) => x.id === state.hoverId) ?? null) : null;
    return el && !isLinear(el) && el.type !== 'frame' ? el : null;
  }

  /** Remembers which element the pointer is on, or close enough to reach its arrow dots. */
  private updateHover(p: Point): void {
    const state = this.store.getState();
    const lookable = state.tool === 'select' && state.selectedIds.length === 0 && !this.coarse;
    if (!lookable) return this.store.setHover(null);
    const ok = (el: SceneElement) => !isLinear(el) && el.type !== 'frame';
    const list = state.elements;
    let found: SceneElement | undefined;
    for (let i = list.length - 1; i >= 0 && !found; i--) {
      const el = list[i]!;
      if (ok(el) && (hitTest(el, p, HIT_PX / this.zoom) || (isShape(el) && hitTest({ ...el, backgroundColor: '#000' }, p, 0)))) found = el;
    }
    // The dots sit outside the shape: keep it while the pointer is on the way to them.
    const reach = (HOVER_REACH_PX + ROTATE_REACH_PX) / this.zoom;
    const current = list.find((x) => x.id === state.hoverId);
    if (!found && current && ok(current)) {
      const b = getBounds(current);
      if (p[0] >= b.x - reach && p[0] <= b.x + b.width + reach && p[1] >= b.y - reach && p[1] <= b.y + b.height + reach) found = current;
    }
    this.store.setHover(found?.id ?? null);
  }

  /** The connection dot of the element under the pointer, as the binding an arrow from it would have. */
  private connectDotHit(p: Point): Binding | null {
    const el = this.connectTarget();
    if (!el) return null;
    const b = getBounds(el);
    const q = rotatePoint(p, boundsCenter(b), -angleOf(el));
    const hit = connectDots(el, this.zoom).find((d) => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) <= this.handleRadius);
    return hit ? { elementId: el.id, side: hit.side } : null;
  }

  /** The turn handle above the selected shape, text or formula. */
  private rotateHandleHit(p: Point): SceneElement | null {
    const selected = this.store.getSelected();
    if (selected.length !== 1 || isLinear(selected[0]!)) return null;
    const [hx, hy] = rotateHandlePosition(selected[0]!, ROTATE_HANDLE_PX / this.zoom);
    return Math.hypot(p[0] - hx, p[1] - hy) <= this.handleRadius ? selected[0]! : null;
  }

  down(e: PointerInfo): void {
    this.coarse = e.pointerType === 'touch';
    const { tool, editing } = this.store.getState();
    if (editing) return;
    if (e.button === 1 || tool === 'hand' || e.space) {
      this.gesture = { kind: 'pan', last: e.screen };
      return;
    }
    if (tool === 'text' || tool === 'formula') {
      // Opened on release: pressing the mouse moves focus to the page, which would close
      // an editor that had just opened.
      this.gesture = { kind: 'place', editor: tool, at: e.scene };
      return;
    }
    if (tool === 'eraser') {
      const before = this.store.getState().elements;
      this.gesture = { kind: 'erase', before, last: e.scene };
      this.eraseAt(e.scene);
      return;
    }
    if (DRAWING.has(tool)) return this.startDrawing(e);
    this.startSelect(e);
  }

  private startDrawing(e: PointerInfo, forced?: { tool: 'arrow'; binding: Binding }): void {
    const { style, elements } = this.store.getState();
    const tool = forced?.tool ?? this.store.getState().tool;
    const arrowTool = tool === 'arrow' || tool === 'elbow' || tool === 'curve';
    // An arrow that starts on a shape sticks to it, from the middle of the nearest side.
    const startBinding = forced ? forced.binding : arrowTool ? findBinding(elements, e.scene, BIND_MARGIN_PX / this.zoom) : null;
    const start: Point = startBinding ? bindingPoint(elements.find((x) => x.id === startBinding.elementId)!, startBinding) : e.scene;
    const made = createElement(tool === 'elbow' || tool === 'curve' ? 'arrow' : (tool as SceneElement['type']), start[0], start[1], style);
    let el: SceneElement = tool === 'elbow' && isLinear(made) ? { ...made, elbow: true } : tool === 'curve' && isLinear(made) ? { ...made, curve: DEFAULT_CURVE } : made;
    if (el.type === 'arrow') el = { ...el, startBinding };
    // A frame goes behind everything, so what is inside stays clickable.
    this.store.setElements(el.type === 'frame' ? [el, ...elements] : [...elements, el]);
    this.store.select([]);
    this.store.setBindHover(startBinding?.elementId ?? null);
    this.gesture = { kind: 'draw', id: el.id, start, startBinding, before: elements };
  }

  private startSelect(e: PointerInfo): void {
    const state = this.store.getState();
    const endpoint = this.endpointHit(e.scene);
    if (endpoint) {
      this.gesture = { kind: 'endpoint', id: endpoint.el.id, which: endpoint.which, before: state.elements };
      return;
    }
    const dot = this.connectDotHit(e.scene);
    if (dot) return this.startDrawing(e, { tool: 'arrow', binding: dot });
    const turn = this.rotateHandleHit(e.scene);
    if (turn) {
      this.gesture = { kind: 'rotate', id: turn.id, center: boundsCenter(getBounds(turn)), before: state.elements };
      return;
    }
    const group = this.groupHandleHit(e.scene);
    if (group) {
      const originals = this.store.getSelected();
      // Text, formulas and turned shapes cannot be stretched out of proportion.
      const uniform = originals.some((el) => el.type === 'text' || el.type === 'formula' || el.type === 'image' || el.type === 'icon' || angleOf(el) !== 0);
      this.gesture = { kind: 'groupResize', ids: new Set(originals.map((x) => x.id)), handle: group.handle, box: group.box, originals, uniform, before: state.elements };
      return;
    }
    const bend = this.bendHandleHit(e.scene);
    if (bend) {
      this.gesture = { kind: 'bend', id: bend.id, before: state.elements };
      return;
    }
    const onHandle = this.selectionHandle(e.scene);
    if (onHandle) {
      this.gesture = {
        kind: 'resize',
        id: onHandle.el.id,
        handle: onHandle.handle,
        original: onHandle.el,
        bounds: getBounds(onHandle.el),
        before: state.elements,
      };
      return;
    }
    const hit = this.topHit(e.scene);
    if (hit) {
      const selected = state.selectedIds.includes(hit.id);
      if (e.shift) {
        this.store.select(selected ? state.selectedIds.filter((id) => id !== hit.id) : [...state.selectedIds, hit.id]);
        if (selected) return;
      } else if (!selected) {
        this.store.select([hit.id]);
      }
      this.gesture = { kind: 'move', before: state.elements, last: e.scene, moved: false, carry: frameContents(this.store.getState().elements, this.store.getSelected()) };
      return;
    }
    if (!e.shift) this.store.select([]);
    this.gesture = { kind: 'marquee', start: e.scene, additive: e.shift, base: e.shift ? state.selectedIds : [] };
  }

  move(e: PointerInfo): void {
    const g = this.gesture;
    if (!g) return this.updateHover(e.scene);
    switch (g.kind) {
      case 'pan':
        this.store.panBy([e.screen[0] - g.last[0], e.screen[1] - g.last[1]]);
        g.last = e.screen;
        return;
      case 'draw':
        return this.updateDrawing(g, e);
      case 'move':
        return this.moveSelection(g, e.scene);
      case 'resize':
        return this.resizeSelection(g, e);
      case 'rotate':
        return this.rotateTo(g, e);
      case 'groupResize':
        return this.resizeGroup(g, e);
      case 'bend':
        return this.moveBend(g, e.scene);
      case 'endpoint':
        return this.moveEndpoint(g, e.scene);
      case 'marquee':
        return this.updateMarquee(g, e.scene);
      case 'erase':
        this.eraseAlong(g.last, e.scene);
        g.last = e.scene;
        return;
      case 'place':
        return;
    }
  }

  private updateDrawing(g: Extract<Gesture, { kind: 'draw' }>, e: PointerInfo): void {
    const state = this.store.getState();
    const current = state.elements.find((el) => el.id === g.id);
    if (!current) return;
    let p = e.scene;
    let next: SceneElement;
    if (current.type === 'freedraw') {
      const point: Point = [p[0] - current.x, p[1] - current.y];
      const last = current.points[current.points.length - 1]!;
      if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 1 / this.zoom) return;
      next = { ...current, points: [...current.points, point] };
    } else if (current.type === 'arrow') {
      const endBinding = findBinding(state.elements, p, BIND_MARGIN_PX / this.zoom, g.startBinding?.elementId);
      const target = endBinding ? state.elements.find((x) => x.id === endBinding.elementId) : undefined;
      if (e.shift && !endBinding && !current.elbow) p = snapAngle(g.start, p);
      const end: Point = endBinding && target ? bindingPoint(target, endBinding) : p;
      this.store.setBindHover(endBinding?.elementId ?? null);
      next = { ...routeArrow(current, g.start, end, { startSide: sideFor(state.elements, g.startBinding), endSide: sideFor(state.elements, endBinding) }), startBinding: g.startBinding, endBinding };
    } else if (isLinear(current)) {
      const dx = p[0] - g.start[0];
      const dy = p[1] - g.start[1];
      if (e.shift) p = snapAngle(g.start, p);
      next = { ...current, points: [[0, 0], [p[0] - g.start[0], p[1] - g.start[1]]], width: Math.abs(dx), height: Math.abs(dy) };
    } else {
      let box = rectFromPoints(g.start, p);
      if (e.shift) {
        const side = Math.max(box.width, box.height);
        box = { x: p[0] < g.start[0] ? g.start[0] - side : g.start[0], y: p[1] < g.start[1] ? g.start[1] - side : g.start[1], width: side, height: side };
      }
      next = { ...current, ...box };
    }
    this.store.setElements(state.elements.map((el) => (el.id === g.id ? next : el)));
  }

  /** Slides the middle segment of an elbow arrow; the position is kept as a ratio so it survives re-routing. */
  private moveBend(g: Extract<Gesture, { kind: 'bend' }>, p: Point): void {
    const list = this.store.getState().elements;
    const el = list.find((x) => x.id === g.id);
    if (el && isCurved(el)) return this.moveCurve(list, el, p);
    if (!el || el.type !== 'arrow' || el.points.length !== 4) return;
    const end = el.points[3]!;
    const horizontal = elbowStartsHorizontal(el);
    const span = horizontal ? end[0] : end[1];
    if (span === 0) return;
    const bend = ((horizontal ? p[0] - el.x : p[1] - el.y) / span);
    const first = el.points[0]!;
    const routed = routeArrow({ ...el, bend }, [el.x + first[0], el.y + first[1]], [el.x + end[0], el.y + end[1]], {
      startSide: sideFor(list, el.startBinding),
      endSide: sideFor(list, el.endBinding),
    });
    this.store.setElements(list.map((x) => (x.id === g.id ? routed : x)));
  }

  /** Pulls a curved arrow's middle: the curve is how far (as a share of the length) the pointer is from the chord. */
  private moveCurve(list: readonly SceneElement[], el: Extract<SceneElement, { points: unknown }>, p: Point): void {
    const a = el.points[0]!;
    const b = el.points[el.points.length - 1]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length === 0) return;
    const offset = (p[0] - el.x - (a[0] + b[0]) / 2) * (-(b[1] - a[1]) / length) + (p[1] - el.y - (a[1] + b[1]) / 2) * ((b[0] - a[0]) / length);
    let curve = Math.max(-MAX_CURVE, Math.min(MAX_CURVE, (2 * offset) / length)); // the middle of the curve is halfway to its control point
    if (Math.abs(curve) < 0.02) curve = curve < 0 ? -0.02 : 0.02; // never exactly straight, or the handle would vanish
    this.store.setElements(list.map((x) => (x.id === el.id ? { ...el, curve } : x)));
  }

  /** Drags one end of an arrow or line; an arrow end near a shape attaches to it, away from shapes it comes loose. */
  private moveEndpoint(g: Extract<Gesture, { kind: 'endpoint' }>, p: Point): void {
    const list = this.store.getState().elements;
    const el = list.find((x) => x.id === g.id);
    if (!el || (el.type !== 'arrow' && el.type !== 'line')) return;
    const first = el.points[0]!;
    const last = el.points[el.points.length - 1]!;
    const fixed: Point = g.which === 'end' ? [el.x + first[0], el.y + first[1]] : [el.x + last[0], el.y + last[1]];
    const binding = canBind(el) ? findBinding(list, p, BIND_MARGIN_PX / this.zoom, g.id) : null;
    const target = binding ? list.find((x) => x.id === binding.elementId) : undefined;
    const moving: Point = binding && target ? bindingPoint(target, binding) : p;
    this.store.setBindHover(binding?.elementId ?? null);
    const fixedBinding = g.which === 'end' ? el.startBinding : el.endBinding;
    const fixedSide = sideFor(list, fixedBinding);
    const routed =
      g.which === 'end'
        ? routeArrow(el, fixed, moving, { startSide: fixedSide, endSide: sideFor(list, binding) })
        : routeArrow(el, moving, fixed, { startSide: sideFor(list, binding), endSide: fixedSide });
    const next =
      el.type === 'arrow'
        ? g.which === 'end'
          ? { ...routed, startBinding: el.startBinding ?? null, endBinding: binding }
          : { ...routed, startBinding: binding, endBinding: el.endBinding ?? null }
        : routed;
    this.store.setElements(list.map((x) => (x.id === g.id ? next : x)));
  }

  private moveSelection(g: Extract<Gesture, { kind: 'move' }>, p: Point): void {
    const dx = p[0] - g.last[0];
    const dy = p[1] - g.last[1];
    if (dx === 0 && dy === 0) return;
    const ids = new Set([...this.store.getState().selectedIds, ...g.carry]);
    const moved = this.store.getState().elements.map((el) => (ids.has(el.id) ? { ...el, x: el.x + dx, y: el.y + dy } : el));
    // An arrow dragged without its shapes comes loose from them.
    this.store.setElements(detachMoved(moved, ids));
    g.last = p;
    g.moved = true;
  }

  private resizeGroup(g: Extract<Gesture, { kind: 'groupResize' }>, e: PointerInfo): void {
    const target = resizeBounds(g.box, g.handle, e.scene, g.uniform || e.shift);
    const scaled = new Map(scaleElements(g.originals, g.ids, g.box, target).map((el) => [el.id, el]));
    const next = this.store.getState().elements.map((el) => scaled.get(el.id) ?? el);
    this.store.setElements(detachMoved(next, g.ids));
  }

  private rotateTo(g: Extract<Gesture, { kind: 'rotate' }>, e: PointerInfo): void {
    // The handle sits straight above the centre, so "up" is angle 0.
    let angle = Math.atan2(e.scene[1] - g.center[1], e.scene[0] - g.center[0]) + Math.PI / 2;
    if (e.shift) angle = Math.round(angle / SNAP) * SNAP;
    const next = normalizeAngle(angle);
    this.store.setElements(this.store.getState().elements.map((el) => (el.id === g.id && !isLinear(el) ? { ...el, angle: next } : el)));
  }

  private resizeSelection(g: Extract<Gesture, { kind: 'resize' }>, e: PointerInfo): void {
    const keepRatio = e.shift || g.original.type === 'text' || g.original.type === 'formula' || g.original.type === 'image' || g.original.type === 'icon';
    const angle = angleOf(g.original);
    const center = boundsCenter(g.bounds);
    // Resize in the element's own frame, then move the box so the side that was not dragged stays put.
    const local = resizeBounds(g.bounds, g.handle, rotatePoint(e.scene, center, -angle), keepRatio);
    const [cx, cy] = rotatePoint(boundsCenter(local), center, angle);
    const target = { x: cx - local.width / 2, y: cy - local.height / 2, width: local.width, height: local.height };
    const resized = applyBounds(g.original, target);
    this.store.setElements(this.store.getState().elements.map((el) => (el.id === g.id ? resized : el)));
  }

  private updateMarquee(g: Extract<Gesture, { kind: 'marquee' }>, p: Point): void {
    const box = rectFromPoints(g.start, p);
    this.store.setMarquee(box);
    const inside = this.store
      .getState()
      .elements.filter((el) => containsBounds(box, getAABB(el)))
      .map((el) => el.id);
    this.store.select(g.additive ? [...new Set([...g.base, ...inside])] : inside);
  }

  private eraseAt(p: Point): void {
    const tolerance = HIT_PX / this.zoom;
    const { elements, selectedIds } = this.store.getState();
    const kept = elements.filter((el) => !hitTest(el, p, tolerance));
    if (kept.length !== elements.length) {
      this.store.setElements(kept);
      this.store.select(selectedIds.filter((id) => kept.some((el) => el.id === id)));
    }
  }

  /** Samples along the stroke so a fast swipe does not skip over thin shapes. */
  private eraseAlong(from: Point, to: Point): void {
    const step = Math.max(1, HIT_PX / this.zoom);
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / step));
    for (let i = 1; i <= steps; i++) {
      this.eraseAt([from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
    }
  }

  up(_e: PointerInfo): void {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    switch (g.kind) {
      case 'draw':
        return this.finishDrawing(g);
      case 'move':
        if (g.moved) this.store.commit(g.before);
        return;
      case 'resize':
      case 'groupResize':
      case 'rotate':
      case 'bend':
      case 'erase':
        this.store.commit(g.before);
        return;
      case 'endpoint':
        this.store.setBindHover(null);
        this.store.commit(g.before);
        return;
      case 'marquee':
        this.store.setMarquee(null);
        return;
      case 'place':
        if (g.editor === 'text') this.store.startEdit({ kind: 'text', id: null, x: g.at[0], y: g.at[1], text: '' });
        else this.store.startEdit({ kind: 'formula', id: null, x: g.at[0], y: g.at[1], latex: '' });
    }
  }

  private finishDrawing(g: Extract<Gesture, { kind: 'draw' }>): void {
    this.store.setBindHover(null);
    const state = this.store.getState();
    const el = state.elements.find((x) => x.id === g.id);
    const big = el ? this.bigEnough(el) : false;
    if (!el || !big) {
      this.store.setElements(g.before);
      return;
    }
    this.store.commit(g.before);
    if (state.toolLock) return; // keep drawing with the same tool
    this.store.setTool('select');
    this.store.select([el.id]);
  }

  private bigEnough(el: SceneElement): boolean {
    const b = getBounds(el);
    const px = MIN_DRAG / this.zoom;
    if (el.type === 'freedraw') return el.points.length > 1;
    return Math.hypot(b.width, b.height) >= px && (isLinear(el) || (b.width >= 1 && b.height >= 1));
  }

  /**
   * Abandons whatever is in progress and puts the board back as it was (a second finger landed, so
   * this was a pinch, not a stroke). Nothing is added to the undo history.
   */
  cancel(): void {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    switch (g.kind) {
      case 'draw':
      case 'endpoint':
      case 'move':
      case 'resize':
      case 'groupResize':
      case 'rotate':
      case 'bend':
      case 'erase':
        this.store.setElements(g.before);
        this.store.setBindHover(null);
        return;
      case 'marquee':
        this.store.setMarquee(null);
        return;
      case 'pan':
      case 'place':
        return;
    }
  }

  doubleClick(e: PointerInfo): void {
    const hit = this.topHit(e.scene) ?? this.shapeContaining(e.scene);
    if (!hit) return;
    if (hit.type !== 'text' && hit.type !== 'formula' && hit.type !== 'freedraw') this.store.editLabel(hit.id);
    else if (hit.type === 'text') this.store.startEdit({ kind: 'text', id: hit.id, x: hit.x, y: hit.y, text: hit.text });
    else if (hit.type === 'formula') this.store.startEdit({ kind: 'formula', id: hit.id, x: hit.x, y: hit.y, latex: hit.latex });
  }

  selectionBounds(): Bounds | null {
    const selected = this.store.getSelected();
    return selectionAABB(selected);
  }
}

function snapAngle(origin: Point, p: Point): Point {
  const dx = p[0] - origin[0];
  const dy = p[1] - origin[1];
  const length = Math.hypot(dx, dy);
  const angle = Math.round(Math.atan2(dy, dx) / SNAP) * SNAP;
  return [origin[0] + Math.cos(angle) * length, origin[1] + Math.sin(angle) * length];
}
