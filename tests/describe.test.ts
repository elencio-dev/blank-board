import { beforeEach, describe, expect, it } from 'vitest';
import { describeElement } from '../src/core/describe';
import { createElement } from '../src/core/elements';
import { createEditorStore, type EditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const rect = (id: string) => ({ ...createElement('rectangle', 0, 0), id, width: 10, height: 10 }) as SceneElement;
const text = (id: string, t: string) => ({ ...createElement('text', 0, 0), id, type: 'text', text: t, fontSize: 20, width: 30, height: 25 }) as SceneElement;
const formula = (id: string, latex: string) => ({ ...createElement('formula', 0, 0), id, type: 'formula', latex, fontSize: 20, width: 30, height: 25 }) as SceneElement;

describe('describeElement', () => {
  it('names the kind of element and its place in the order', () => {
    const list = [rect('a'), { ...rect('b'), type: 'ellipse' } as SceneElement, { ...rect('c'), type: 'diamond' } as SceneElement];
    expect(describeElement(list[0]!, list)).toBe('Retângulo, 1 de 3');
    expect(describeElement(list[1]!, list)).toBe('Elipse, 2 de 3');
    expect(describeElement(list[2]!, list)).toBe('Losango, 3 de 3');
  });

  it('reads out text and formulas, shortening long text', () => {
    const list = [text('t', 'Cifra de blocos'), formula('f', 'a \\oplus b'), text('long', 'x'.repeat(100)), text('lines', 'um\ndois')];
    expect(describeElement(list[0]!, list)).toBe('Texto “Cifra de blocos”, 1 de 4');
    expect(describeElement(list[1]!, list)).toBe('Fórmula a \\oplus b, 2 de 4');
    expect(describeElement(list[2]!, list)).toMatch(/^Texto “x{40}…”, 3 de 4$/);
    expect(describeElement(list[3]!, list)).toBe('Texto “um dois”, 4 de 4');
  });

  it('says what an arrow connects', () => {
    const arrow = (over: Partial<LinearElement>) => ({ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [5, 5]], ...over }) as SceneElement;
    const base = [rect('a'), text('t', 'IV')];
    const both = arrow({ startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 't', side: 'left' } });
    expect(describeElement(both, [...base, both])).toBe('Seta de Retângulo para Texto “IV”, 3 de 3');
    const half = arrow({ startBinding: { elementId: 'a', side: 'right' } });
    expect(describeElement(half, [...base, half])).toBe('Seta de Retângulo para ponta solta, 3 de 3');
    const free = arrow({});
    expect(describeElement(free, [...base, free])).toBe('Seta, 3 de 3');
    const elbow = arrow({ elbow: true });
    expect(describeElement(elbow, [...base, elbow])).toBe('Seta em ângulo, 3 de 3');
  });
});

describe('moving through the elements with the keyboard', () => {
  let store: EditorStore;
  beforeEach(() => {
    store = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) });
    store.setElements([rect('a'), rect('b'), rect('c')]);
  });
  const sel = () => store.getState().selectedIds;

  it('with nothing selected, forwards starts at the first and backwards leaves the board', () => {
    expect(store.selectRelative(-1)).toBe(false);
    expect(sel()).toEqual([]);
    expect(store.selectRelative(1)).toBe(true);
    expect(sel()).toEqual(['a']);
  });

  it('goes one by one and tells the caller when it runs past either end', () => {
    store.select(['a']);
    expect(store.selectRelative(1)).toBe(true);
    expect(sel()).toEqual(['b']);
    expect(store.selectRelative(1)).toBe(true);
    expect(sel()).toEqual(['c']);
    expect(store.selectRelative(1)).toBe(false);
    expect(sel()).toEqual(['c']); // stays, so Tab can leave
    expect(store.selectRelative(-1)).toBe(true);
    expect(sel()).toEqual(['b']);
    store.select(['a']);
    expect(store.selectRelative(-1)).toBe(false);
  });

  it('an empty board has nothing to select', () => {
    store.setElements([]);
    expect(store.selectRelative(1)).toBe(false);
  });

  it('with several selected it continues from the last one forwards and the first one backwards', () => {
    store.select(['a', 'b']);
    store.selectRelative(1);
    expect(sel()).toEqual(['c']);
    store.select(['b', 'c']);
    store.selectRelative(-1);
    expect(sel()).toEqual(['a']);
  });

  it('switches to the selection tool', () => {
    store.setTool('rectangle');
    store.selectRelative(1);
    expect(store.getState().tool).toBe('select');
  });

  it('editSelected opens a single text or formula for editing and ignores the rest', () => {
    store.setElements([rect('a'), text('t', 'oi'), formula('f', 'x^2')]);
    store.select(['a']);
    expect(store.editSelected()).toBe(false);
    store.select(['t']);
    expect(store.editSelected()).toBe(true);
    expect(store.getState().editing).toMatchObject({ kind: 'text', id: 't', text: 'oi' });
    store.cancelEdit();
    store.select(['f']);
    expect(store.editSelected()).toBe(true);
    expect(store.getState().editing).toMatchObject({ kind: 'formula', id: 'f', latex: 'x^2' });
    store.cancelEdit();
    store.select(['t', 'f']);
    expect(store.editSelected()).toBe(false);
  });
});
