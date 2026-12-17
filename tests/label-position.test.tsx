import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { anchorOf } from '../src/core/geometry';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const arrow = (over: Record<string, unknown> = {}) => ({ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [200, 0]], width: 200, height: 0, roughness: 0, label: 'ESP-NOW', ...over }) as LinearElement;
afterEach(cleanup);

describe('where the text sits on an arrow', () => {
  it('halfway by default, or at the share of the length that was chosen', () => {
    expect(anchorOf(arrow())).toEqual([100, 0]);
    expect(anchorOf(arrow({ labelAt: 0.25 }))).toEqual([50, 0]);
    expect(anchorOf(arrow({ labelAt: 0.9 }))).toEqual([180, 0]);
  });

  it('follows a bent line by its length', () => {
    const el = arrow({ points: [[0, 0], [100, 0], [100, 100]], width: 100, height: 100, labelAt: 0.75 });
    expect(anchorOf(el)).toEqual([100, 50]);
  });

  it('setLabelAt moves it, limited to 10–90%, one undo', () => {
    const store = createEditorStore(deps);
    store.setElements([arrow()]);
    store.select(['ar']);
    store.setLabelAt(0.2);
    expect((store.getState().elements[0] as LinearElement).labelAt).toBe(0.2);
    store.setLabelAt(5);
    expect((store.getState().elements[0] as LinearElement).labelAt).toBe(0.9);
    store.setLabelAt(0.5);
    expect(store.getState().elements[0]).not.toHaveProperty('labelAt');
    store.undo();
    expect((store.getState().elements[0] as LinearElement).labelAt).toBe(0.9);
  });

  it('survives saving; nonsense is dropped or clamped', () => {
    expect((parseScene(serializeScene([arrow({ labelAt: 0.3 })]))[0] as LinearElement).labelAt).toBe(0.3);
    expect((parseScene(serializeScene([arrow({ labelAt: 7 })]))[0] as LinearElement).labelAt).toBe(0.9);
    const bad = JSON.parse(serializeScene([arrow({ labelAt: 0.3 })]));
    bad.elements[0].labelAt = 'x';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('labelAt');
    const box = { ...createElement('rectangle', 0, 0), label: 'a', labelAt: 0.3 } as unknown as SceneElement;
    expect(parseScene(serializeScene([box]))[0]).not.toHaveProperty('labelAt');
  });

  it('the panel has a slider for it, only for an arrow that has text', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([arrow({ label: undefined })]);
    act(() => store.select(['ar']));
    expect(screen.queryByLabelText('Posição do texto')).not.toBeInTheDocument();
    act(() => store.setLabel('ar', 'texto'));
    const slider = screen.getByLabelText('Posição do texto');
    fireEvent.change(slider, { target: { value: '25' } });
    expect((store.getState().elements[0] as LinearElement).labelAt).toBe(0.25);
  });
});
