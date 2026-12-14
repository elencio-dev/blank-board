import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const rect = (id: string, x: number) => ({ ...createElement('rectangle', x, 0), id, width: 40, height: 40 }) as SceneElement;
const text = (id: string, t: string) => ({ ...createElement('text', 200, 200), id, type: 'text', text: t, fontSize: 20, width: 60, height: 25 }) as SceneElement;

function renderApp(elements: SceneElement[] = []) {
  const store = createEditorStore({ measureText: (t, f) => ({ width: t.length * f * 0.6, height: f * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) });
  store.setElements(elements);
  render(<App store={store} />);
  return store;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the board for the keyboard and screen readers', () => {
  it('is a named, focusable area with instructions', () => {
    renderApp();
    const board = screen.getByRole('application', { name: 'Quadro de desenho' });
    expect(board).toHaveAttribute('tabindex', '0');
    const help = document.getElementById(board.getAttribute('aria-describedby')!)!;
    expect(help.textContent).toMatch(/Tab/);
    expect(help.textContent).toMatch(/Esc/);
  });

  it('Tab walks through the elements, announcing each one', async () => {
    const store = renderApp([rect('a', 0), text('t', 'IV'), rect('c', 100)]);
    const board = screen.getByRole('application');
    board.focus();
    const live = screen.getByTestId('selection-announcer');
    await userEvent.tab();
    expect(store.getState().selectedIds).toEqual(['a']);
    expect(live).toHaveTextContent('Retângulo, 1 de 3');
    await userEvent.tab();
    expect(store.getState().selectedIds).toEqual(['t']);
    expect(live).toHaveTextContent('Texto “IV”, 2 de 3');
    await userEvent.tab({ shift: true });
    expect(store.getState().selectedIds).toEqual(['a']);
    expect(board).toHaveFocus();
  });

  it('is not a keyboard trap: past the last element Tab moves on, and Shift+Tab leaves from the start', async () => {
    const store = renderApp([rect('a', 0), rect('b', 100)]);
    const board = screen.getByRole('application');
    board.focus();
    await userEvent.tab({ shift: true }); // nothing selected: leaves backwards
    expect(board).not.toHaveFocus();
    board.focus();
    await userEvent.tab();
    await userEvent.tab();
    expect(store.getState().selectedIds).toEqual(['b']);
    expect(board).toHaveFocus();
    await userEvent.tab(); // past the last one
    expect(board).not.toHaveFocus();
  });

  it('Escape clears the selection, and Escape again leaves the board', async () => {
    const store = renderApp([rect('a', 0)]);
    const board = screen.getByRole('application');
    board.focus();
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    expect(store.getState().selectedIds).toEqual([]);
    expect(board).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(board).not.toHaveFocus();
  });

  it('Enter edits a selected text, and arrows still move the selection', async () => {
    const store = renderApp([rect('a', 0), text('t', 'IV')]);
    const board = screen.getByRole('application');
    board.focus();
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    expect(store.getState().elements[0]!.x).toBe(1);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(store.getState().editing).toMatchObject({ kind: 'text', id: 't' });
  });

  it('says how many elements are selected when there are several', async () => {
    renderApp([rect('a', 0), rect('b', 100)]);
    const board = screen.getByRole('application');
    board.focus();
    await userEvent.keyboard('{Control>}a{/Control}');
    expect(screen.getByTestId('selection-announcer')).toHaveTextContent('2 elementos selecionados');
  });
});

describe('menus answer to the arrow keys', () => {
  const MENUS = [
    { name: 'main menu', open: () => userEvent.click(screen.getByRole('button', { name: 'Menu' })), trigger: () => screen.getByRole('button', { name: 'Menu' }) },
    { name: 'workspace menu', open: () => userEvent.click(screen.getByRole('button', { name: /^Workspace:/ })), trigger: () => screen.getByRole('button', { name: /^Workspace:/ }) },
    { name: 'more tools menu', open: () => userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' })), trigger: () => screen.getByRole('button', { name: 'Mais ferramentas' }) },
  ];

  for (const m of MENUS) {
    describe(m.name, () => {
      it('puts the focus on the first item when it opens', async () => {
        renderApp();
        await m.open();
        const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
        expect(items[0]).toHaveFocus();
      });

      it('moves with ArrowDown and ArrowUp, wrapping around, and with Home and End', async () => {
        renderApp();
        await m.open();
        const items = within(screen.getByRole('menu')).getAllByRole('menuitem').filter((i) => !(i as HTMLButtonElement).disabled);
        await userEvent.keyboard('{ArrowDown}');
        expect(items[Math.min(1, items.length - 1)]).toHaveFocus();
        await userEvent.keyboard('{End}');
        expect(items.at(-1)).toHaveFocus();
        await userEvent.keyboard('{ArrowDown}');
        expect(items[0]).toHaveFocus();
        await userEvent.keyboard('{ArrowUp}');
        expect(items.at(-1)).toHaveFocus();
        await userEvent.keyboard('{Home}');
        expect(items[0]).toHaveFocus();
      });

      it('Escape closes it and returns the focus to the button', async () => {
        renderApp();
        await m.open();
        await userEvent.keyboard('{Escape}');
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(m.trigger()).toHaveFocus();
      });

      it('Tab closes it instead of walking through every item', async () => {
        renderApp();
        await m.open();
        await userEvent.tab();
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });

      it('items are reached with the arrows, not with Tab', async () => {
        renderApp();
        await m.open();
        for (const item of within(screen.getByRole('menu')).getAllByRole('menuitem')) expect(item).toHaveAttribute('tabindex', '-1');
      });
    });
  }
});

describe('tabs', () => {
  it('the workspace tabs follow the ARIA pattern', async () => {
    renderApp();
    const [boardTab, linksTab] = screen.getAllByRole('tab');
    expect(boardTab).toHaveAttribute('tabindex', '0');
    expect(linksTab).toHaveAttribute('tabindex', '-1');
    expect(boardTab).toHaveAttribute('aria-controls');
    expect(document.getElementById(boardTab!.getAttribute('aria-controls')!)).toHaveAttribute('role', 'tabpanel');
    boardTab!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(linksTab).toHaveFocus();
    expect(linksTab).toHaveAttribute('aria-selected', 'true');
    expect(linksTab).toHaveAttribute('tabindex', '0');
    const panel = document.getElementById(linksTab!.getAttribute('aria-controls')!)!;
    expect(panel).toHaveAttribute('role', 'tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', linksTab!.id);
    await userEvent.keyboard('{ArrowRight}'); // wraps around
    expect(boardTab).toHaveFocus();
    expect(boardTab).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{End}');
    expect(linksTab).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(boardTab).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(linksTab).toHaveFocus();
  });

  it('the formula shortcut groups follow it too', async () => {
    const store = renderApp();
    store.startEdit({ kind: 'formula', id: null, x: 0, y: 0, latex: '' });
    const dialog = await screen.findByRole('dialog');
    const tabs = within(dialog).getAllByRole('tab');
    expect(tabs.filter((t) => t.getAttribute('tabindex') === '0')).toHaveLength(1);
    tabs[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tabs[1]).toHaveFocus();
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[1]!.id);
  });
});
