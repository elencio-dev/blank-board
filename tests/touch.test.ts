import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_ZOOM, sceneToScreen } from '../src/core/camera';
import { createElement } from '../src/core/elements';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { createEditorStore, type EditorStore } from '../src/core/store';
import { MultiTouch, pinchCamera } from '../src/core/touch';
import type { Point, SceneElement } from '../src/core/types';

const pt = (x: number, y: number, over: Partial<PointerInfo> = {}): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0, ...over });
const touch = (x: number, y: number) => pt(x, y, { pointerType: 'touch' });

let store: EditorStore;
let gestures: Gestures;
let mt: MultiTouch;
const els = () => store.getState().elements;

beforeEach(() => {
  store = createEditorStore({ measureText: (t, s) => ({ width: t.length * s * 0.6, height: s * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) });
  gestures = new Gestures(store);
  mt = new MultiTouch(store, gestures);
});

function drag(id: number, from: Point, to: Point, make: (x: number, y: number) => PointerInfo = pt) {
  mt.down(id, make(...from));
  mt.move(id, make((from[0] + to[0]) / 2, (from[1] + to[1]) / 2));
  mt.move(id, make(...to));
  mt.up(id, make(...to));
}

describe('pinchCamera', () => {
  const cam = { x: 0, y: 0, zoom: 1 };

  it('spreading two fingers zooms and keeps the point between them where it is', () => {
    const next = pinchCamera(cam, [[100, 100], [200, 100]], [[50, 100], [250, 100]]);
    expect(next.zoom).toBeCloseTo(2, 5);
    const [sx, sy] = sceneToScreen(next, [150, 100]); // the scene point that was under the midpoint
    expect(sx).toBeCloseTo(150, 5);
    expect(sy).toBeCloseTo(100, 5);
  });

  it('moving both fingers together pans without zooming', () => {
    const next = pinchCamera(cam, [[100, 100], [200, 100]], [[130, 120], [230, 120]]);
    expect(next.zoom).toBeCloseTo(1, 5);
    expect(next.x).toBeCloseTo(-30, 5);
    expect(next.y).toBeCloseTo(-20, 5);
  });

  it('respects the zoom limits and ignores fingers on the same spot', () => {
    expect(pinchCamera(cam, [[100, 100], [101, 100]], [[0, 100], [1000, 100]]).zoom).toBe(MAX_ZOOM);
    expect(pinchCamera(cam, [[100, 100], [100, 100]], [[0, 100], [200, 100]]).zoom).toBe(1);
  });

  it('starts from the camera of the moment the fingers landed, not from where it is now', () => {
    const start = { x: 40, y: 10, zoom: 2 };
    const a = pinchCamera(start, [[100, 100], [200, 100]], [[100, 100], [300, 100]]);
    const b = pinchCamera(start, [[100, 100], [200, 100]], [[100, 100], [300, 100]]);
    expect(a).toEqual(b);
    expect(a.zoom).toBeCloseTo(4, 5);
  });
});

describe('one finger or the mouse', () => {
  it('draws exactly like before', () => {
    store.setTool('rectangle');
    drag(1, [10, 10], [80, 60]);
    expect(els()).toHaveLength(1);
    expect(els()[0]).toMatchObject({ x: 10, y: 10, width: 70, height: 50 });
  });
});

describe('a second finger', () => {
  it('cancels the shape being drawn and starts a pinch', () => {
    store.setTool('rectangle');
    mt.down(1, touch(10, 10));
    mt.move(1, touch(80, 60));
    expect(els()).toHaveLength(1); // being drawn
    mt.down(2, touch(200, 200));
    expect(els()).toHaveLength(0);
    mt.move(2, touch(300, 200)); // fingers move apart
    expect(store.getState().camera.zoom).toBeGreaterThan(1);
  });

  it('puts a shape back where it was if it was being dragged', () => {
    const rect = { ...createElement('rectangle', 20, 20), width: 100, height: 100, backgroundColor: '#ffc9c9' } as SceneElement;
    store.setElements([rect]);
    store.select([rect.id]);
    mt.down(1, touch(70, 70));
    mt.move(1, touch(170, 170));
    expect(els()[0]!.x).toBe(120);
    mt.down(2, touch(300, 300));
    expect(els()[0]).toMatchObject({ x: 20, y: 20 });
    expect(store.getState().history.past).toHaveLength(0); // nothing to undo
  });

  it('the finger that stays down does not draw or move anything after the pinch', () => {
    store.setTool('rectangle');
    mt.down(1, touch(10, 10));
    mt.down(2, touch(200, 200));
    mt.up(2, touch(200, 200));
    mt.move(1, touch(90, 70));
    mt.up(1, touch(90, 70));
    expect(els()).toHaveLength(0);
  });

  it('after everything is lifted, the next finger works normally', () => {
    store.setTool('rectangle');
    mt.down(1, touch(10, 10));
    mt.down(2, touch(200, 200));
    mt.up(1, touch(10, 10));
    mt.up(2, touch(200, 200));
    store.setTool('rectangle');
    drag(3, [10, 10], [80, 60], touch);
    expect(els()).toHaveLength(1);
  });

  it('a third finger is ignored', () => {
    mt.down(1, touch(10, 10));
    mt.down(2, touch(200, 200));
    const zoom = store.getState().camera.zoom;
    mt.down(3, touch(100, 100));
    mt.move(3, touch(500, 500));
    expect(store.getState().camera.zoom).toBe(zoom);
  });
});

describe('fingers are less precise than a mouse', () => {
  function selectedRect() {
    store.setTool('rectangle');
    drag(1, [0, 0], [100, 100]); // selected after drawing; its south-east handle is at (100,100)
    expect(store.getState().selectedIds).toHaveLength(1);
  }

  it('a mouse must hit the handle, a finger can be some pixels away', () => {
    selectedRect();
    drag(1, [114, 114], [160, 160]); // 20px from the handle: a miss for the mouse (draws a selection box instead)
    expect(els()[0]).toMatchObject({ width: 100, height: 100 });
    store.select([els()[0]!.id]);
    drag(2, [114, 114], [160, 160], touch);
    expect(els()[0]).toMatchObject({ width: 160, height: 160 });
  });

  it('on a small shape the handles do not swallow the middle, so a finger can still drag it', () => {
    const small = { ...createElement('rectangle', 0, 0), width: 40, height: 40, backgroundColor: '#ffc9c9' } as SceneElement;
    store.setElements([small]);
    store.select([small.id]);
    drag(1, [20, 20], [70, 70], touch); // centre of the shape: 20px from the nearest handle
    expect(els()[0]).toMatchObject({ x: 50, y: 50, width: 40, height: 40 });
  });

  it('a finger can pick a thin line a few pixels off', () => {
    store.setTool('line');
    drag(1, [0, 0], [100, 0]);
    store.select([]);
    drag(1, [50, 11], [50, 11]); // click 11px below the line with the mouse: misses
    expect(store.getState().selectedIds).toHaveLength(0);
    drag(2, [50, 11], [50, 11], touch);
    expect(store.getState().selectedIds).toHaveLength(1);
  });
});

describe('double tap', () => {
  function text() {
    const t = { ...createElement('text', 100, 100), type: 'text', text: 'oi', fontSize: 28, width: 40, height: 35 } as SceneElement;
    store.setElements([t]);
    return t;
  }
  const tap = (x: number, y: number, at: number, id = 1) => {
    mt.down(id, touch(x, y));
    mt.up(id, touch(x, y), at);
  };

  it('opens a text for editing, like a double click does', () => {
    text();
    tap(110, 110, 1000);
    expect(store.getState().editing).toBeNull();
    tap(111, 110, 1200);
    expect(store.getState().editing).toMatchObject({ kind: 'text' });
  });

  it('needs the two taps to be close in time and in place', () => {
    text();
    tap(110, 110, 1000);
    tap(110, 110, 1600);
    expect(store.getState().editing).toBeNull();
    tap(110, 110, 3000);
    tap(150, 130, 3100);
    expect(store.getState().editing).toBeNull();
  });

  it('a drag is not a tap', () => {
    text();
    mt.down(1, touch(110, 110));
    mt.move(1, touch(160, 160));
    mt.up(1, touch(160, 160), 1000);
    tap(160, 160, 1100);
    expect(store.getState().editing).toBeNull();
  });

  it('is only for touch: the mouse already sends a double click', () => {
    text();
    for (const at of [1000, 1100]) {
      mt.down(1, pt(110, 110));
      mt.up(1, pt(110, 110), at);
    }
    expect(store.getState().editing).toBeNull();
  });
});
