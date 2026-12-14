import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';
import { sceneToSvg } from '../src/render/exportScene';
import { FONT_FAMILY, SANS_FAMILY, fontFamilyOf } from '../src/render/text';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const measured: Array<[string, number, string | undefined]> = [];
const deps = {
  measureText: (t: string, s: number, f?: string) => {
    measured.push([t, s, f]);
    return { width: t.length * s * (f === 'sans' ? 0.5 : 0.6), height: s * 1.25 };
  },
  measureFormula: () => ({ width: 10, height: 10 }),
};
const text = (over: Record<string, unknown> = {}) => ({ ...createElement('text', 0, 0), id: 't', text: 'Olá', fontSize: 20, width: 30, height: 25, ...over }) as SceneElement;
const box = (over: Record<string, unknown> = {}) => ({ ...createElement('rectangle', 0, 0), id: 'r', width: 200, height: 100, label: 'ASC', roughness: 0, ...over }) as SceneElement;
afterEach(cleanup);

describe('font choice', () => {
  it('hand is the default and a sans stack exists', () => {
    expect(fontFamilyOf(text())).toBe(FONT_FAMILY);
    expect(fontFamilyOf(text({ font: 'sans' }))).toBe(SANS_FAMILY);
    expect(SANS_FAMILY).toMatch(/sans-serif/);
  });

  it('is drawn with the right family for text and for labels', () => {
    expect(sceneToSvg([text({ font: 'sans' })]).svg).toContain('Arial');
    expect(sceneToSvg([box({ font: 'sans' })]).svg).toContain('Arial');
    expect(sceneToSvg([text()]).svg).not.toContain('Arial');
  });

  it('changing it re-measures the text (the widths differ) and undoes in one step', () => {
    const store = createEditorStore(deps);
    store.setElements([text()]);
    store.select(['t']);
    store.setStyle({ font: 'sans' });
    const el = store.getState().elements[0] as SceneElement & { font?: string };
    expect(el.font).toBe('sans');
    expect(el.width).toBeCloseTo(30);
    expect(measured.at(-1)![2]).toBe('sans');
    store.setStyle({ font: 'hand' });
    expect(store.getState().elements[0]).not.toHaveProperty('font');
    store.undo();
    expect((store.getState().elements[0] as { font?: string }).font).toBe('sans');
  });

  it('new text takes the current font', () => {
    const store = createEditorStore(deps);
    store.setStyle({ font: 'sans' });
    store.startEdit({ kind: 'text', id: null, x: 0, y: 0, text: '' });
    store.commitText('abc');
    expect((store.getState().elements[0] as { font?: string }).font).toBe('sans');
  });

  it('survives save and reopen; junk is dropped', () => {
    expect((parseScene(serializeScene([text({ font: 'sans' })]))[0] as { font?: string }).font).toBe('sans');
    const bad = JSON.parse(serializeScene([text({ font: 'sans' })]));
    bad.elements[0].font = 'Comic';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('font');
  });
});

describe('label size', () => {
  it('the size choice changes a labelled shape, and shapes without a label do not get a size', () => {
    const store = createEditorStore(deps);
    store.setElements([box(), { ...box(), id: 'q', label: undefined } as SceneElement]);
    store.select(['r', 'q']);
    store.setStyle({ fontSize: 36 });
    expect((store.getState().elements[0] as { labelSize?: number }).labelSize).toBe(36);
    expect(store.getState().elements[1]).not.toHaveProperty('labelSize');
  });

  it('is kept in a saved file, within limits', () => {
    expect((parseScene(serializeScene([box({ labelSize: 28 })]))[0] as { labelSize?: number }).labelSize).toBe(28);
    expect((parseScene(serializeScene([box({ labelSize: 9999 })]))[0] as { labelSize?: number }).labelSize).toBe(200);
    expect(parseScene(serializeScene([box({ labelSize: 'big' })]))[0]).not.toHaveProperty('labelSize');
  });
});

describe('font panel', () => {
  it('offers Manuscrita / Normal for text and labelled shapes, and applies it', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([box()]);
    act(() => store.select(['r']));
    const group = screen.getByRole('group', { name: 'Fonte' });
    expect(within(group).getByRole('button', { name: 'Manuscrita' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Normal' }));
    expect((store.getState().elements[0] as { font?: string }).font).toBe('sans');
  });

  it('is not offered for a shape with no label', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([box({ label: undefined })]);
    act(() => store.select(['r']));
    expect(screen.queryByRole('group', { name: 'Fonte' })).not.toBeInTheDocument();
  });
});
