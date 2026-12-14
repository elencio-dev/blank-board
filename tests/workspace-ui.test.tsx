import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

function drawRect(canvas = screen.getByTestId('canvas')) {
  fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0 });
  fireEvent.pointerMove(canvas, { clientX: 200, clientY: 160 });
  fireEvent.pointerUp(canvas, { clientX: 200, clientY: 160 });
}

async function newWorkspace(name: string) {
  await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Novo workspace…' }));
  await userEvent.type(screen.getByLabelText('Nome do workspace'), name);
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
}

async function addLink(url: string, title = '', note = '') {
  await userEvent.type(screen.getByLabelText('Endereço do link'), url);
  if (title) await userEvent.type(screen.getByLabelText('Título (opcional)'), title);
  if (note) await userEvent.type(screen.getByLabelText('Anotação (opcional)'), note);
  await userEvent.click(screen.getByRole('button', { name: 'Adicionar link' }));
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

describe('workspace switcher', () => {
  it('shows the open workspace and creates a new one with an empty board', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    drawRect();
    expect(store.getState().elements).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Workspace: Meu quadro' })).toBeInTheDocument();
    await newWorkspace('Modos do AES');
    expect(screen.getByRole('button', { name: 'Workspace: Modos do AES' })).toBeInTheDocument();
    expect(store.getState().elements).toHaveLength(0);
  });

  it('goes back to another workspace and finds its drawing', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    drawRect();
    await newWorkspace('AES');
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Meu quadro' }));
    expect(screen.getByRole('button', { name: 'Workspace: Meu quadro' })).toBeInTheDocument();
    expect(store.getState().elements).toHaveLength(1);
  });

  it('renames the open workspace', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Renomear este workspace…' }));
    const input = screen.getByLabelText('Nome do workspace');
    await userEvent.clear(input);
    await userEvent.type(input, 'CBC e CTR');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByRole('button', { name: 'Workspace: CBC e CTR' })).toBeInTheDocument();
  });

  it('cannot delete the only workspace, and asks before deleting another', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    expect(screen.getByRole('menuitem', { name: 'Apagar este workspace' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await newWorkspace('Outro');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Apagar este workspace' }));
    expect(screen.getByRole('button', { name: 'Workspace: Outro' })).toBeInTheDocument(); // said no
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Apagar este workspace' }));
    expect(screen.getByRole('button', { name: 'Workspace: Meu quadro' })).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});

describe('links tab', () => {
  it('switches between the board and the links, hiding the drawing tools', async () => {
    renderApp();
    expect(screen.getByRole('tab', { name: 'Quadro' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    expect(screen.getByRole('tab', { name: /^Links/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Retângulo' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Links de estudo' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Quadro' }));
    expect(screen.getByRole('button', { name: 'Retângulo' })).toBeInTheDocument();
  });

  it('adds a link that opens safely in a new tab, and counts it in the tab name', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    expect(screen.getByText('Nenhum link ainda.')).toBeInTheDocument();
    await addLink('csrc.nist.gov/pubs/sp/800/38/a/final', 'NIST SP 800-38A', 'ECB, CBC, CFB, OFB e CTR');
    const link = screen.getByRole('link', { name: 'NIST SP 800-38A' });
    expect(link).toHaveAttribute('href', 'https://csrc.nist.gov/pubs/sp/800/38/a/final');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
    expect(link.getAttribute('rel')).toMatch(/noreferrer/);
    expect(screen.getByText('ECB, CBC, CFB, OFB e CTR')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Links (1)' })).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço do link')).toHaveValue('');
  });

  it('explains why an address was refused and adds nothing', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    await addLink('javascript:alert(1)');
    expect(screen.getByRole('alert')).toHaveTextContent(/endereço web válido/);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    await userEvent.clear(screen.getByLabelText('Endereço do link'));
    await addLink('a.com');
    await addLink('a.com');
    expect(screen.getByRole('alert')).toHaveTextContent(/já está/);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('removes a link', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    await addLink('a.com', 'Artigo A');
    await userEvent.click(screen.getByRole('button', { name: 'Remover link Artigo A' }));
    expect(screen.queryByRole('link', { name: 'Artigo A' })).not.toBeInTheDocument();
    expect(screen.getByText('Nenhum link ainda.')).toBeInTheDocument();
  });

  it('edits the title and the note of a link', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    await addLink('a.com', 'Velho');
    await userEvent.click(screen.getByRole('button', { name: 'Editar link Velho' }));
    const title = screen.getByLabelText('Título do link');
    await userEvent.clear(title);
    await userEvent.type(title, 'Novo');
    await userEvent.type(screen.getByLabelText('Anotação do link'), 'ver capítulo 3');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar link' }));
    expect(screen.getByRole('link', { name: 'Novo' })).toBeInTheDocument();
    expect(screen.getByText('ver capítulo 3')).toBeInTheDocument();
  });

  it('keeps each workspace with its own links', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    await addLink('a.com', 'Do primeiro');
    await newWorkspace('AES');
    expect(screen.getByText('Nenhum link ainda.')).toBeInTheDocument(); // stays on the links tab
    await addLink('b.com', 'Do segundo');
    expect(screen.queryByRole('link', { name: 'Do primeiro' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Workspace:/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Meu quadro' }));
    expect(screen.getByRole('link', { name: 'Do primeiro' })).toBeInTheDocument();
  });

  it('does not run board shortcuts while on the links tab', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    drawRect();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    await userEvent.keyboard('{Delete}');
    await userEvent.keyboard('{Control>}a{/Control}');
    await userEvent.click(screen.getByRole('tab', { name: 'Quadro' }));
    expect(store.getState().elements).toHaveLength(1);
  });
});

describe('remembering', () => {
  it('saves workspaces and links so a reload finds them', async () => {
    renderApp();
    await newWorkspace('Modos do AES');
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    await addLink('a.com', 'Artigo');
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem('quadro-com-formulas:v2') ?? 'null');
      expect(saved.workspaces.map((w: { name: string }) => w.name)).toEqual(['Meu quadro', 'Modos do AES']);
      expect(saved.workspaces[1].links[0].title).toBe('Artigo');
    });
    cleanup();
    // A fresh page: the app builds its own store from what was saved.
    render(<App />);
    expect(screen.getByRole('button', { name: 'Workspace: Modos do AES' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    expect(screen.getByRole('link', { name: 'Artigo' })).toBeInTheDocument();
    expect(within(screen.getByRole('tablist')).getByRole('tab', { name: 'Links (1)' })).toBeInTheDocument();
  });
});

describe('link form for assistive technology', () => {
  async function openLinks() {
    renderApp();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    return screen.getByLabelText('Endereço do link');
  }

  it('the address field is a required url field with a hint, and does not autofill', async () => {
    const field = await openLinks();
    expect(field).toHaveAttribute('type', 'url');
    expect(field).toBeRequired();
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAccessibleDescription(/Obrigatório/);
    expect(field).toHaveAccessibleDescription(/https/);
    expect(field).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('a refused address is marked invalid, described by the error, and gets the focus back', async () => {
    const field = await openLinks();
    await addLink('javascript:alert(1)');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/endereço web válido/);
    expect(field).toHaveFocus();
    await userEvent.type(field, 'x'); // typing again clears the error
    expect(field).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the error right under the field, not at the bottom of the form', async () => {
    const field = await openLinks();
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar link' }));
    const alert = screen.getByRole('alert');
    expect(field.closest('label')!.parentElement!.contains(alert)).toBe(true);
    expect(alert.compareDocumentPosition(screen.getByLabelText('Título (opcional)')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the browser does not replace our message with its own bubble', async () => {
    await openLinks();
    expect(screen.getByLabelText('Endereço do link').closest('form')).toHaveAttribute('novalidate');
  });

  it('in the edit form too', async () => {
    await openLinks();
    await addLink('a.com', 'Artigo');
    await userEvent.click(screen.getByRole('button', { name: 'Editar link Artigo' }));
    const url = screen.getByLabelText('URL do link');
    expect(url).toHaveAttribute('type', 'url');
    expect(url).toBeRequired();
    await userEvent.clear(url);
    await userEvent.type(url, 'javascript:1');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar link' }));
    expect(url).toHaveAttribute('aria-invalid', 'true');
    expect(url).toHaveAccessibleDescription(/endereço web válido/);
    expect(url).toHaveFocus();
  });
});

describe('messages', () => {
  it('an error stays until it is closed; an information message goes away by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderApp();
      // Exporting an empty board is an error message.
      await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
      await userEvent.click(screen.getByRole('menuitem', { name: 'Exportar PNG' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('O quadro está vazio');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(screen.getByRole('alert')).toBeInTheDocument();
      await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Fechar aviso' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('information messages still leave after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderApp();
      const file = new File([JSON.stringify({ type: 'quadro-com-formulas', version: 1, elements: [] })], 'meu.json', { type: 'application/json' });
      await userEvent.upload(screen.getByLabelText('Abrir arquivo'), file);
      expect(await screen.findByRole('status')).toHaveTextContent('“meu.json” aberto.');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a file that cannot be opened is an error that stays', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderApp();
      await userEvent.upload(screen.getByLabelText('Abrir arquivo'), new File(['isto não é JSON'], 'ruim.json', { type: 'application/json' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/JSON válido/);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(screen.getByRole('alert')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
