import { describe, expect, it } from 'vitest';
import { findBinding, reconcileBindings, sidePoint } from '../src/core/binding';
import { createElement } from '../src/core/elements';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const info = (x: number, y: number): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0 });
const box = (id: string, x: number, y: number, w = 200, h = 100, over: Record<string, unknown> = {}) => ({ ...createElement('rectangle', x, y), id, width: w, height: h, roughness: 0, ...over }) as SceneElement;
function drag(g: Gestures, a: [number, number], b: [number, number]) {
  g.down(info(...a));
  g.move(info((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  g.move(info(...b));
  g.up(info(...b));
}

describe('a point anywhere along a side', () => {
  it('sidePoint takes a ratio along the side, the middle by default', () => {
    const r = box('r', 0, 0);
    expect(sidePoint(r, 'top')).toEqual([100, 0]);
    expect(sidePoint(r, 'top', 0.25)).toEqual([50, 0]);
    expect(sidePoint(r, 'right', 0.8)).toEqual([200, 80]);
    expect(sidePoint(r, 'bottom', 0)).toEqual([0, 100]);
  });

  it('findBinding reports where along the side the pointer is, and sticks to the middle when near it', () => {
    const list = [box('r', 0, 0)];
    expect(findBinding(list, [50, -2], 10)).toEqual({ elementId: 'r', side: 'top', ratio: 0.25 });
    expect(findBinding(list, [104, -2], 10)).toEqual({ elementId: 'r', side: 'top' });
    expect(findBinding(list, [202, 30], 10)).toEqual({ elementId: 'r', side: 'right', ratio: 0.3 });
  });

  it('keeps the ratio away from the corners', () => {
    expect(findBinding([box('r', 0, 0)], [1, -2], 10)!.ratio).toBeGreaterThanOrEqual(0.08);
  });

  it('a turned shape: the point follows the side as it is seen on the board', () => {
    const r = box('r', 0, 0, 200, 100, { angle: Math.PI / 2 });
    const [x] = sidePoint(r, 'top', 0.25);
    expect(x).toBeGreaterThan(100); // the top side is now the right-hand side
  });

  it('an arrow stays at its ratio when the shape moves or is resized', () => {
    const arrow = { ...createElement('arrow', 0, 0), id: 'a', points: [[0, 0], [10, 10]], width: 10, height: 10, startBinding: { elementId: 'r', side: 'bottom', ratio: 0.25 }, endBinding: null } as unknown as LinearElement;
    const moved = reconcileBindings([box('r', 40, 10), arrow])[1] as LinearElement;
    expect([moved.x, moved.y]).toEqual([90, 110]);
    const wider = reconcileBindings([box('r', 40, 10, 400, 100), arrow])[1] as LinearElement;
    expect(wider.x).toBe(140);
  });
});

describe('drawing arrows onto a side', () => {
  it('ending on the top side at 20% attaches there, and two arrows keep separate points', () => {
    const store = createEditorStore(deps);
    const g = new Gestures(store);
    store.setElements([box('a', 0, 0), box('b', 0, 300)]);
    store.setTool('arrow');
    drag(g, [20, 50], [40, 298]);
    store.setTool('arrow');
    drag(g, [180, 50], [160, 298]);
    const arrows = store.getState().elements.filter((e) => e.type === 'arrow') as LinearElement[];
    expect(arrows).toHaveLength(2);
    expect(arrows[0]!.endBinding).toMatchObject({ elementId: 'b', side: 'top', ratio: 0.2 });
    expect(arrows[1]!.endBinding).toMatchObject({ elementId: 'b', side: 'top', ratio: 0.8 });
    const end = (a: LinearElement) => a.x + a.points[a.points.length - 1]![0];
    expect(end(arrows[0]!)).toBeCloseTo(40);
    expect(end(arrows[1]!)).toBeCloseTo(160);
  });

  it('dragging an arrow end along the side moves it, and stays attached', () => {
    const store = createEditorStore(deps);
    const g = new Gestures(store);
    store.setElements([box('a', 0, 0), box('b', 0, 300)]);
    store.setTool('arrow');
    drag(g, [100, 50], [100, 298]);
    const arrow = store.getState().elements.find((e) => e.type === 'arrow')!;
    store.select([arrow.id]);
    drag(g, [100, 300], [30, 302]);
    const after = store.getState().elements.find((e) => e.type === 'arrow') as LinearElement;
    expect(after.endBinding).toMatchObject({ side: 'top', ratio: 0.15 });
  });
});

describe('saving a ratio', () => {
  it('round-trips, drops nonsense and keeps it between 0 and 1', () => {
    const arrow = { ...createElement('arrow', 0, 0), id: 'a', points: [[0, 0], [10, 10]], width: 10, height: 10, startBinding: { elementId: 'r', side: 'top', ratio: 0.3 }, endBinding: { elementId: 'r', side: 'left', ratio: 9 } } as unknown as SceneElement;
    const back = parseScene(serializeScene([arrow]))[0] as LinearElement;
    expect(back.startBinding).toEqual({ elementId: 'r', side: 'top', ratio: 0.3 });
    expect(back.endBinding).toEqual({ elementId: 'r', side: 'left', ratio: 1 });
    const bad = JSON.parse(serializeScene([arrow]));
    bad.elements[0].startBinding.ratio = 'x';
    expect((parseScene(JSON.stringify(bad))[0] as LinearElement).startBinding).toEqual({ elementId: 'r', side: 'top' });
  });

  it('copying an arrow together with its shapes keeps the ratio', () => {
    const store = createEditorStore(deps);
    const arrow = { ...createElement('arrow', 0, 0), id: 'a', points: [[0, 0], [10, 10]], width: 10, height: 10, startBinding: { elementId: 'r', side: 'top', ratio: 0.3 }, endBinding: null } as unknown as SceneElement;
    store.setElements([box('r', 0, 0), arrow]);
    store.selectAll();
    store.duplicateSelected();
    const copy = store.getState().elements.filter((e) => e.type === 'arrow')[1] as LinearElement;
    expect(copy.startBinding).toMatchObject({ side: 'top', ratio: 0.3 });
    expect(copy.startBinding!.elementId).not.toBe('r');
  });
});
