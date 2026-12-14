import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';
import { elementPaths } from '../src/render/shapes';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const arrow = (over: Record<string, unknown> = {}) => ({ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [200, 0]], width: 200, height: 0, roughness: 0, ...over }) as LinearElement;
afterEach(cleanup);

describe('arrowheads in the drawing', () => {
  it('one head at the end by default; two for both ends; none for none', () => {
    expect(elementPaths(arrow())).toHaveLength(3);
    expect(elementPaths(arrow({ heads: 'both' }))).toHaveLength(5);
    expect(elementPaths(arrow({ heads: 'none' }))).toHaveLength(1);
    expect(elementPaths(arrow({ heads: 'start' }))).toHaveLength(3);
  });

  it('the start head sits at the first point', () => {
    const paths = elementPaths(arrow({ heads: 'start' }));
    const head = paths[1]!.d;
    const xs = [...head.matchAll(/[ML] ?(-?[\d.]+)/g)].map((m) => parseFloat(m[1]!));
    expect(Math.min(...xs)).toBeLessThan(25); // near x=0, not near x=200
    expect(Math.max(...xs)).toBeLessThan(25);
  });

  it('works on curves too', () => {
    expect(elementPaths(arrow({ heads: 'both', curve: 0.3 }))).toHaveLength(5);
  });
});

describe('arrowheads in the editor', () => {
  it('setArrowHeads changes the selected arrows in one undo; absent stays the default', () => {
    const store = createEditorStore(deps);
    store.setElements([arrow()]);
    store.select(['ar']);
    store.setArrowHeads('both');
    expect((store.getState().elements[0] as LinearElement & { heads?: string }).heads).toBe('both');
    store.setArrowHeads('end');
    expect(store.getState().elements[0]).not.toHaveProperty('heads');
    store.undo();
    expect((store.getState().elements[0] as LinearElement & { heads?: string }).heads).toBe('both');
  });

  it('survives save and reopen; junk is dropped; only arrows keep it', () => {
    expect((parseScene(serializeScene([arrow({ heads: 'none' })]))[0] as { heads?: string }).heads).toBe('none');
    const bad = JSON.parse(serializeScene([arrow({ heads: 'both' })]));
    bad.elements[0].heads = 'sideways';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('heads');
    const line = { ...arrow({ heads: 'both' }), type: 'line' } as SceneElement;
    expect(parseScene(serializeScene([line]))[0]).not.toHaveProperty('heads');
  });

  it('the panel offers the four choices for an arrow', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([arrow()]);
    act(() => store.select(['ar']));
    const group = screen.getByRole('group', { name: 'Pontas' });
    expect(within(group).getByRole('button', { name: 'Fim' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Ambas' }));
    expect((store.getState().elements[0] as { heads?: string }).heads).toBe('both');
  });
});
