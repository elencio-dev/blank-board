import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditorStore } from '../src/core/store';

// A fake MathJax: valid unless the source contains "BAD".
vi.mock('../src/render/formula', () => {
  const glyphs = (latex: string) => (latex.includes('BAD') ? null : { viewBox: [0, -1000, latex.length * 500, 2000] as [number, number, number, number], inner: '<g data-fake="1"/>' });
  return {
    loadMathJax: () => Promise.resolve(),
    isMathReady: () => true,
    onMathReady: () => () => {},
    renderLatex: (latex: string) => glyphs(latex),
    measureFormula: (latex: string, fontSize: number) => {
      const g = glyphs(latex);
      return g ? { width: (g.viewBox[2] / 1000) * fontSize, height: (g.viewBox[3] / 1000) * fontSize } : null;
    },
  };
});

import { App } from '../src/ui/App';

function renderApp() {
  const store = createEditorStore({
    measureText: (t, f) => ({ width: t.length * f * 0.6, height: f * 1.25 }),
    measureFormula: (latex, fontSize) => (latex.includes('BAD') ? null : { width: latex.length * fontSize * 0.5, height: fontSize * 2 }),
  });
  render(<App store={store} />);
  return store;
}

beforeEach(() => localStorage.clear());

describe('toolbar', () => {
  it('shows every tool, including Fórmula, and marks the active one', async () => {
    renderApp();
    for (const name of ['Selecionar', 'Retângulo', 'Elipse', 'Seta', 'Lápis', 'Texto', 'Fórmula', 'Borracha']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Selecionar' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Retângulo' }));
    expect(screen.getByRole('button', { name: 'Retângulo' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches tools with the keyboard', async () => {
    const store = renderApp();
    await userEvent.keyboard('r');
    expect(store.getState().tool).toBe('rectangle');
    await userEvent.keyboard('f');
    expect(store.getState().tool).toBe('formula');
    await userEvent.keyboard('{Escape}');
    expect(store.getState().tool).toBe('select');
  });
});

describe('inserting a formula', () => {
  async function openFormulaDialog() {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Fórmula' }));
    fireEvent.pointerDown(screen.getByTestId('canvas'), { clientX: 200, clientY: 150, button: 0 });
    fireEvent.pointerUp(screen.getByTestId('canvas'), { clientX: 200, clientY: 150, button: 0 });
    return store;
  }

  it('opens a dialog, previews the formula and inserts it where you clicked', async () => {
    const store = await openFormulaDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Nova fórmula' });
    expect(within(dialog).getByRole('button', { name: 'Inserir' })).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText('Fórmula em LaTeX'), 'x^2');
    expect(within(dialog).getByRole('button', { name: 'Inserir' })).toBeEnabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Inserir' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getState().elements).toHaveLength(1);
    expect(store.getState().elements[0]).toMatchObject({ type: 'formula', latex: 'x^2' });
  });

  it('snippet buttons write LaTeX for you', async () => {
    await openFormulaDialog();
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Fração' }));
    expect(within(dialog).getByLabelText('Fórmula em LaTeX')).toHaveValue('\\frac{a}{b}');
  });

  it('explains when the formula is not valid and blocks inserting it', async () => {
    const store = await openFormulaDialog();
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Fórmula em LaTeX'), 'BAD');
    expect(within(dialog).getByText(/Não consegui entender esta fórmula/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Inserir' })).toBeDisabled();
    expect(store.getState().elements).toHaveLength(0);
  });

  it('Cancelar closes without inserting', async () => {
    const store = await openFormulaDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getState().elements).toHaveLength(0);
  });

  it('double-clicking an existing formula edits it', async () => {
    const store = await openFormulaDialog();
    await userEvent.type(await screen.findByLabelText('Fórmula em LaTeX'), 'a+b');
    await userEvent.click(screen.getByRole('button', { name: 'Inserir' }));
    const formula = store.getState().elements[0]!;

    fireEvent.doubleClick(screen.getByTestId('canvas'), { clientX: formula.x + 2, clientY: formula.y + 2 });
    const dialog = await screen.findByRole('dialog', { name: 'Editar fórmula' });
    expect(within(dialog).getByLabelText('Fórmula em LaTeX')).toHaveValue('a+b');
    await userEvent.clear(within(dialog).getByLabelText('Fórmula em LaTeX'));
    await userEvent.type(within(dialog).getByLabelText('Fórmula em LaTeX'), 'c+d+e');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(store.getState().elements).toHaveLength(1);
    expect(store.getState().elements[0]).toMatchObject({ latex: 'c+d+e' });
  });
});

describe('drawing and editing from the UI', () => {
  it('draws a rectangle with the mouse and shows the properties panel', async () => {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Retângulo' }));
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 30, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 120, clientY: 90 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 90 });
    expect(store.getState().elements[0]).toMatchObject({ type: 'rectangle', width: 100, height: 60 });
    expect(screen.getByRole('complementary', { name: 'Propriedades' })).toBeInTheDocument();
  });

  it('changes the colour of the selected shape and undoes with the keyboard', async () => {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Elipse' }));
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 30, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 120, clientY: 90 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 90 });
    await userEvent.click(screen.getByRole('button', { name: 'Traço: #e03131' }));
    expect(store.getState().elements[0]).toMatchObject({ strokeColor: '#e03131' });
    await userEvent.keyboard('{Control>}z{/Control}');
    expect(store.getState().elements[0]).toMatchObject({ strokeColor: '#1e1e1e' });
    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(store.getState().elements[0]).toMatchObject({ strokeColor: '#e03131' });
  });

  it('undo and redo buttons reflect what is possible', async () => {
    renderApp();
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Refazer' })).toBeDisabled();
  });

  it('the welcome hint disappears once something is drawn', async () => {
    const store = renderApp();
    expect(screen.getByText('Quadro com fórmulas')).toBeInTheDocument();
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { clientX: 50, clientY: 50 });
    await waitFor(() => expect(screen.queryByText('Quadro com fórmulas')).not.toBeInTheDocument());
  });
});

