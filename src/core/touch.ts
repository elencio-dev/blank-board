import { clampZoom, screenToScene } from './camera';
import type { Gestures, PointerInfo } from './gestures';
import type { EditorStore } from './store';
import type { Camera, Point } from './types';

type Pair = readonly [Point, Point];

const mid = (p: Pair): Point => [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
const gap = (p: Pair): number => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);

/**
 * The camera for two fingers that started at `from` (screen points) and are now at `to`: the board
 * point that was between the fingers stays between them, and the distance between them sets the zoom.
 */
export function pinchCamera(start: Camera, from: Pair, to: Pair): Camera {
  const before = gap(from);
  const zoom = before < 1 ? start.zoom : clampZoom(start.zoom * (gap(to) / before));
  const anchor = screenToScene(start, mid(from));
  const m = mid(to);
  return { zoom, x: anchor[0] - m[0] / zoom, y: anchor[1] - m[1] / zoom };
}

const DOUBLE_TAP_MS = 350;
const TAP_SLOP_PX = 12;
const DOUBLE_TAP_DISTANCE_PX = 30;

type Tap = { at: number; screen: Point };

/**
 * Sits between the browser's pointer events and `Gestures`: one pointer behaves as before, two
 * pointers pinch and pan the board (and cancel whatever one finger had started), and a double tap
 * with a finger edits text and formulas, since touch screens do not send a double click.
 */
export class MultiTouch {
  private readonly points = new Map<number, Point>();
  private pinch: { from: [Point, Point]; camera: Camera; ids: [number, number] } | null = null;
  /** After a pinch, the finger that stays down must not start drawing. */
  private ignoring = false;
  private downAt: Point | null = null;
  private moved = false;
  private lastTap: Tap | null = null;

  constructor(
    private readonly store: EditorStore,
    private readonly gestures: Gestures,
  ) {}

  down(id: number, e: PointerInfo): void {
    this.points.set(id, e.screen);
    if (this.points.size === 1) {
      this.ignoring = false;
      this.downAt = e.screen;
      this.moved = false;
      this.gestures.down(e);
    } else if (this.points.size === 2 && !this.pinch) {
      this.gestures.cancel();
      this.ignoring = true;
      const [a, b] = [...this.points.keys()] as [number, number];
      this.pinch = { from: [this.points.get(a)!, this.points.get(b)!], camera: this.store.getState().camera, ids: [a, b] };
    }
  }

  move(id: number, e: PointerInfo): void {
    if (!this.points.has(id)) return this.gestures.move(e); // a mouse moving without a button down
    this.points.set(id, e.screen);
    if (this.pinch) {
      const [a, b] = this.pinch.ids;
      const pa = this.points.get(a);
      const pb = this.points.get(b);
      if (pa && pb) this.store.setCamera(pinchCamera(this.pinch.camera, this.pinch.from, [pa, pb]));
      return;
    }
    if (this.ignoring) return;
    if (this.downAt && Math.hypot(e.screen[0] - this.downAt[0], e.screen[1] - this.downAt[1]) > TAP_SLOP_PX) this.moved = true;
    this.gestures.move(e);
  }

  up(id: number, e: PointerInfo, now: number = Date.now()): void {
    if (!this.points.delete(id)) return;
    if (this.pinch) {
      if (this.pinch.ids.includes(id)) this.pinch = null;
      if (this.points.size === 0) this.ignoring = false;
      return;
    }
    if (this.ignoring) {
      if (this.points.size === 0) this.ignoring = false;
      return;
    }
    this.gestures.up(e);
    if (e.pointerType === 'touch') this.countTap(e, now);
  }

  private countTap(e: PointerInfo, now: number): void {
    if (this.moved) {
      this.lastTap = null;
      return;
    }
    const prev = this.lastTap;
    const again = prev && now - prev.at <= DOUBLE_TAP_MS && Math.hypot(e.screen[0] - prev.screen[0], e.screen[1] - prev.screen[1]) <= DOUBLE_TAP_DISTANCE_PX;
    if (again) {
      this.lastTap = null;
      this.gestures.doubleClick(e);
    } else {
      this.lastTap = { at: now, screen: e.screen };
    }
  }
}
