import { act, cleanup, fireEvent, render } from '@testing-library/react';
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
const paste = (text: string) => fireEvent.paste(document.body, { clipboardData: { files: [], types: ['text/plain'], getData: (t: string) => (t === 'text/plain' ? text : '') } });

describe('pasting text copied somewhere else', () => {
  it('store.insertText puts a selected text element at the given point, trimmed, in one undo', () => {
    const store = createEditorStore(deps);
    store.insertText('  olá mundo \n segunda linha ', [200, 100]);
    expect(store.getState().elements[0]).toMatchObject({ type: 'text', text: 'olá mundo \n segunda linha' });
    expect(store.getState().selectedIds).toHaveLength(1);
    store.undo();
    expect(store.getState().elements).toHaveLength(0);
  });

  it('empty or blank text adds nothing, and huge text is cut', () => {
    const store = createEditorStore(deps);
    store.insertText('   \n ', [0, 0]);
    expect(store.getState().elements).toHaveLength(0);
    store.insertText('x'.repeat(20000), [0, 0]);
    expect((store.getState().elements[0] as { text: string }).text.length).toBe(5000);
  });

  it('Ctrl+V with text on the clipboard creates a text on the board, with nothing selected first', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    paste('texto copiado de fora');
    expect(store.getState().elements).toHaveLength(1);
    expect(store.getState().elements[0]).toMatchObject({ type: 'text', text: 'texto copiado de fora' });
  });

  it('the marker we leave on the clipboard after copying elements still pastes the elements', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    const box = { ...createElement('rectangle', 0, 0), id: 'a', width: 50, height: 50 } as SceneElement;
    act(() => {
      store.setElements([box]);
      store.select(['a']);
      store.copy();
    });
    paste('​');
    expect(store.getState().elements).toHaveLength(2);
    expect(store.getState().elements[1]!.type).toBe('rectangle');
  });

  it('with no text and no copied elements, paste does nothing', () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    paste('');
    expect(store.getState().elements).toHaveLength(0);
  });
});
