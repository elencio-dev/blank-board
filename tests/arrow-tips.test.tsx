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
const arrow = (over: Record<string, unknown> = {}) => ({ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [200, 0]], width: 200, height: 0, roughness: 0, strokeColor: '#e03131', ...over }) as LinearElement;
afterEach(cleanup);

describe('filled arrow tips', () => {
  it('open is the default: the head is two plain lines', () => {
    const paths = elementPaths(arrow());
    expect(paths.every((p) => p.fill === 'none')).toBe(true);
  });

  it('a filled tip is a solid triangle in the stroke colour, and the line stops short of it', () => {
    const open = elementPaths(arrow());
    const filled = elementPaths(arrow({ tip: 'filled' }));
    const tip = filled.filter((p) => p.fill !== 'none');
    expect(tip).toHaveLength(1);
    expect(tip[0]!.fill).toBe('#e03131');
    expect(filled.length).toBeLessThan(open.length);
  });

  it('works for both ends, and is not dashed', () => {
    const paths = elementPaths(arrow({ tip: 'filled', heads: 'both', strokeStyle: 'dashed' }));
    expect(paths.filter((p) => p.fill !== 'none')).toHaveLength(2);
    expect(paths.filter((p) => p.fill !== 'none').every((p) => !p.dash)).toBe(true);
  });

  it('is set from the editor in one undo step and kept when saved', () => {
    const store = createEditorStore(deps);
    store.setElements([arrow()]);
    store.select(['ar']);
    store.setArrowTip('filled');
    expect((store.getState().elements[0] as { tip?: string }).tip).toBe('filled');
    expect((parseScene(serializeScene(store.getState().elements))[0] as { tip?: string }).tip).toBe('filled');
    store.setArrowTip('open');
    expect(store.getState().elements[0]).not.toHaveProperty('tip');
    store.undo();
    expect((store.getState().elements[0] as { tip?: string }).tip).toBe('filled');
  });

  it('junk is dropped, and lines (not arrows) never keep it', () => {
    const bad = JSON.parse(serializeScene([arrow({ tip: 'filled' })]));
    bad.elements[0].tip = 'spiky';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('tip');
    const line = { ...arrow({ tip: 'filled' }), type: 'line' } as SceneElement;
    expect(parseScene(serializeScene([line]))[0]).not.toHaveProperty('tip');
  });

  it('the panel offers Aberta / Cheia', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([arrow()]);
    act(() => store.select(['ar']));
    const group = screen.getByRole('group', { name: 'Formato da ponta' });
    expect(within(group).getByRole('button', { name: 'Aberta' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Cheia' }));
    expect((store.getState().elements[0] as { tip?: string }).tip).toBe('filled');
  });
});
