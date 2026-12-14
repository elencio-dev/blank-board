import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import type { ImageTools } from '../src/ui/imageTools';
import { Synth } from './helpers/synth';

const picture = () => new Synth(300, 140).rect(20, 30, 100, 70).rect(180, 30, 100, 70).arrow([[120, 65], [180, 65]]).raster();

function mount() {
  const store = createEditorStore({ measureText: (t, f) => ({ width: t.length * f * 0.6, height: f * 1.25 }), measureFormula: () => ({ width: 10, height: 10 }) });
  const tools: ImageTools = { decode: vi.fn(async () => picture()), ocr: () => null };
  render(<App store={store} imageTools={tools} />);
  return { store, tools };
}
const png = () => new File(['fake'], 'diagrama.png', { type: 'image/png' });
const files = (list: File[]) => ({ dataTransfer: { files: list, types: ['Files'] } });
const clip = (list: File[]) => ({ clipboardData: { files: list, types: list.length ? ['Files'] : ['text/plain'] } });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  localStorage.clear();
});
afterEach(cleanup);

describe('dropping an image on the app', () => {
  it('shows a hint while a file is dragged over, and hides it when it leaves', () => {
    mount();
    fireEvent.dragEnter(document.body, files([png()]));
    expect(screen.getByText('Solte a imagem para importar')).toBeInTheDocument();
    fireEvent.dragLeave(document.body, files([png()]));
    expect(screen.queryByText('Solte a imagem para importar')).not.toBeInTheDocument();
  });

  it('does not react to dragging plain text or elements', () => {
    mount();
    fireEvent.dragEnter(document.body, { dataTransfer: { files: [], types: ['text/plain'] } });
    expect(screen.queryByText('Solte a imagem para importar')).not.toBeInTheDocument();
  });

  it('imports the dropped image', async () => {
    const { tools } = mount();
    fireEvent.dragEnter(document.body, files([png()]));
    fireEvent.drop(document.body, files([png()]));
    expect(await screen.findByRole('list', { name: 'Sugestões' })).toBeInTheDocument();
    expect(tools.decode).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Solte a imagem para importar')).not.toBeInTheDocument();
  });

  it('says so when what was dropped is not an image, and imports nothing', async () => {
    const { tools } = mount();
    fireEvent.drop(document.body, files([new File(['{}'], 'quadro.json', { type: 'application/json' })]));
    expect(await screen.findByRole('alert')).toHaveTextContent(/imagem/i);
    expect(tools.decode).not.toHaveBeenCalled();
  });

  it('takes the first image when several files are dropped', async () => {
    const { tools } = mount();
    fireEvent.drop(document.body, files([new File(['x'], 'a.txt', { type: 'text/plain' }), png()]));
    await screen.findByRole('list', { name: 'Sugestões' });
    expect(tools.decode).toHaveBeenCalledTimes(1);
  });

  it('is ignored on the Links tab', async () => {
    const { tools } = mount();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    fireEvent.drop(document.body, files([png()]));
    expect(tools.decode).not.toHaveBeenCalled();
  });
});

describe('pasting', () => {
  it('imports an image from the clipboard, such as a screenshot', async () => {
    const { tools } = mount();
    fireEvent.paste(document.body, clip([png()]));
    expect(await screen.findByRole('list', { name: 'Sugestões' })).toBeInTheDocument();
    expect(tools.decode).toHaveBeenCalledTimes(1);
  });

  it('with no image, pastes the copied elements as before', () => {
    const { store, tools } = mount();
    store.setElements([{ ...createElement('rectangle', 0, 0), id: 'a', width: 50, height: 50 } as SceneElement]);
    store.select(['a']);
    store.copy();
    fireEvent.paste(document.body, clip([]));
    expect(store.getState().elements).toHaveLength(2);
    expect(tools.decode).not.toHaveBeenCalled();
  });

  it('Ctrl+V alone no longer pastes: the paste event does, so an image is not pasted twice over elements', () => {
    const { store } = mount();
    store.setElements([{ ...createElement('rectangle', 0, 0), id: 'a', width: 50, height: 50 } as SceneElement]);
    store.select(['a']);
    store.copy();
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
    expect(store.getState().elements).toHaveLength(1);
  });

  it('an image on the clipboard does not also paste the copied elements', async () => {
    const { store } = mount();
    store.setElements([{ ...createElement('rectangle', 0, 0), id: 'a', width: 50, height: 50 } as SceneElement]);
    store.select(['a']);
    store.copy();
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
    fireEvent.paste(document.body, clip([png()]));
    await screen.findByRole('list', { name: 'Sugestões' });
    expect(store.getState().elements).toHaveLength(1);
  });

  it('leaves paste alone inside text fields', async () => {
    const { tools } = mount();
    await userEvent.click(screen.getByRole('tab', { name: /^Links/ }));
    const field = screen.getByLabelText('Endereço do link');
    fireEvent.paste(field, clip([png()]));
    expect(tools.decode).not.toHaveBeenCalled();
  });
});

describe('arrow kind in the properties panel', () => {
  it('offers Reta / Em ângulo / Curva for a selected arrow and applies it', async () => {
    const { store } = mount();
    store.setElements([{ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [100, 0]], width: 100, height: 0 } as SceneElement]);
    act(() => store.select(['ar']));
    const group = screen.getByRole('group', { name: 'Tipo de seta' });
    expect(within(group).getByRole('button', { name: 'Reta' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'Curva' }));
    expect((store.getState().elements[0] as { curve?: number }).curve).toBeGreaterThan(0);
    expect(within(group).getByRole('button', { name: 'Curva' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('is not shown for a rectangle', () => {
    const { store } = mount();
    store.setElements([{ ...createElement('rectangle', 0, 0), id: 'r', width: 50, height: 50 } as SceneElement]);
    act(() => store.select(['r']));
    expect(screen.queryByRole('group', { name: 'Tipo de seta' })).not.toBeInTheDocument();
  });
});
