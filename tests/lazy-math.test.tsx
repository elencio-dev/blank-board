import { cleanup, render } from '@testing-library/react';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { needsMath } from '../src/core/needsMath';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';

const loadMathJax = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../src/render/formula', () => ({
  loadMathJax,
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));

import { App } from '../src/ui/App';

const formula = { ...createElement('formula', 0, 0), id: 'f', type: 'formula', latex: 'x^2', fontSize: 28, width: 30, height: 30 } as SceneElement;
const rect = { ...createElement('rectangle', 0, 0), id: 'r', width: 10, height: 10 } as SceneElement;

function mount(elements: SceneElement[] = []) {
  const store = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) });
  store.setElements(elements);
  render(<App store={store} />);
  return store;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  loadMathJax.mockClear();
});

describe('needsMath', () => {
  const state = (over: Partial<Parameters<typeof needsMath>[0]> = {}) => ({ elements: [], editing: null, tool: 'select' as const, ...over });

  it('is false for a board with no formulas', () => {
    expect(needsMath(state())).toBe(false);
    expect(needsMath(state({ elements: [rect] }))).toBe(false);
  });

  it('is true when a formula is on the board, being edited, or about to be placed', () => {
    expect(needsMath(state({ elements: [rect, formula] }))).toBe(true);
    expect(needsMath(state({ editing: { kind: 'formula', id: null, x: 0, y: 0, latex: '' } }))).toBe(true);
    expect(needsMath(state({ tool: 'formula' }))).toBe(true);
  });

  it('is false while only text is being edited', () => {
    expect(needsMath(state({ editing: { kind: 'text', id: null, x: 0, y: 0, text: '' } }))).toBe(false);
  });
});

describe('MathJax (2 MB) is fetched only when the board needs it', () => {
  it('is not fetched for an empty board or one with only shapes', () => {
    mount();
    expect(loadMathJax).not.toHaveBeenCalled();
    cleanup();
    mount([rect]);
    expect(loadMathJax).not.toHaveBeenCalled();
  });

  it('is fetched at once when a saved board has formulas (the reload case)', () => {
    mount([rect, formula]);
    expect(loadMathJax).toHaveBeenCalled();
  });

  it('is fetched when the Fórmula tool is picked, before the dialog opens', () => {
    const store = mount();
    act(() => store.setTool('formula'));
    expect(loadMathJax).toHaveBeenCalled();
  });

  it('is fetched when a file with formulas is opened, or another workspace with formulas is shown', () => {
    const store = mount();
    expect(loadMathJax).not.toHaveBeenCalled();
    act(() => store.load([formula]));
    expect(loadMathJax).toHaveBeenCalled();
  });
});
