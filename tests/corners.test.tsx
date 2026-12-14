import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const rect = (id: string) => ({ ...createElement('rectangle', 10, 10), id, width: 200, height: 100 }) as SceneElement;
const ellipse = () => ({ ...createElement('ellipse', 10, 10), id: 'e', width: 200, height: 100 }) as SceneElement;
afterEach(cleanup);

describe('rounded corners from the editor', () => {
  it('rounds the selected rectangles and squares them again, as one undo each', () => {
    const store = createEditorStore(deps);
    store.setElements([rect('a'), rect('b')]);
    store.select(['a', 'b']);
    store.setCornerRadius(true);
    expect(store.getState().elements.every((e) => ((e as { radius?: number }).radius ?? 0) > 0)).toBe(true);
    store.setCornerRadius(false);
    expect(store.getState().elements.some((e) => 'radius' in e)).toBe(false);
    store.undo();
    expect(store.getState().elements.every((e) => ((e as { radius?: number }).radius ?? 0) > 0)).toBe(true);
  });

  it('leaves other shapes alone and does nothing when nothing changes', () => {
    const store = createEditorStore(deps);
    store.setElements([ellipse()]);
    store.select(['e']);
    const before = store.getState().elements;
    store.setCornerRadius(true);
    expect(store.getState().elements).toBe(before);
  });

  it('the panel offers Retos / Arredondados only when a rectangle is selected', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([rect('a'), ellipse()]);
    act(() => store.select(['e']));
    expect(screen.queryByRole('group', { name: 'Cantos' })).not.toBeInTheDocument();
    act(() => store.select(['a']));
    const group = screen.getByRole('group', { name: 'Cantos' });
    expect(within(group).getByRole('button', { name: 'Retos' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Arredondados' }));
    expect((store.getState().elements[0] as { radius?: number }).radius).toBeGreaterThan(0);
    expect(within(group).getByRole('button', { name: 'Arredondados' })).toHaveAttribute('aria-pressed', 'true');
  });
});
