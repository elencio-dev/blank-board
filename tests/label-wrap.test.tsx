import { describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { labelWidth } from '../src/core/geometry';
import { wrapLabel } from '../src/core/wrap';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';
import { sceneToSvg } from '../src/render/exportScene';

const ten = (t: string) => t.length * 10;

describe('wrapLabel', () => {
  it('breaks at spaces so no line is wider than the limit', () => {
    expect(wrapLabel('um dois tres quatro', 100, ten)).toEqual(['um dois', 'tres', 'quatro']);
  });
  it('keeps the lines the user typed, wrapping each one on its own', () => {
    expect(wrapLabel('aa bb\ncc dd ee', 50, ten)).toEqual(['aa bb', 'cc dd', 'ee']);
  });
  it('never splits a word, even a long one', () => {
    expect(wrapLabel('x supercalifragilistico y', 60, ten)).toEqual(['x', 'supercalifragilistico', 'y']);
  });
  it('keeps blank lines and handles empty text', () => {
    expect(wrapLabel('a\n\nb', 100, ten)).toEqual(['a', '', 'b']);
    expect(wrapLabel('', 100, ten)).toEqual(['']);
  });
});

describe('where a label may spread', () => {
  const shape = (type: 'rectangle' | 'ellipse' | 'diamond' | 'frame') => ({ ...createElement(type, 0, 0), width: 200, height: 100 }) as SceneElement;
  it('a rectangle gives nearly its full width, round and pointed shapes less, a frame and arrows none', () => {
    expect(labelWidth(shape('rectangle'))).toBe(184);
    expect(labelWidth(shape('ellipse'))!).toBeLessThan(labelWidth(shape('rectangle'))!);
    expect(labelWidth(shape('diamond'))!).toBeLessThan(labelWidth(shape('ellipse'))!);
    expect(labelWidth(shape('frame'))).toBeNull();
    expect(labelWidth({ ...createElement('arrow', 0, 0), points: [[0, 0], [10, 0]] } as SceneElement)).toBeNull();
  });
});

describe('long labels in a shape', () => {
  const deps = { measureText: (t: string, s: number) => ({ width: t.length * s * 0.5, height: s * 1.25 }), measureFormula: () => ({ width: 1, height: 1 }) };
  const box = (h: number) => ({ ...createElement('rectangle', 0, 0), id: 'r', width: 120, height: h, roughness: 0 }) as SceneElement;

  it('are drawn on several lines', () => {
    const el = { ...box(200), label: 'Detecção de anomalia com z-score e janela móvel' } as SceneElement;
    const rows = sceneToSvg([el]).svg.match(/<tspan/g)!.length;
    expect(rows).toBeGreaterThan(1);
  });

  it('make a too-short shape taller, as part of the same undo step, never shorter', () => {
    const store = createEditorStore(deps);
    store.setElements([box(40)]);
    store.setLabel('r', 'Detecção de anomalia com z-score e janela móvel');
    const grown = store.getState().elements[0]!.height;
    expect(grown).toBeGreaterThan(40);
    store.setLabel('r', 'Curto');
    expect(store.getState().elements[0]!.height).toBe(grown);
    store.undo();
    store.undo();
    expect(store.getState().elements[0]!.height).toBe(40);
  });

  it('leave a big enough shape as it is', () => {
    const store = createEditorStore(deps);
    store.setElements([box(200)]);
    store.setLabel('r', 'Curto');
    expect(store.getState().elements[0]!.height).toBe(200);
  });
});
