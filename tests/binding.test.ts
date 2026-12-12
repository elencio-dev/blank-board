import { beforeEach, describe, expect, it } from 'vitest';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { createEditorStore, type EditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const info = (x: number, y: number, over: Partial<PointerInfo> = {}): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0, ...over });

let store: EditorStore;
let g: Gestures;

function drag(from: [number, number], to: [number, number], over: Partial<PointerInfo> = {}) {
  g.down(info(...from, over));
  g.move(info((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, over));
  g.move(info(...to, over));
  g.up(info(...to, over));
}

const els = () => store.getState().elements;
const arrow = () => els().find((e) => e.type === 'arrow') as LinearElement;
const rects = () => els().filter((e) => e.type === 'rectangle');
const abs = (a: LinearElement) => a.points.map((p) => [a.x + p[0], a.y + p[1]]);

beforeEach(() => {
  store = createEditorStore({
    measureText: (text, size) => ({ width: text.length * size * 0.6, height: size * 1.25 }),
    measureFormula: () => ({ width: 50, height: 30 }),
  });
  g = new Gestures(store);
  // A at (0,0)-(100,100) and B at (300,0)-(400,100)
  store.setTool('rectangle');
  drag([0, 0], [100, 100]);
  store.setTool('rectangle');
  drag([300, 0], [400, 100]);
  store.select([]);
});

function connect(tool: 'arrow' | 'elbow' = 'arrow') {
  store.setTool(tool);
  drag([95, 50], [305, 50]); // from near A's right edge to near B's left edge
  return arrow();
}

describe('arrows stick to shapes', () => {
  it('snaps both ends to the middle of the nearest side and remembers the shapes', () => {
    const [a, b] = rects();
    const arr = connect();
    expect(arr.startBinding).toEqual({ elementId: a!.id, side: 'right' });
    expect(arr.endBinding).toEqual({ elementId: b!.id, side: 'left' });
    expect(abs(arr)).toEqual([[100, 50], [300, 50]]);
  });

  it('an end that lands on empty space stays free', () => {
    store.setTool('arrow');
    drag([95, 50], [200, 300]);
    expect(arrow().startBinding).toBeTruthy();
    expect(arrow().endBinding ?? null).toBeNull();
    expect(abs(arrow())[1]).toEqual([200, 300]);
  });

  it('highlights the shape it will attach to while drawing, and stops at release', () => {
    store.setTool('arrow');
    g.down(info(95, 50));
    g.move(info(200, 60));
    expect(store.getState().bindHover).toBeNull();
    g.move(info(305, 50));
    expect(store.getState().bindHover).toBe(rects()[1]!.id);
    g.up(info(305, 50));
    expect(store.getState().bindHover).toBeNull();
  });
});

describe('arrows follow the shapes', () => {
  it('moving a shape drags the end of the arrow with it', () => {
    connect();
    drag([350, 0], [350, 100]); // grab B's top edge and move it down 100
    expect(abs(arrow())).toEqual([[100, 50], [300, 150]]);
    expect(arrow().endBinding).toBeTruthy();
  });

  it('moving with the arrow keys works too', () => {
    connect();
    store.select([rects()[0]!.id]);
    store.nudge(0, 40);
    expect(abs(arrow())[0]).toEqual([100, 90]);
  });

  it('resizing a shape moves the attachment point with its side', () => {
    connect();
    store.select([rects()[1]!.id]);
    drag([350, 100], [350, 200]); // south handle: B is now 200 tall, left side middle at y=100
    expect(abs(arrow())[1]).toEqual([300, 100]);
  });

  it('elbow arrows re-route with right angles', () => {
    connect('elbow');
    expect(abs(arrow())).toEqual([[100, 50], [300, 50]]); // aligned: straight
    drag([350, 0], [350, 100]);
    expect(abs(arrow())).toEqual([[100, 50], [200, 50], [200, 150], [300, 150]]);
  });

  it('an elbow arrow leaving the top of a shape goes up first', () => {
    store.setTool('elbow');
    drag([50, 5], [350, 95]); // from A's top edge to near B's bottom edge
    const arr = arrow();
    expect(arr.startBinding?.side).toBe('top');
    expect(abs(arr)[0]).toEqual([50, 0]);
    expect(arr.points[1]![0]).toBe(0); // first segment is vertical
  });

  it('dragging the bend keeps the bend when a shape moves', () => {
    connect('elbow');
    drag([350, 0], [350, 100]);
    store.select([arrow().id]);
    drag([200, 100], [150, 100]); // bend handle: middle of the vertical segment
    expect(abs(arrow())).toEqual([[100, 50], [150, 50], [150, 150], [300, 150]]);
    store.select([rects()[1]!.id]);
    store.nudge(100, 0);
    expect(abs(arrow())).toEqual([[100, 50], [175, 50], [175, 150], [400, 150]]);
  });
});

describe('breaking and keeping the link', () => {
  it('deleting a shape unlinks the arrow but keeps its line; undo links it again', () => {
    connect();
    store.select([rects()[1]!.id]);
    store.deleteSelected();
    expect(arrow().endBinding ?? null).toBeNull();
    expect(arrow().startBinding).toBeTruthy();
    expect(abs(arrow())).toEqual([[100, 50], [300, 50]]);
    store.undo();
    expect(arrow().endBinding).toBeTruthy();
  });

  it('moving the arrow alone detaches it', () => {
    connect();
    store.select([arrow().id]);
    store.nudge(0, 30);
    expect(arrow().startBinding ?? null).toBeNull();
    expect(arrow().endBinding ?? null).toBeNull();
    expect(abs(arrow())).toEqual([[100, 80], [300, 80]]);
  });

  it('moving the arrow together with its shapes keeps the link', () => {
    connect();
    store.selectAll();
    store.nudge(10, 10);
    expect(arrow().startBinding).toBeTruthy();
    expect(arrow().endBinding).toBeTruthy();
    expect(abs(arrow())).toEqual([[110, 60], [310, 60]]);
  });

  it('can be re-attached by dragging an end onto another shape, and freed by dragging it away', () => {
    store.setTool('arrow');
    drag([95, 50], [200, 300]);
    expect(arrow().endBinding ?? null).toBeNull();
    drag([200, 300], [350, 95]); // end handle onto B's bottom area
    expect(arrow().endBinding).toEqual({ elementId: rects()[1]!.id, side: 'bottom' });
    expect(abs(arrow())[1]).toEqual([350, 100]);
    drag([350, 100], [600, 400]);
    expect(arrow().endBinding ?? null).toBeNull();
    expect(abs(arrow())[1]).toEqual([600, 400]);
  });
});

describe('copies', () => {
  it('copying only the arrow gives a free arrow', () => {
    connect();
    store.select([arrow().id]);
    store.duplicateSelected();
    const copy = els().filter((e) => e.type === 'arrow')[1] as LinearElement;
    expect(copy.startBinding ?? null).toBeNull();
    expect(copy.endBinding ?? null).toBeNull();
  });

  it('copying the arrow with its shapes links the copy to the copied shapes', () => {
    connect();
    store.selectAll();
    store.duplicateSelected();
    const all: SceneElement[] = [...els()];
    const copyArrow = all.filter((e) => e.type === 'arrow')[1] as LinearElement;
    const copiedRects = all.filter((e) => e.type === 'rectangle').slice(2);
    expect(copyArrow.startBinding?.elementId).toBe(copiedRects[0]!.id);
    expect(copyArrow.endBinding?.elementId).toBe(copiedRects[1]!.id);
    expect(arrow().startBinding?.elementId).toBe(rects()[0]!.id); // the original is untouched
  });
});
