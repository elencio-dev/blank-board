import { act, cleanup, render, screen } from '@testing-library/react';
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

const deps = { measureText: (t: string, s: number) => ({ width: t.length * s * 0.6, height: s * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) };
afterEach(cleanup);

const widthOf = (el: HTMLElement) => parseFloat(el.style.width);

describe('the text editor box fits the text, so a select-all shows all of it', () => {
  it('is as wide as the longest line when editing existing text', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    const text = { ...createElement('text', 100, 100), id: 't', text: 'Texto bem comprido aqui\ncurto', fontSize: 28, width: 200, height: 70 } as SceneElement;
    act(() => {
      store.setElements([text]);
      store.startEdit({ kind: 'text', id: 't', x: 100, y: 100, text: 'Texto bem comprido aqui\ncurto' });
    });
    const box = screen.getByLabelText('Texto do quadro');
    expect(widthOf(box)).toBeGreaterThanOrEqual('Texto bem comprido aqui'.length * 28 * 0.6);
  });

  it('grows while typing', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    act(() => store.startEdit({ kind: 'text', id: null, x: 100, y: 100, text: '' }));
    const box = screen.getByLabelText('Texto do quadro');
    const before = widthOf(box);
    await userEvent.type(box, 'uma frase longa digitada');
    expect(widthOf(box)).toBeGreaterThan(before);
  });

  it('a label box also fits its text', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    const rect = { ...createElement('rectangle', 0, 0), id: 'r', width: 200, height: 100, label: 'Gateway de borda' } as SceneElement;
    act(() => {
      store.setElements([rect]);
      store.editLabel('r');
    });
    expect(widthOf(screen.getByLabelText('Texto da forma'))).toBeGreaterThanOrEqual('Gateway de borda'.length * 20 * 0.6);
  });
});
