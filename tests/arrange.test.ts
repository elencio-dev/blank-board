import { beforeEach, describe, expect, it } from 'vitest';
import { alignElements, distributeElements } from '../src/core/arrange';
import { createElement } from '../src/core/elements';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { createEditorStore, type EditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const box = (id: string, x: number, y: number, w: number, h: number, over: Partial<SceneElement> = {}) => ({ ...createElement('rectangle', x, y), id, width: w, height: h, backgroundColor: '#ffc9c9', ...over }) as SceneElement;
const all = (list: SceneElement[]) => new Set(list.map((e) => e.id));
const at = (list: readonly SceneElement[], id: string) => list.find((e) => e.id === id)!;

const A = () => box('A', 0, 0, 40, 40);
const B = () => box('B', 100, 50, 20, 20);
const C = () => box('C', 200, 20, 60, 10);

describe('alignElements', () => {
  const list = [A(), B(), C()];
  const run = (kind: Parameters<typeof alignElements>[2]) => alignElements(list, all(list), kind);

  it('left, right, top and bottom use the outermost edge of the group', () => {
    expect(run('left').map((e) => e.x)).toEqual([0, 0, 0]);
    expect(run('right').map((e) => e.x)).toEqual([220, 240, 200]); // right edge 260
    expect(run('top').map((e) => e.y)).toEqual([0, 0, 0]);
    expect(run('bottom').map((e) => e.y)).toEqual([30, 50, 60]); // bottom edge 70
  });

  it('centering uses the middle of the whole group', () => {
    expect(run('centerX').map((e) => e.x)).toEqual([110, 120, 100]); // middle 130
    expect(run('centerY').map((e) => e.y)).toEqual([15, 25, 30]); // middle 35
  });

  it('only moves what is selected and keeps the drawing order', () => {
    const out = alignElements(list, new Set(['A', 'B']), 'left');
    expect(out.map((e) => e.id)).toEqual(['A', 'B', 'C']);
    expect(at(out, 'C')).toBe(list[2]); // untouched: same object
    expect(at(out, 'B').x).toBe(0);
  });

  it('looks at where a turned shape really is', () => {
    const turned = box('T', 0, 0, 100, 20, { angle: Math.PI / 2 }); // as drawn it covers x 40..60
    const other = box('O', 100, 0, 10, 10);
    const out = alignElements([turned, other], new Set(['T', 'O']), 'left');
    expect(at(out, 'T').x).toBe(0); // already at the left
    expect(at(out, 'O').x).toBe(40);
  });

  it('moves lines and arrows too', () => {
    const line = { ...createElement('line', 100, 100), id: 'L', points: [[0, 0], [50, 10]], width: 50, height: 10 } as LinearElement;
    const out = alignElements([A(), line], new Set(['A', 'L']), 'left');
    expect(at(out, 'L').x).toBe(0);
  });
});

describe('distributeElements', () => {
  it('leaves the same gap between neighbours, keeping the first and last where they are', () => {
    const list = [A(), box('B', 60, 0, 20, 20), box('C', 200, 0, 60, 10)];
    const out = distributeElements(list, all(list), 'horizontal');
    // span 0..260, widths 40+20+60 = 120, two gaps of 70
    expect(out.map((e) => e.x)).toEqual([0, 110, 200]);
    const v = [box('A', 0, 0, 10, 40), box('B', 0, 50, 10, 20), box('C', 0, 300, 10, 60)];
    expect(distributeElements(v, all(v), 'vertical').map((e) => e.y)).toEqual([0, 160, 300]); // span 360, heights 120, two gaps of 120
  });

  it('sorts by position, not by drawing order', () => {
    const list = [box('C', 200, 0, 60, 10), A(), box('B', 60, 0, 20, 20)];
    const out = distributeElements(list, all(list), 'horizontal');
    expect(at(out, 'B').x).toBe(110);
    expect(out.map((e) => e.id)).toEqual(['C', 'A', 'B']);
  });

  it('needs three or more', () => {
    const two = [A(), B()];
    expect(distributeElements(two, all(two), 'horizontal')).toEqual(two);
  });
});

describe('through the editor', () => {
  let store: EditorStore;
  beforeEach(() => {
    store = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) });
  });

  it('alignSelected is one undo step', () => {
    store.setElements([A(), B(), C()]);
    store.selectAll();
    store.alignSelected('left');
    expect(store.getState().elements.map((e) => e.x)).toEqual([0, 0, 0]);
    expect(store.getState().history.past).toHaveLength(1);
    store.undo();
    expect(store.getState().elements.map((e) => e.x)).toEqual([0, 100, 200]);
  });

  it('does nothing, and records nothing, with fewer than two selected or when already aligned', () => {
    store.setElements([A(), box('B', 0, 100, 20, 20)]);
    store.select(['A']);
    store.alignSelected('left');
    expect(store.getState().history.past).toHaveLength(0);
    store.selectAll();
    store.alignSelected('left'); // both already at x = 0
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('arrows attached to an aligned shape follow it', () => {
    const arrow = { ...createElement('arrow', 40, 20), id: 'AR', points: [[0, 0], [60, 40]], startBinding: { elementId: 'A', side: 'right' }, endBinding: { elementId: 'B', side: 'left' } } as LinearElement;
    store.setElements([A(), B(), arrow]);
    store.select(['A', 'B']);
    store.alignSelected('top');
    const out = store.getState().elements.find((e) => e.id === 'AR') as LinearElement;
    expect([out.x, out.y]).toEqual([40, 20]); // A's right side middle
    expect([out.x + out.points[1]![0], out.y + out.points[1]![1]]).toEqual([100, 10]); // B moved up to y 0: its left middle
  });

  it('distributeSelected works on three', () => {
    store.setElements([A(), box('B', 60, 0, 20, 20), box('C', 200, 0, 60, 10)]);
    store.selectAll();
    store.distributeSelected('horizontal');
    expect(store.getState().elements.map((e) => e.x)).toEqual([0, 110, 200]);
  });
});

