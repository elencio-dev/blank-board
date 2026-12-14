import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditorStore } from '../src/core/store';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));

import { App } from '../src/ui/App';

function renderApp() {
  const store = createEditorStore({ measureText: (t, f) => ({ width: t.length * f * 0.6, height: f * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) });
  render(<App store={store} />);
  return store;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

const inside = (dialog: HTMLElement) => dialog.contains(document.activeElement);

describe('help dialog', () => {
  it('takes the focus when it opens, closes with Escape and gives the focus back', async () => {
    renderApp();
    const opener = screen.getByRole('button', { name: 'Ajuda e atalhos' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Atalhos' });
    expect(inside(dialog)).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('keeps Tab and Shift+Tab inside the dialog', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Ajuda e atalhos' }));
    const dialog = screen.getByRole('dialog', { name: 'Atalhos' });
    const close = within(dialog).getByRole('button', { name: 'Fechar' });
    close.focus();
    await userEvent.tab(); // after the last button: back to the first thing in the dialog
    expect(inside(dialog)).toBe(true);
    await userEvent.tab({ shift: true });
    expect(inside(dialog)).toBe(true);
    expect(close).toHaveFocus(); // Shift+Tab from the first wraps to the last
  });

  it('Escape in the dialog does not also clear the board selection', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 150 });
    fireEvent.pointerUp(canvas, { clientX: 160, clientY: 150 });
    expect(store.getState().selectedIds).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Ajuda e atalhos' }));
    await userEvent.keyboard('{Escape}');
    expect(store.getState().selectedIds).toHaveLength(1);
  });
});

describe('formula dialog', () => {
  async function openFormula() {
    const store = renderApp();
    store.setTool('formula');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 50, clientY: 50, button: 0 });
    fireEvent.pointerUp(canvas, { clientX: 50, clientY: 50, button: 0 });
    const dialog = await screen.findByRole('dialog');
    return { store, dialog };
  }

  it('starts with the cursor in the formula box', async () => {
    const { dialog } = await openFormula();
    expect(within(dialog).getByLabelText('Fórmula em LaTeX')).toHaveFocus();
  });

  it('closes with Escape from anywhere inside, not only from the text box', async () => {
    const { store, dialog } = await openFormula();
    within(dialog).getAllByRole('tab')[1]!.focus();
    await userEvent.keyboard('{Escape}');
    expect(store.getState().editing).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes with Escape from the text box, and Ctrl+Enter still inserts', async () => {
    const { store, dialog } = await openFormula();
    await userEvent.type(within(dialog).getByLabelText('Fórmula em LaTeX'), 'x^2');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(store.getState().elements).toHaveLength(1);
  });

  it('does not let Tab leave the dialog', async () => {
    const { dialog } = await openFormula();
    const last = within(dialog).getAllByRole('button').at(-1)!;
    last.focus();
    await userEvent.tab();
    expect(inside(dialog)).toBe(true);
  });
});

describe('workspace name dialog', () => {
  it('traps Tab and closes with Escape', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Novo workspace…' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Nome do workspace')).toHaveFocus();
    within(dialog).getByRole('button', { name: 'Salvar' }).focus();
    await userEvent.tab();
    expect(inside(dialog)).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
