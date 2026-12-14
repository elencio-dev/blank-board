import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OcrEngine } from '../src/core/recognition';
import { createEditorStore } from '../src/core/store';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));

import { App } from '../src/ui/App';
import type { ImageTools } from '../src/ui/imageTools';
import { Synth } from './helpers/synth';

const picture = () =>
  new Synth(460, 160).rect(20, 30, 120, 80).rect(320, 30, 120, 80).block(50, 63, 60, 14).block(350, 63, 60, 14).arrow([[140, 70], [320, 70]]).raster();

const ocr: OcrEngine = {
  async recognize(_i, region) {
    return region.x < 200 ? { text: 'Cliente', confidence: 0.9 } : { text: 'Servidor', confidence: 0.6 };
  },
};

function mount(tools: Partial<ImageTools> = {}) {
  const store = createEditorStore({ measureText: (t, f) => ({ width: t.length * f * 0.6, height: f * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) });
  const imageTools: ImageTools = { decode: async () => picture(), ocr: () => ocr, ...tools };
  render(<App store={store} imageTools={imageTools} />);
  return store;
}

const png = () => new File(['fake'], 'diagrama.png', { type: 'image/png' });
async function importPicture() {
  await userEvent.upload(screen.getByLabelText('Importar imagem'), png());
  await screen.findByRole('list', { name: 'Sugestões' });
}
const panel = () => screen.getByRole('complementary', { name: 'Importar imagem' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  localStorage.clear();
});
afterEach(cleanup);

describe('importing an image', () => {
  it('is in the menu, and the file picker only takes images', async () => {
    mount();
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('menuitem', { name: /Importar imagem/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Importar imagem')).toHaveAttribute('accept', expect.stringContaining('image/png'));
  });

  it('shows the picture under the board and lists what was recognised', async () => {
    mount();
    await importPicture();
    const image = screen.getByTestId('reference-image');
    expect(image).toHaveAttribute('href', 'blob:fake');
    expect(image).toHaveAttribute('opacity', '0.6');
    const list = within(screen.getByRole('list', { name: 'Sugestões' }));
    expect(list.getAllByRole('listitem').length).toBeGreaterThanOrEqual(5); // 2 shapes, 1 arrow, 2 texts
    expect(screen.getByTestId('import-ghosts')).toBeInTheDocument();
  });

  it('nothing is on the board until something is accepted', async () => {
    const store = mount();
    await importPicture();
    expect(store.getState().elements).toEqual([]);
  });

  it('accepting one suggestion adds it, takes it off the list, and is one undo step', async () => {
    const store = mount();
    await importPicture();
    const items = within(screen.getByRole('list', { name: 'Sugestões' })).getAllByRole('listitem');
    const before = items.length;
    await userEvent.click(within(items[0]!).getByRole('button', { name: /^Aceitar/ }));
    expect(store.getState().elements).toHaveLength(1);
    expect(within(screen.getByRole('list', { name: 'Sugestões' })).getAllByRole('listitem')).toHaveLength(before - 1);
    act(() => store.undo());
    expect(store.getState().elements).toHaveLength(0);
  });

  it('"Aceitar visíveis" adds all of them; the confidence filter keeps the doubtful ones out', async () => {
    const store = mount();
    await importPicture();
    fireEvent.change(screen.getByLabelText('Confiança mínima'), { target: { value: '80' } }); // the "Servidor" text is 60%
    await userEvent.click(screen.getByRole('button', { name: /Aceitar visíveis/ }));
    const texts = store.getState().elements.filter((e) => e.type === 'text').map((e) => (e as { text: string }).text);
    expect(texts).toEqual(['Cliente']);
    expect(store.getState().elements.some((e) => e.type === 'arrow')).toBe(true);
    // The arrow came in attached to the shapes.
    const arrow = store.getState().elements.find((e) => e.type === 'arrow') as { startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null };
    const ids = new Set(store.getState().elements.map((e) => e.id));
    expect(ids.has(arrow.startBinding!.elementId)).toBe(true);
    expect(ids.has(arrow.endBinding!.elementId)).toBe(true);
  });

  it('dismissing removes a suggestion without touching the board', async () => {
    const store = mount();
    await importPicture();
    const items = within(screen.getByRole('list', { name: 'Sugestões' })).getAllByRole('listitem');
    await userEvent.click(within(items[0]!).getByRole('button', { name: /^Descartar/ }));
    expect(store.getState().elements).toEqual([]);
    expect(within(screen.getByRole('list', { name: 'Sugestões' })).getAllByRole('listitem')).toHaveLength(items.length - 1);
  });

  it('a text can be corrected before accepting', async () => {
    const store = mount();
    await importPicture();
    const field = screen.getAllByLabelText('Corrigir texto')[0] as HTMLInputElement;
    await userEvent.clear(field);
    await userEvent.type(field, 'Navegador');
    await userEvent.click(within(field.closest('li')!).getByRole('button', { name: /^Aceitar/ }));
    expect((store.getState().elements[0] as { text: string }).text).toBe('Navegador');
  });

  it('pointing at a suggestion marks its spot on the picture', async () => {
    mount();
    await importPicture();
    const item = within(screen.getByRole('list', { name: 'Sugestões' })).getAllByRole('listitem')[0]!;
    await userEvent.hover(item);
    expect(screen.getByTestId('import-highlight')).toBeInTheDocument();
    await userEvent.unhover(item);
    expect(screen.queryByTestId('import-highlight')).not.toBeInTheDocument();
  });

  it('the picture can be dimmed, hidden and removed', async () => {
    mount();
    await importPicture();
    fireEvent.change(within(panel()).getByLabelText('Opacidade da imagem'), { target: { value: '30' } });
    expect(screen.getByTestId('reference-image')).toHaveAttribute('opacity', '0.3');
    await userEvent.click(within(panel()).getByRole('checkbox', { name: 'Mostrar a imagem' }));
    expect(screen.queryByTestId('reference-image')).not.toBeInTheDocument();
    await userEvent.click(within(panel()).getByRole('button', { name: 'Remover a imagem' }));
    expect(screen.queryByRole('complementary', { name: 'Importar imagem' })).not.toBeInTheDocument();
  });

  it('closing the review keeps the picture and what was accepted, with the picture controls still there', async () => {
    const store = mount();
    await importPicture();
    await userEvent.click(screen.getByRole('button', { name: /Aceitar visíveis/ }));
    const accepted = store.getState().elements.length;
    await userEvent.click(within(panel()).getByRole('button', { name: 'Fechar importação' }));
    expect(screen.queryByRole('list', { name: 'Sugestões' })).not.toBeInTheDocument();
    expect(screen.getByTestId('reference-image')).toBeInTheDocument();
    expect(store.getState().elements).toHaveLength(accepted);
    expect(within(panel()).getByLabelText('Opacidade da imagem')).toBeInTheDocument();
    expect(screen.queryByTestId('import-ghosts')).not.toBeInTheDocument();
  });

  it('Esc closes the review, but not while correcting a text', async () => {
    mount();
    await importPicture();
    const field = screen.getAllByLabelText('Corrigir texto')[0]!;
    await userEvent.click(field);
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('list', { name: 'Sugestões' })).toBeInTheDocument();
    await userEvent.click(within(panel()).getByRole('button', { name: 'Reconhecer de novo' }));
    await screen.findByRole('list', { name: 'Sugestões' });
    within(panel()).getByRole('button', { name: 'Fechar importação' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('list', { name: 'Sugestões' })).not.toBeInTheDocument();
  });

  it('can analyse again with another sensitivity', async () => {
    const decode = vi.fn(async () => picture());
    mount({ decode });
    await importPicture();
    await userEvent.selectOptions(within(panel()).getByLabelText('Sensibilidade'), 'high');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Reconhecer de novo' }));
    await screen.findByRole('list', { name: 'Sugestões' });
    expect(decode).toHaveBeenCalledTimes(2);
  });

  it('says so when the file cannot be opened, and the board is left alone', async () => {
    const store = mount({ decode: async () => { throw new Error('Formato não suportado.'); } });
    await userEvent.upload(screen.getByLabelText('Importar imagem'), png());
    expect(await within(panel()).findByRole('alert')).toHaveTextContent('Formato não suportado.');
    expect(store.getState().elements).toEqual([]);
    expect(screen.queryByTestId('reference-image')).not.toBeInTheDocument();
  });

  it('works without the text reader and warns about it', async () => {
    mount({ ocr: () => { throw new Error('arquivos do OCR ausentes'); } });
    await userEvent.upload(screen.getByLabelText('Importar imagem'), png());
    await screen.findByRole('list', { name: 'Sugestões' });
    expect(within(panel()).getByText(/leitor de texto/i)).toBeInTheDocument();
  });

  it('shows progress while analysing, and can be cancelled', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    mount({ decode: async () => { await gate; return picture(); } });
    await userEvent.upload(screen.getByLabelText('Importar imagem'), png());
    expect(await within(panel()).findByRole('progressbar')).toBeInTheDocument();
    await userEvent.click(within(panel()).getByRole('button', { name: 'Cancelar' }));
    release();
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Importar imagem' })).not.toBeInTheDocument());
  });
});

describe('realign button', () => {
  it('appears when an accepted element is moved off the picture and puts it back', async () => {
    const store = mount();
    await importPicture();
    await userEvent.click(screen.getByRole('button', { name: /Aceitar visíveis/ }));
    expect(screen.queryByRole('button', { name: /Realinhar com a imagem/ })).not.toBeInTheDocument();
    const first = store.getState().elements[0]!;
    act(() => store.update([first.id], (e) => ({ ...e, x: e.x + 300 })));
    await userEvent.click(await screen.findByRole('button', { name: /Realinhar com a imagem/ }));
    expect(store.getState().elements[0]!.x).toBe(first.x);
    expect(screen.queryByRole('button', { name: /Realinhar com a imagem/ })).not.toBeInTheDocument();
  });
});

describe('comparing side by side', () => {
  it('moves the extraction next to the picture and back, with the suggestions and the accepted', async () => {
    const store = mount();
    await importPicture();
    const ghosts = () => screen.getByTestId('import-ghosts').parentElement!.querySelector('g[data-offset]') as SVGGElement | null;
    expect(screen.getByRole('button', { name: 'Mover a extração para o lado' })).toBeInTheDocument();
    const first = (await screen.findAllByRole('button', { name: /^Aceitar / }))[0]!;
    await userEvent.click(first);
    const accepted = store.getState().elements[0]!;
    await userEvent.click(screen.getByRole('button', { name: 'Mover a extração para o lado' }));
    expect(store.getState().elements[0]!.x).toBeGreaterThan(accepted.x + 100);
    expect(screen.getByTestId('import-ghosts').getAttribute('transform')).toMatch(/translate\(\d/);
    expect(screen.getByTestId('reference-image')).toBeInTheDocument(); // the picture stays where it was
    await userEvent.click(screen.getByRole('button', { name: 'Voltar a extração sobre a imagem' }));
    expect(store.getState().elements[0]!.x).toBe(accepted.x);
    expect(ghosts()).toBeNull();
  });

  it('brings both into view when moving aside', async () => {
    const store = mount();
    await importPicture();
    const before = store.getState().camera;
    await userEvent.click(screen.getByRole('button', { name: 'Mover a extração para o lado' }));
    expect(store.getState().camera).not.toEqual(before);
  });
});
