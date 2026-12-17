import { cleanup, render, screen, within } from '@testing-library/react';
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

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

function renderApp() {
  const store = createEditorStore({ measureText: (t, f) => ({ width: t.length * f * 0.6, height: f * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) });
  render(<App store={store} />);
  return store;
}
const open = async () => {
  await userEvent.click(screen.getByRole('button', { name: /^Links ao lado do quadro/ }));
  return screen.getByRole('complementary', { name: 'Links de estudo' });
};

describe('study links beside the board', () => {
  it('a button on the board opens a side panel, and closes it again, without leaving the board', async () => {
    renderApp();
    const panel = await open();
    expect(screen.getByTestId('canvas')).toBeInTheDocument();
    expect(within(panel).getByText('Nenhum link ainda.')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Fechar links' }));
    expect(screen.queryByRole('complementary', { name: 'Links de estudo' })).not.toBeInTheDocument();
  });

  it('one field is enough: paste an address and press Enter, the title is the site name', async () => {
    renderApp();
    const panel = await open();
    await userEvent.type(within(panel).getByLabelText('Novo link'), 'nist.gov/aes{Enter}');
    const link = within(panel).getByRole('link', { name: 'nist.gov' });
    expect(link).toHaveAttribute('href', 'https://nist.gov/aes');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(within(panel).getByLabelText('Novo link')).toHaveValue('');
    expect(screen.getByRole('button', { name: /^Links ao lado do quadro \(1\)/ })).toBeInTheDocument();
  });

  it('a bad address is explained and kept in the field for fixing', async () => {
    renderApp();
    const panel = await open();
    await userEvent.type(within(panel).getByLabelText('Novo link'), 'javascript:alert(1){Enter}');
    expect(within(panel).getByRole('alert')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Novo link')).toHaveValue('javascript:alert(1)');
  });

  it('the list can be searched by title, site or note, and says when nothing matches', async () => {
    renderApp();
    const panel = await open();
    const field = within(panel).getByLabelText('Novo link');
    await userEvent.type(field, 'https://nist.gov/aes{Enter}');
    await userEvent.type(field, 'https://arxiv.org/abs/1{Enter}');
    await userEvent.type(within(panel).getByLabelText('Buscar nos links'), 'arxiv');
    expect(within(panel).getAllByRole('link')).toHaveLength(1);
    await userEvent.clear(within(panel).getByLabelText('Buscar nos links'));
    expect(within(panel).getAllByRole('link')).toHaveLength(2);
    await userEvent.type(within(panel).getByLabelText('Buscar nos links'), 'zzz');
    expect(within(panel).getByText('Nenhum link encontrado.')).toBeInTheDocument();
  });

  it('links can be removed from the panel, and they are the same ones as on the Links tab', async () => {
    renderApp();
    const panel = await open();
    await userEvent.type(within(panel).getByLabelText('Novo link'), 'https://nist.gov/aes{Enter}');
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    expect(screen.getByRole('link', { name: 'nist.gov' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Quadro' }));
    const again = screen.getByRole('complementary', { name: 'Links de estudo' }); // it stays open while the tab is changed
    await userEvent.click(within(again).getByRole('button', { name: 'Remover link nist.gov' }));
    expect(within(again).getByText('Nenhum link ainda.')).toBeInTheDocument();
  });

  it('the Links tab has the search too', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    for (const address of ['https://nist.gov/aes', 'https://arxiv.org/abs/1']) {
      await userEvent.type(screen.getByLabelText('Endereço do link'), address);
      await userEvent.click(screen.getByRole('button', { name: 'Adicionar link' }));
    }
    await userEvent.type(screen.getByLabelText('Buscar nos links'), 'zzz');
    expect(screen.getByText('Nenhum link encontrado.')).toBeInTheDocument();
  });
});