describe('menu', () => {
  it('toggles dark mode', async () => {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Tema escuro' }));
    expect(store.getState().theme).toBe('dark');
  });

  it('refuses to export an empty board with a friendly message', async () => {
    renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Exportar PNG' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('O quadro está vazio');
  });

  it('remembers the board between visits', async () => {
    vi.useFakeTimers();
    const store = renderApp();
    store.load([{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, strokeColor: '#000', backgroundColor: 'transparent', strokeWidth: 2, roughness: 1, opacity: 100, seed: 1 }]);
    await vi.advanceTimersByTimeAsync(500);
    vi.useRealTimers();
    const { loadWorkspaceData } = await import('../src/core/persist');
    expect(loadWorkspaceData()?.workspaces[0]?.elements).toHaveLength(1);
  });
});

describe('formula shortcut groups', () => {
  it('switching to Lógica and clicking XOR writes \\oplus', async () => {
    const store = renderApp();
    store.setTool('formula');
    fireEvent.pointerDown(screen.getByTestId('canvas'), { clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerUp(screen.getByTestId('canvas'), { clientX: 10, clientY: 10, button: 0 });
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('tab', { name: 'Lógica' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'XOR (ou exclusivo)' }));
    expect(within(dialog).getByLabelText('Fórmula em LaTeX')).toHaveValue('a \\oplus b');
  });
});

describe('adding text', () => {
  it('click with the text tool opens a focused editor, and typing creates the text', async () => {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Texto' }));
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 80, clientY: 90, button: 0 });
    expect(screen.queryByLabelText('Texto do quadro')).not.toBeInTheDocument();
    fireEvent.pointerUp(canvas, { clientX: 80, clientY: 90, button: 0 });
    const box = await screen.findByLabelText('Texto do quadro');
    expect(box).toHaveFocus();
    await userEvent.type(box, 'Olá mundo');
    await userEvent.keyboard('{Escape}');
    expect(store.getState().elements[0]).toMatchObject({ type: 'text', text: 'Olá mundo', x: 80, y: 90 });
    expect(screen.queryByLabelText('Texto do quadro')).not.toBeInTheDocument();
  });

  it('typing letters inside the editor does not switch tools', async () => {
    const store = renderApp();
    store.setTool('text');
    fireEvent.pointerDown(screen.getByTestId('canvas'), { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerUp(screen.getByTestId('canvas'), { clientX: 0, clientY: 0, button: 0 });
    await userEvent.type(await screen.findByLabelText('Texto do quadro'), 'retangulo');
    expect(store.getState().tool).toBe('text');
  });
});

describe('shortcuts are visible next to what they do', () => {
  it('each tool shows its key on the button', () => {
    renderApp();
    const rect = screen.getByRole('button', { name: 'Retângulo' });
    expect(within(rect).getByText('R')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: 'Fórmula' })).getByText('F')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: 'Borracha' })).getByText('E')).toBeInTheDocument();
  });

  it('the selection actions list their shortcuts', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { clientX: 50, clientY: 50 });
    const duplicate = await screen.findByRole('button', { name: 'Duplicar' });
    expect(within(duplicate).getByText('Ctrl+D')).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: 'Apagar' })).getByText('Delete')).toBeInTheDocument();
    await userEvent.click(duplicate);
    expect(store.getState().elements).toHaveLength(2);
  });
});

