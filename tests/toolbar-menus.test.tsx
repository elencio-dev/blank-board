import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEditorStore } from '../src/core/store';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

afterEach(cleanup);
const setup = () => render(<App store={createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) })} />);
const menus = () => screen.queryAllByRole('menu').map((m) => m.getAttribute('aria-label') ?? 'mais');

describe('toolbar menus', () => {
  it('only one is open at a time: opening Ícones closes Mais ferramentas and the other way round', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' }));
    expect(menus()).toEqual(['mais']);
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    expect(menus()).toEqual(['Ícones']);
    await userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' }));
    expect(menus()).toEqual(['mais']);
  });

  it('clicking the same button again closes it, and Escape closes it too', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    expect(menus()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    await userEvent.keyboard('{Escape}');
    expect(menus()).toEqual([]);
  });

  it('clicking on the board closes an open menu', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    await userEvent.click(screen.getByTestId('canvas'));
    expect(menus()).toEqual([]);
  });
});