describe('resizing a group', () => {
  const info = (x: number, y: number, over: Partial<PointerInfo> = {}): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0, ...over });
  let store: EditorStore;
  let g: Gestures;
  const drag = (from: [number, number], to: [number, number], over: Partial<PointerInfo> = {}) => {
    g.down(info(...from, over));
    g.move(info((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, over));
    g.move(info(...to, over));
    g.up(info(...to, over));
  };
  const els = () => store.getState().elements;

  beforeEach(() => {
    store = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) });
    g = new Gestures(store);
  });

  it('stretches every shape with the box around them', () => {
    store.setElements([box('A', 0, 0, 100, 100), box('B', 200, 0, 100, 100)]);
    store.selectAll();
    drag([300, 50], [600, 50]); // east handle of the group box (0..300)
    expect(at(els(), 'A')).toMatchObject({ x: 0, width: 200, height: 100 });
    expect(at(els(), 'B')).toMatchObject({ x: 400, width: 200, height: 100 });
  });

  it('scales both ways from a corner, and keeps the proportion with Shift', () => {
    store.setElements([box('A', 0, 0, 100, 100), box('B', 200, 0, 100, 100)]);
    store.selectAll();
    drag([300, 100], [600, 200], { shift: true }); // south-east corner: both sizes double
    expect(at(els(), 'A')).toMatchObject({ x: 0, y: 0, width: 200, height: 200 });
    expect(at(els(), 'B')).toMatchObject({ x: 400, y: 0, width: 200, height: 200 });
  });

  it('keeps the proportion on its own when text, formulas or turned shapes are in the group', () => {
    const text = { ...createElement('text', 200, 0), id: 'T', type: 'text', text: 'oi', fontSize: 20, width: 60, height: 100 } as SceneElement;
    store.setElements([box('A', 0, 0, 100, 100), text]);
    store.selectAll();
    drag([260, 50], [520, 50]); // east handle: width doubles
    expect(at(els(), 'A')).toMatchObject({ width: 200, height: 200 });
    expect((at(els(), 'T') as { fontSize: number }).fontSize).toBeCloseTo(40, 5);
    const turned = box('R', 0, 0, 100, 100, { angle: 0.5 });
    store.setElements([turned, box('B', 200, 0, 100, 100)]);
    store.selectAll();
    const before = els();
    expect(at(before, 'R').angle).toBe(0.5);
    drag([300, 50], [600, 50]);
    expect(at(els(), 'R').angle).toBe(0.5);
    expect(at(els(), 'R').width).toBeCloseTo(at(els(), 'R').height, 5); // still square
  });

  it('is one undo step, and the group is not dragged when its handle is grabbed', () => {
    store.setElements([box('A', 0, 0, 100, 100), box('B', 200, 0, 100, 100)]);
    store.selectAll();
    drag([300, 50], [600, 50]);
    expect(store.getState().history.past).toHaveLength(1);
    store.undo();
    expect(at(els(), 'B')).toMatchObject({ x: 200, width: 100 });
  });

  it('can be abandoned halfway (a second finger)', () => {
    store.setElements([box('A', 0, 0, 100, 100), box('B', 200, 0, 100, 100)]);
    store.selectAll();
    g.down(info(300, 50));
    g.move(info(600, 50));
    expect(at(els(), 'B').width).toBe(200);
    g.cancel();
    expect(at(els(), 'B')).toMatchObject({ x: 200, width: 100 });
  });

  it('a line in the group is scaled along with the shapes', () => {
    const line = { ...createElement('line', 0, 120), id: 'L', points: [[0, 0], [100, 0]], width: 100, height: 0 } as LinearElement;
    store.setElements([box('A', 0, 0, 100, 100), line]);
    store.selectAll();
    drag([100, 60], [300, 60]); // east handle of the box 0..100 x 0..120
    expect((at(els(), 'L') as LinearElement).points[1]![0]).toBeCloseTo(300, 5);
  });
});