describe('elbow arrow tool', () => {
  it('is in the toolbar with its key, and the C key selects it', async () => {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' }));
    expect(within(screen.getByRole('menuitem', { name: /Seta em ângulo/ })).getByText('C')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('c');
    expect(store.getState().tool).toBe('elbow');
  });

  it('draws a right-angle arrow with the mouse', async () => {
    const store = renderApp();
    await userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Seta em ângulo/ }));
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 110, clientY: 50 });
    fireEvent.pointerUp(canvas, { clientX: 110, clientY: 50 });
    expect(store.getState().elements[0]).toMatchObject({ type: 'arrow', elbow: true });
  });
});

describe('arrows that stick', () => {
  it('shows which shape the arrow will attach to while you draw', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 200, clientY: 180 });
    fireEvent.pointerUp(canvas, { clientX: 200, clientY: 180 });
    await userEvent.click(screen.getByRole('button', { name: 'Seta' }));
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 140, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 95, clientY: 140 });
    expect(canvas.querySelector('.bind-hover')).not.toBeNull();
    fireEvent.pointerUp(canvas, { clientX: 95, clientY: 140 });
    expect(canvas.querySelector('.bind-hover')).toBeNull();
    const arrow = store.getState().elements.find((e) => e.type === 'arrow');
    expect(arrow).toMatchObject({ endBinding: { side: 'left' } });
  });
});

describe('rotation in the interface', () => {
  it('rotates the selection by 90° with the button and with Alt+R, and draws it turned', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 200, clientY: 140 });
    fireEvent.pointerUp(canvas, { clientX: 200, clientY: 140 });
    await userEvent.click(screen.getByRole('button', { name: 'Girar 90°' }));
    expect(store.getState().elements[0]!.angle).toBeCloseTo(Math.PI / 2, 5);
    expect(canvas.querySelector('g[transform^="rotate(90"]')).not.toBeNull();
    expect(canvas.querySelector('.handle.rotate')).not.toBeNull();
    await userEvent.keyboard('{Alt>}r{/Alt}');
    expect(store.getState().elements[0]!.angle).toBeCloseTo(Math.PI, 5);
  });
});

