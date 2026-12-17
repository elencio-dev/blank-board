import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';
import { sceneToSvg } from '../src/render/exportScene';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const box = (over: Record<string, unknown> = {}) => ({ ...createElement('rectangle', 0, 0), id: 'r', width: 300, height: 100, roughness: 0, strokeColor: '#34ddb0', backgroundColor: '#34ddb0', label: 'System Design', ...over }) as SceneElement;
afterEach(cleanup);

describe('text colour of a shape or arrow', () => {
  it('is drawn in its own colour when set, otherwise in the stroke colour', () => {
    expect(sceneToSvg([box({ labelColor: '#111111' })]).svg).toMatch(/<text[^>]*fill="#111111"/);
    expect(sceneToSvg([box()]).svg).toMatch(/<text[^>]*fill="#34ddb0"/);
  });

  it('setStyle({ labelColor }) applies to labelled shapes and arrows only, as one undo; the default clears it', () => {
    const store = createEditorStore(deps);
    store.setElements([box(), box({ id: 'q', label: undefined })]);
    store.select(['r', 'q']);
    store.setStyle({ labelColor: '#ffffff' });
    expect((store.getState().elements[0] as { labelColor?: string }).labelColor).toBe('#ffffff');
    expect(store.getState().elements[1]).not.toHaveProperty('labelColor');
    store.setStyle({ labelColor: null });
    expect(store.getState().elements[0]).not.toHaveProperty('labelColor');
    store.undo();
    expect((store.getState().elements[0] as { labelColor?: string }).labelColor).toBe('#ffffff');
  });

  it('survives saving; unsafe values are dropped', () => {
    expect((parseScene(serializeScene([box({ labelColor: '#fff' })]))[0] as { labelColor?: string }).labelColor).toBe('#fff');
    const bad = JSON.parse(serializeScene([box({ labelColor: '#fff' })]));
    bad.elements[0].labelColor = 'url(javascript:alert(1))';
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('labelColor');
  });

  it('the panel offers it for a labelled shape', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([box()]);
    act(() => store.select(['r']));
    const group = screen.getByRole('group', { name: 'Cor do texto' });
    fireEvent.click(within(group).getByRole('button', { name: 'Cor do texto: #ffffff' }));
    expect((store.getState().elements[0] as { labelColor?: string }).labelColor).toBe('#ffffff');
  });

  it('is not offered for a shape without text', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([box({ label: undefined })]);
    act(() => store.select(['r']));
    expect(screen.queryByRole('group', { name: 'Cor do texto' })).not.toBeInTheDocument();
  });
});

describe('any colour', () => {
  it('each colour row has a picker for another colour', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    store.setElements([box()]);
    act(() => store.select(['r']));
    fireEvent.change(screen.getByLabelText('Outra cor de Fundo'), { target: { value: '#b5fbe6' } });
    expect(store.getState().elements[0]!.backgroundColor).toBe('#b5fbe6');
    fireEvent.change(screen.getByLabelText('Outra cor de Traço'), { target: { value: '#0b3d2c' } });
    expect(store.getState().elements[0]!.strokeColor).toBe('#0b3d2c');
  });
});
