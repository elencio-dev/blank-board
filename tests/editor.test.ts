import { beforeEach, describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { createEditorStore, type EditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const info = (x: number, y: number, over: Partial<PointerInfo> = {}): PointerInfo => ({
  scene: [x, y],
  screen: [x, y],
  shift: false,
  button: 0,
  ...over,
});

function setup() {
  const store = createEditorStore({
    measureText: (text, fontSize) => ({ width: text.length * fontSize * 0.6, height: fontSize * 1.25 }),
    measureFormula: (latex, fontSize) => (latex.includes('BAD') ? null : { width: latex.length * fontSize * 0.5, height: fontSize * 1.5 }),
  });
  return { store, gestures: new Gestures(store) };
}

function drag(g: Gestures, from: [number, number], to: [number, number], over: Partial<PointerInfo> = {}) {
  g.down(info(...from, over));
  g.move(info((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, over));
  g.move(info(...to, over));
  g.up(info(...to, over));
}

const els = (s: EditorStore) => s.getState().elements;
const byType = (s: EditorStore, type: SceneElement['type']) => els(s).filter((e) => e.type === type);

let t: ReturnType<typeof setup>;
beforeEach(() => {
  t = setup();
});

describe('drawing', () => {
  it('drags out a rectangle, selects it and returns to the select tool', () => {
    t.store.setTool('rectangle');
    drag(t.gestures, [10, 20], [110, 80]);
    const [r] = els(t.store);
    expect(r).toMatchObject({ type: 'rectangle', x: 10, y: 20, width: 100, height: 60 });
    expect(t.store.getState().selectedIds).toEqual([r!.id]);
    expect(t.store.getState().tool).toBe('select');
  });

  it('normalizes a drag toward the top-left', () => {
    t.store.setTool('ellipse');
    drag(t.gestures, [200, 200], [150, 120]);
    expect(els(t.store)[0]).toMatchObject({ x: 150, y: 120, width: 50, height: 80 });
  });

  it('a click without dragging creates nothing', () => {
    t.store.setTool('rectangle');
    t.gestures.down(info(5, 5));
    t.gestures.up(info(5, 5));
    expect(els(t.store)).toHaveLength(0);
    expect(t.store.getState().history.past).toHaveLength(0);
  });

  it('draws an arrow from the start to the pointer', () => {
    t.store.setTool('arrow');
    drag(t.gestures, [0, 0], [100, 50]);
    const a = els(t.store)[0] as LinearElement;
    expect(a.type).toBe('arrow');
    expect(a.points).toEqual([[0, 0], [100, 50]]);
  });

  it('shift snaps lines to 15 degree steps', () => {
    t.store.setTool('line');
    drag(t.gestures, [0, 0], [100, 4], { shift: true });
    const l = els(t.store)[0] as LinearElement;
    expect(l.points[1]![1]).toBeCloseTo(0);
  });

  it('freehand collects the path', () => {
    t.store.setTool('freedraw');
    t.gestures.down(info(0, 0));
    for (let i = 1; i <= 5; i++) t.gestures.move(info(i * 10, i * 3));
    t.gestures.up(info(50, 15));
    const f = els(t.store)[0] as LinearElement;
    expect(f.type).toBe('freedraw');
    expect(f.points.length).toBeGreaterThan(3);
  });

  it('one undo removes the whole drawing', () => {
    t.store.setTool('rectangle');
    drag(t.gestures, [0, 0], [50, 50]);
    t.store.undo();
    expect(els(t.store)).toHaveLength(0);
    t.store.redo();
    expect(els(t.store)).toHaveLength(1);
  });
});

function twoShapes() {
  t.store.setTool('rectangle');
  drag(t.gestures, [0, 0], [100, 100]);
  t.store.setTool('rectangle');
  drag(t.gestures, [300, 0], [400, 100]);
  t.store.select([]);
}

describe('selecting and moving', () => {
  it('clicking a border selects, shift adds, clicking empty space clears', () => {
    twoShapes();
    const [a, b] = els(t.store);
    t.gestures.down(info(0, 50));
    t.gestures.up(info(0, 50));
    expect(t.store.getState().selectedIds).toEqual([a!.id]);
    t.gestures.down(info(300, 50, { shift: true }));
    t.gestures.up(info(300, 50, { shift: true }));
    expect(t.store.getState().selectedIds).toEqual([a!.id, b!.id]);
    t.gestures.down(info(700, 700));
    t.gestures.up(info(700, 700));
    expect(t.store.getState().selectedIds).toEqual([]);
  });

  it('a marquee selects what it fully contains', () => {
    twoShapes();
    drag(t.gestures, [-20, -20], [150, 150]);
    expect(t.store.getState().selectedIds).toEqual([els(t.store)[0]!.id]);
    expect(t.store.getState().marquee).toBeNull();
  });

  it('dragging moves the selection as a single undo step', () => {
    twoShapes();
    const before = els(t.store)[0]!;
    drag(t.gestures, [0, 50], [40, 80]);
    expect(els(t.store)[0]).toMatchObject({ x: before.x + 40, y: before.y + 30 });
    t.store.undo();
    expect(els(t.store)[0]).toMatchObject({ x: before.x, y: before.y });
  });

  it('dragging a handle resizes', () => {
    twoShapes();
    t.store.select([els(t.store)[0]!.id]);
    drag(t.gestures, [100, 100], [160, 140]); // south-east handle
    expect(els(t.store)[0]).toMatchObject({ width: 160, height: 140 });
  });

  it('nudges with the keyboard', () => {
    twoShapes();
    t.store.select([els(t.store)[0]!.id]);
    t.store.nudge(10, -5);
    expect(els(t.store)[0]).toMatchObject({ x: 10, y: -5 });
  });
});

describe('eraser', () => {
  it('removes what the pointer passes over, in one undo step', () => {
    twoShapes();
    t.store.setTool('eraser');
    t.gestures.down(info(0, 50));
    t.gestures.move(info(300, 50));
    t.gestures.up(info(300, 50));
    expect(els(t.store)).toHaveLength(0);
    t.store.undo();
    expect(els(t.store)).toHaveLength(2);
  });
});

describe('editing the selection', () => {
  it('deletes, duplicates, copies and pastes', () => {
    twoShapes();
    const first = els(t.store)[0]!;
    t.store.select([first.id]);
    t.store.duplicateSelected();
    expect(els(t.store)).toHaveLength(3);
    expect(t.store.getState().selectedIds).not.toContain(first.id);
    t.store.deleteSelected();
    expect(els(t.store)).toHaveLength(2);

    t.store.select([first.id]);
    t.store.copy();
    t.store.paste();
    expect(els(t.store)).toHaveLength(3);
    expect(new Set(els(t.store).map((e) => e.id)).size).toBe(3);
  });

  it('style changes apply to the selection and become the default', () => {
    twoShapes();
    t.store.select([els(t.store)[0]!.id]);
    t.store.setStyle({ strokeColor: '#e03131', strokeWidth: 4 });
    expect(els(t.store)[0]).toMatchObject({ strokeColor: '#e03131', strokeWidth: 4 });
    expect(els(t.store)[1]).toMatchObject({ strokeColor: '#1e1e1e' });
    expect(t.store.getState().style.strokeColor).toBe('#e03131');
    t.store.undo();
    expect(els(t.store)[0]).toMatchObject({ strokeColor: '#1e1e1e' });
  });

  it('changes the order', () => {
    twoShapes();
    const [a, b] = els(t.store);
    t.store.select([a!.id]);
    t.store.reorder('front');
    expect(els(t.store).map((e) => e.id)).toEqual([b!.id, a!.id]);
    t.store.reorder('back');
    expect(els(t.store).map((e) => e.id)).toEqual([a!.id, b!.id]);
  });
});

describe('text', () => {
  it('opens an editor where you click and creates the text', () => {
    t.store.setTool('text');
    t.gestures.down(info(50, 60));
    t.gestures.up(info(50, 60));
    expect(t.store.getState().editing).toMatchObject({ kind: 'text', id: null, x: 50, y: 60 });
    t.store.commitText('Olá');
    expect(byType(t.store, 'text')[0]).toMatchObject({ text: 'Olá', x: 50, y: 60 });
    expect(t.store.getState().editing).toBeNull();
    expect(t.store.getState().tool).toBe('select');
  });

  it('empty text creates nothing, and clearing existing text removes it', () => {
    t.store.setTool('text');
    t.gestures.down(info(0, 0));
    t.gestures.up(info(0, 0));
    t.store.commitText('   ');
    expect(els(t.store)).toHaveLength(0);

    t.store.setTool('text');
    t.gestures.down(info(0, 0));
    t.gestures.up(info(0, 0));
    t.store.commitText('x');
    t.gestures.doubleClick(info(2, 2));
    t.store.commitText('');
    expect(els(t.store)).toHaveLength(0);
  });
});

describe('formulas', () => {
  it('clicking with the formula tool opens the formula editor', () => {
    t.store.setTool('formula');
    t.gestures.down(info(120, 90));
    t.gestures.up(info(120, 90));
    expect(t.store.getState().editing).toMatchObject({ kind: 'formula', id: null, x: 120, y: 90 });
  });

  it('inserts a formula sized by the renderer and selects it', () => {
    t.store.setTool('formula');
    t.gestures.down(info(120, 90));
    t.gestures.up(info(120, 90));
    expect(t.store.commitFormula('E=mc^2')).toBe(true);
    const f = byType(t.store, 'formula')[0]!;
    expect(f).toMatchObject({ latex: 'E=mc^2', x: 120, y: 90 });
    expect(f.width).toBeGreaterThan(0);
    expect(t.store.getState().selectedIds).toEqual([f.id]);
  });

  it('refuses a formula that does not render, keeping the editor open', () => {
    t.store.setTool('formula');
    t.gestures.down(info(0, 0));
    t.gestures.up(info(0, 0));
    expect(t.store.commitFormula('\\BAD{')).toBe(false);
    expect(els(t.store)).toHaveLength(0);
    expect(t.store.getState().editing).not.toBeNull();
  });

  it('double-clicking a formula edits it in place and resizes it', () => {
    t.store.setTool('formula');
    t.gestures.down(info(0, 0));
    t.gestures.up(info(0, 0));
    t.store.commitFormula('a');
    const before = byType(t.store, 'formula')[0]!;
    t.gestures.doubleClick(info(before.x + 1, before.y + 1));
    expect(t.store.getState().editing).toMatchObject({ kind: 'formula', id: before.id, latex: 'a' });
    t.store.commitFormula('\\frac{a+b}{c+d}');
    const after = byType(t.store, 'formula')[0]!;
    expect(els(t.store)).toHaveLength(1);
    expect(after.id).toBe(before.id);
    expect(after.width).toBeGreaterThan(before.width);
  });

  it('empty formula text cancels', () => {
    t.store.setTool('formula');
    t.gestures.down(info(0, 0));
    t.gestures.up(info(0, 0));
    expect(t.store.commitFormula('  ')).toBe(true);
    expect(els(t.store)).toHaveLength(0);
    expect(t.store.getState().editing).toBeNull();
  });

  it('resizing a formula scales its font', () => {
    t.store.setTool('formula');
    t.gestures.down(info(0, 0));
    t.gestures.up(info(0, 0));
    t.store.commitFormula('abcd');
    const f = byType(t.store, 'formula')[0]!;
    drag(t.gestures, [f.x + f.width, f.y + f.height], [f.x + f.width * 2, f.y + f.height * 2]);
    expect(byType(t.store, 'formula')[0]).toMatchObject({ fontSize: f.type === 'formula' ? f.fontSize * 2 : 0 });
  });
});

describe('view', () => {
  it('the hand tool pans the camera', () => {
    t.store.setTool('hand');
    t.gestures.down(info(100, 100));
    t.gestures.move(info(160, 130));
    t.gestures.up(info(160, 130));
    expect(t.store.getState().camera).toMatchObject({ x: -60, y: -30, zoom: 1 });
  });

  it('zooms around a point', () => {
    t.store.zoom(2, [200, 100]);
    expect(t.store.getState().camera.zoom).toBe(2);
  });

  it('clearing the board can be undone', () => {
    twoShapes();
    t.store.clear();
    expect(els(t.store)).toHaveLength(0);
    t.store.undo();
    expect(els(t.store)).toHaveLength(2);
  });

  it('loading a scene replaces the board and starts a fresh history', () => {
    twoShapes();
    t.store.load([createElement('ellipse', 0, 0)]);
    expect(els(t.store)).toHaveLength(1);
    expect(t.store.getState().history.past).toHaveLength(0);
  });
});

describe('opening an editor must not lose focus to the click that opened it', () => {
  it('text and formula editors open when the click is released, not when it is pressed', () => {
    // Pressing the mouse on the canvas moves focus to the page; an editor opened at that moment
    // would lose focus immediately and close itself. Opening on release keeps it.
    t.store.setTool('text');
    t.gestures.down(info(50, 60));
    expect(t.store.getState().editing).toBeNull();
    t.gestures.up(info(50, 60));
    expect(t.store.getState().editing).toMatchObject({ kind: 'text', x: 50, y: 60 });

    t.store.cancelEdit();
    t.store.setTool('formula');
    t.gestures.down(info(10, 20));
    expect(t.store.getState().editing).toBeNull();
    t.gestures.up(info(10, 20));
    expect(t.store.getState().editing).toMatchObject({ kind: 'formula', x: 10, y: 20 });
  });

  it('dragging with the text tool places the text where the press started', () => {
    t.store.setTool('text');
    t.gestures.down(info(5, 5));
    t.gestures.move(info(40, 40));
    t.gestures.up(info(40, 40));
    expect(t.store.getState().editing).toMatchObject({ kind: 'text', x: 5, y: 5 });
  });
});

describe('elbow arrows (lines that change direction)', () => {
  function elbow(from: [number, number], to: [number, number]) {
    t.store.setTool('elbow');
    drag(t.gestures, from, to);
    return els(t.store)[0] as LinearElement;
  }

  it('goes across, turns, and continues, ending in an arrowhead', () => {
    const a = elbow([0, 0], [100, 40]);
    expect(a.type).toBe('arrow');
    expect(a.elbow).toBe(true);
    expect(a.points).toEqual([[0, 0], [50, 0], [50, 40], [100, 40]]);
  });

  it('turns the other way when the drag is mostly vertical', () => {
    expect(elbow([0, 0], [20, 100]).points).toEqual([[0, 0], [0, 50], [20, 50], [20, 100]]);
  });

  it('stays straight when start and end are aligned', () => {
    expect(elbow([0, 0], [100, 0]).points).toEqual([[0, 0], [100, 0]]);
  });

  it('every segment is horizontal or vertical, also towards the top-left', () => {
    const a = elbow([200, 200], [120, 90]);
    for (let i = 1; i < a.points.length; i++) {
      const [p, q] = [a.points[i - 1]!, a.points[i]!];
      expect(p[0] === q[0] || p[1] === q[1]).toBe(true);
    }
  });

  it('can be selected by clicking any of its segments', () => {
    elbow([0, 0], [100, 40]);
    t.store.select([]);
    t.gestures.down(info(50, 20)); // the vertical middle segment
    t.gestures.up(info(50, 20));
    expect(t.store.getState().selectedIds).toHaveLength(1);
  });

  it('dragging the bend handle moves the middle segment', () => {
    const a = elbow([0, 0], [100, 40]); // selected after drawing; bend handle at (50, 20)
    drag(t.gestures, [50, 20], [80, 20]);
    const out = els(t.store)[0] as LinearElement;
    expect(out.points).toEqual([[0, 0], [80, 0], [80, 40], [100, 40]]);
    expect(out.id).toBe(a.id);
    t.store.undo();
    expect((els(t.store)[0] as LinearElement).points[1]).toEqual([50, 0]);
  });

  it('the bend handle of a vertical-first arrow moves the middle segment up and down', () => {
    elbow([0, 0], [20, 100]);
    drag(t.gestures, [10, 50], [10, 70]);
    expect((els(t.store)[0] as LinearElement).points).toEqual([[0, 0], [0, 70], [20, 70], [20, 100]]);
  });

  it('resizing keeps every segment straight', () => {
    elbow([0, 0], [100, 40]);
    drag(t.gestures, [100, 40], [200, 100]); // south-east handle
    const a = els(t.store)[0] as LinearElement;
    expect(a.points[3]).toEqual([200, 100]);
    for (let i = 1; i < a.points.length; i++) {
      expect(a.points[i - 1]![0] === a.points[i]![0] || a.points[i - 1]![1] === a.points[i]![1]).toBe(true);
    }
  });
});