describe('toolbar layout (like Excalidraw)', () => {
  it('has the lock first, then the tools in the familiar order, then a "more" menu', () => {
    renderApp();
    const bar = screen.getByRole('toolbar', { name: 'Ferramentas' });
    const names = within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Manter a ferramenta ativa', 'Mover o quadro', 'Selecionar', 'Retângulo', 'Losango', 'Elipse', 'Seta', 'Linha', 'Lápis', 'Texto', 'Fórmula', 'Borracha', 'Ícones', 'Mais ferramentas']);
  });

  it('shows the key letter small on each tool', () => {
    renderApp();
    const bar = screen.getByRole('toolbar', { name: 'Ferramentas' });
    expect(within(within(bar).getByRole('button', { name: 'Selecionar' })).getByText('V')).toBeInTheDocument();
    expect(within(within(bar).getByRole('button', { name: 'Mover o quadro' })).getByText('H')).toBeInTheDocument();
  });

  it('the lock keeps the tool after drawing, and Q toggles it', async () => {
    const store = renderApp();
    const lock = screen.getByRole('button', { name: 'Manter a ferramenta ativa' });
    expect(lock).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(lock);
    expect(lock).toHaveAttribute('aria-pressed', 'true');
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    for (const [x, y] of [[100, 100], [300, 100]]) {
      fireEvent.pointerDown(canvas, { clientX: x, clientY: y, button: 0 });
      fireEvent.pointerMove(canvas, { clientX: x! + 60, clientY: y! + 50 });
      fireEvent.pointerUp(canvas, { clientX: x! + 60, clientY: y! + 50 });
    }
    expect(store.getState().elements).toHaveLength(2);
    expect(store.getState().tool).toBe('rectangle');
    await userEvent.keyboard('q');
    expect(screen.getByRole('button', { name: 'Manter a ferramenta ativa' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('without the lock, the tool goes back to Selecionar after drawing', () => {
    const store = renderApp();
    store.setTool('rectangle');
    const canvas = screen.getByTestId('canvas');
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerMove(canvas, { clientX: 160, clientY: 150 });
    fireEvent.pointerUp(canvas, { clientX: 160, clientY: 150 });
    expect(store.getState().tool).toBe('select');
  });

  it('the more menu holds the elbow arrow, closes after choosing, and marks itself when that tool is on', async () => {
    const store = renderApp();
    const more = screen.getByRole('button', { name: 'Mais ferramentas' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.click(more);
    await userEvent.click(screen.getByRole('menuitem', { name: /Seta em ângulo/ }));
    expect(store.getState().tool).toBe('elbow');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mais ferramentas' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('properties panel on small screens', () => {
  it('has a button that folds it away and opens it again', async () => {
    const store = renderApp();
    store.setTool('rectangle');
    const panel = await screen.findByRole('complementary', { name: 'Propriedades' });
    const toggle = within(panel).getByRole('button', { name: 'Propriedades' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(panel).toHaveClass('collapsed');
    await userEvent.click(toggle);
    expect(panel).not.toHaveClass('collapsed');
  });
});

describe('aligning and resizing a group', () => {
  const rectOf = (id: string, x: number, y: number) => ({ id, type: 'rectangle' as const, x, y, width: 40, height: 40, strokeColor: '#000', backgroundColor: '#ffc9c9', strokeWidth: 2, roughness: 1 as const, opacity: 100, seed: 1 });

  it('shows the align buttons only when two or more are selected, and distribute only for three', async () => {
    const store = renderApp();
    store.setElements([rectOf('a', 0, 0), rectOf('b', 100, 50), rectOf('c', 300, 20)]);
    store.select(['a']);
    await screen.findByRole('complementary', { name: 'Propriedades' });
    expect(screen.queryByRole('button', { name: 'Alinhar à esquerda' })).not.toBeInTheDocument();
    store.select(['a', 'b']);
    expect(await screen.findByRole('button', { name: 'Alinhar à esquerda' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Distribuir na horizontal' })).toBeDisabled();
    store.select(['a', 'b', 'c']);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Distribuir na horizontal' })).toBeEnabled());
  });

  it('aligning with the button moves the shapes', async () => {
    const store = renderApp();
    store.setElements([rectOf('a', 0, 0), rectOf('b', 100, 50)]);
    store.select(['a', 'b']);
    await userEvent.click(await screen.findByRole('button', { name: 'Alinhar ao topo' }));
    expect(store.getState().elements.map((e) => e.y)).toEqual([0, 0]);
  });

  it('draws handles around a group, so it can be stretched', async () => {
    const store = renderApp();
    store.setElements([rectOf('a', 0, 0), rectOf('b', 100, 50)]);
    store.select(['a', 'b']);
    await screen.findByRole('button', { name: 'Alinhar ao topo' });
    expect(screen.getByTestId('canvas').querySelectorAll('rect.handle')).toHaveLength(8);
  });
});
