import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';
import { sceneToSvg } from '../src/render/exportScene';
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
const box = (over: Record<string, unknown> = {}) => ({ ...createElement('rectangle', 10, 10), id: 'r', width: 200, height: 100, roughness: 0, ...over }) as SceneElement;
const arrow = (over: Record<string, unknown> = {}) => ({ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [200, 0]], width: 200, height: 0, roughness: 0, ...over }) as LinearElement;
afterEach(cleanup);

describe('stroke style in the drawing', () => {
  it('solid is the default: no dash on any stroke', () => {
    expect(elementPaths(box()).every((p) => !p.dash)).toBe(true);
  });

  it('dashed and dotted put a dash pattern on the outline, and they differ', () => {
    const dashed = elementPaths(box({ strokeStyle: 'dashed' })).find((p) => p.fill === 'none')!;
    const dotted = elementPaths(box({ strokeStyle: 'dotted' })).find((p) => p.fill === 'none')!;
    expect(dashed.dash).toMatch(/^\d/);
    expect(dotted.dash).toMatch(/^\d/);
    expect(dashed.dash).not.toBe(dotted.dash);
  });

  it('the dash scales with the stroke width', () => {
    const thin = elementPaths(box({ strokeStyle: 'dashed', strokeWidth: 1 })).find((p) => p.fill === 'none')!;
    const thick = elementPaths(box({ strokeStyle: 'dashed', strokeWidth: 4 })).find((p) => p.fill === 'none')!;
    expect(parseFloat(thick.dash!)).toBeGreaterThan(parseFloat(thin.dash!));
  });

  it('the fill is never dashed', () => {
    const paths = elementPaths(box({ strokeStyle: 'dashed', backgroundColor: '#a5d8ff' }));
    expect(paths.filter((p) => p.fill !== 'none').every((p) => !p.dash)).toBe(true);
  });

  it('an arrow is dashed but its head is solid', () => {
    const paths = elementPaths(arrow({ strokeStyle: 'dashed' }));
    expect(paths[0]!.dash).toBeTruthy();
    expect(paths.slice(1).every((p) => !p.dash)).toBe(true);
  });

  it('shows in an SVG export', () => {
    expect(sceneToSvg([box({ strokeStyle: 'dotted' })]).svg).toMatch(/stroke-dasharray/);
    expect(sceneToSvg([box()]).svg).not.toMatch(/stroke-dasharray/);
  });
});

describe('stroke style in the data', () => {
  it('new shapes take the current style, and solid leaves no trace', () => {
    const store = createEditorStore(deps);
    expect(createElement('rectangle', 0, 0, store.getState().style)).not.toHaveProperty('strokeStyle');
    store.setStyle({ strokeStyle: 'dashed' });
    expect(createElement('rectangle', 0, 0, store.getState().style)).toMatchObject({ strokeStyle: 'dashed' });
    store.setStyle({ strokeStyle: 'solid' });
    expect(createElement('rectangle', 0, 0, store.getState().style)).not.toHaveProperty('strokeStyle');
  });

  it('changing it for the selection is one undo step', () => {
    const store = createEditorStore(deps);
    store.setElements([box()]);
    store.select(['r']);
    store.setStyle({ strokeStyle: 'dashed' });
    expect((store.getState().elements[0] as { strokeStyle?: string }).strokeStyle).toBe('dashed');
    store.undo();
    expect(store.getState().elements[0]).not.toHaveProperty('strokeStyle');
  });

  it('survives save and reopen; junk is dropped', () => {
    expect((parseScene(serializeScene([box({ strokeStyle: 'dotted' })]))[0] as { strokeStyle?: string }).strokeStyle).toBe('dotted');
    const bad = JSON.parse(serializeScene([box({ strokeStyle: 'dotted' })]));
    bad.elements[0].strokeStyle = 'wavy';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('strokeStyle');
    bad.elements[0].strokeStyle = 'solid';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('strokeStyle');
  });
});

describe('stroke style in the panel', () => {
  it('offers Sólido / Tracejado / Pontilhado and applies it', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([box()]);
    act(() => store.select(['r']));
    const group = screen.getByRole('group', { name: 'Tipo de traço' });
    expect(within(group).getByRole('button', { name: 'Sólido' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Tracejado' }));
    expect((store.getState().elements[0] as { strokeStyle?: string }).strokeStyle).toBe('dashed');
    expect(within(group).getByRole('button', { name: 'Tracejado' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('is not offered for the pencil, whose line is hand-made', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    act(() => store.setTool('freedraw'));
    expect(screen.queryByRole('group', { name: 'Tipo de traço' })).not.toBeInTheDocument();
  });
});
