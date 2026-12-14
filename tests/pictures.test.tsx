import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeKind } from '../src/core/describe';
import { createElement } from '../src/core/elements';
import { hitTest } from '../src/core/geometry';
import { ICONS, ICON_NAMES } from '../src/core/iconLibrary';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';
import { sceneToSvg } from '../src/render/exportScene';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
afterEach(cleanup);

describe('inserting a picture', () => {
  it('is centred where asked, kept within 400 on its long side, ratio kept, selected, one undo', () => {
    const store = createEditorStore(deps);
    store.insertImage(PNG, 800, 400, [500, 300]);
    const el = store.getState().elements[0]!;
    expect(el.type).toBe('image');
    expect(el.width).toBe(400);
    expect(el.height).toBe(200);
    expect([el.x + el.width / 2, el.y + el.height / 2]).toEqual([500, 300]);
    expect(store.getState().selectedIds).toEqual([el.id]);
    store.undo();
    expect(store.getState().elements).toHaveLength(0);
  });

  it('a small picture keeps its size', () => {
    const store = createEditorStore(deps);
    store.insertImage(PNG, 64, 32, [0, 0]);
    expect(store.getState().elements[0]).toMatchObject({ width: 64, height: 32 });
  });
});

describe('inserting an icon', () => {
  it('has a library of at least ten, each with drawing data', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(10);
    for (const name of ICON_NAMES) expect(ICONS[name].paths.length).toBeGreaterThan(0);
  });

  it('puts a 64 square icon centred, selected', () => {
    const store = createEditorStore(deps);
    store.insertIcon('database', [100, 100]);
    expect(store.getState().elements[0]).toMatchObject({ type: 'icon', name: 'database', x: 68, y: 68, width: 64, height: 64 });
    expect(store.getState().selectedIds).toHaveLength(1);
  });
});

describe('saving pictures and icons', () => {
  const image = (src: string) => ({ ...createElement('rectangle', 0, 0), id: 'i', type: 'image', src, width: 50, height: 50 }) as unknown as SceneElement;
  it('round-trips an image and an icon', () => {
    const icon = { ...createElement('rectangle', 0, 0), id: 'c', type: 'icon', name: 'cloud', width: 64, height: 64 } as unknown as SceneElement;
    const back = parseScene(serializeScene([image(PNG), icon]));
    expect(back.map((e) => e.type)).toEqual(['image', 'icon']);
    expect((back[0] as { src?: string }).src).toBe(PNG);
  });

  it.each([
    ['svg', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],
    ['script url', 'javascript:alert(1)'],
    ['remote url', 'https://example.com/a.png'],
    ['not base64', 'data:image/png;base64,@@@@'],
    ['html', 'data:text/html;base64,PGI+'],
  ])('refuses a picture whose source is %s', (_n, src) => {
    expect(parseScene(serializeScene([image(src)]))).toHaveLength(0);
  });

  it('refuses a picture over 4 MB and an icon with an unknown name', () => {
    expect(parseScene(serializeScene([image(`data:image/png;base64,${'A'.repeat(4_200_000)}`)]))).toHaveLength(0);
    const odd = { ...createElement('rectangle', 0, 0), id: 'c', type: 'icon', name: '<script>', width: 64, height: 64 } as unknown as SceneElement;
    expect(parseScene(serializeScene([odd]))).toHaveLength(0);
  });
});

describe('drawing pictures and icons', () => {
  it('a picture becomes an <image> with its data, an icon its strokes in the stroke colour', () => {
    const store = createEditorStore(deps);
    store.insertImage(PNG, 64, 64, [0, 0]);
    store.insertIcon('server', [200, 0]);
    store.update([store.getState().elements[1]!.id], (e) => ({ ...e, strokeColor: '#e03131' }));
    const { svg } = sceneToSvg(store.getState().elements);
    expect(svg).toMatch(/<image[^>]*href="data:image\/png;base64,/);
    expect(svg).toContain('#e03131');
  });

  it('is hit by clicking anywhere in its box', () => {
    const store = createEditorStore(deps);
    store.insertIcon('lock', [100, 100]);
    expect(hitTest(store.getState().elements[0]!, [100, 100], 0)).toBe(true);
    expect(hitTest(store.getState().elements[0]!, [300, 300], 0)).toBe(false);
  });

  it('is described for screen readers', () => {
    const store = createEditorStore(deps);
    store.insertImage(PNG, 10, 10, [0, 0]);
    store.insertIcon('database', [0, 0]);
    expect(describeKind(store.getState().elements[0]!)).toBe('Imagem');
    expect(describeKind(store.getState().elements[1]!)).toMatch(/Ícone/);
  });
});

describe('inserting from the app', () => {
  it('Menu › Inserir imagem… reads the file and puts it on the board', async () => {
    const store = createEditorStore(deps);
    const picture = vi.fn(async () => ({ src: PNG, width: 120, height: 60 }));
    render(<App store={store} pictureTools={{ load: picture }} imageImport={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Inserir imagem…' }));
    const input = screen.getByLabelText('Inserir imagem');
    await userEvent.upload(input, new File(['x'], 'a.png', { type: 'image/png' }));
    await waitFor(() => expect(store.getState().elements).toHaveLength(1));
    expect(store.getState().elements[0]).toMatchObject({ type: 'image', width: 120, height: 60 });
  });

  it('a refused picture says why and adds nothing', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} pictureTools={{ load: async () => { throw new Error('Formato não suportado.'); } }} imageImport={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Inserir imagem…' }));
    await userEvent.upload(screen.getByLabelText('Inserir imagem'), new File(['x'], 'a.png', { type: 'image/png' }));
    expect(await screen.findByText('Formato não suportado.')).toBeInTheDocument();
    expect(store.getState().elements).toHaveLength(0);
  });

  it('where importing is off, dropping a picture inserts it as an image', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} pictureTools={{ load: async () => ({ src: PNG, width: 50, height: 50 }) }} imageImport={false} />);
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [file] } });
    await waitFor(() => expect(store.getState().elements).toHaveLength(1));
    expect(store.getState().elements[0]!.type).toBe('image');
  });

  it('the Ícones button opens a list and inserting one puts it on the board', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    const menu = screen.getByRole('menu', { name: 'Ícones' });
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Banco de dados' }));
    expect(store.getState().elements[0]).toMatchObject({ type: 'icon', name: 'database' });
    expect(screen.queryByRole('menu', { name: 'Ícones' })).not.toBeInTheDocument();
  });
});

describe('resizing', () => {
  it('pictures and icons are scaled in proportion', async () => {
    const { applyBounds } = await import('../src/core/geometry');
    const store = createEditorStore(deps);
    store.insertIcon('chip', [0, 0]);
    const el = store.getState().elements[0]!;
    expect(applyBounds(el, { x: 0, y: 0, width: 128, height: 128 })).toMatchObject({ width: 128, height: 128 });
  });
});
