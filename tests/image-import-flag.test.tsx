import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import { IMAGE_IMPORT_ENABLED } from '../src/ui/features';
import type { ImageTools } from '../src/ui/imageTools';

const store = () => createEditorStore({ measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) });
const tools = (): ImageTools => ({ decode: vi.fn(async () => ({ width: 2, height: 2, data: new Uint8ClampedArray(16) })), ocr: () => null });
const png = () => new File(['x'], 'a.png', { type: 'image/png' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  localStorage.clear();
});
afterEach(cleanup);

describe('image import switched off (production)', () => {
  it('is on by default while developing and testing, and the flag is a plain boolean', () => {
    expect(typeof IMAGE_IMPORT_ENABLED).toBe('boolean');
    expect(IMAGE_IMPORT_ENABLED).toBe(true);
  });

  it('leaves no way in: no menu entry, no file field, no help line', async () => {
    render(<App store={store()} imageTools={tools()} imageImport={false} />);
    await userEvent.click(screen.getByRole('button', { name: /menu/i }));
    expect(screen.queryByRole('menuitem', { name: /Importar imagem/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Importar imagem')).not.toBeInTheDocument();
    expect(screen.queryByText(/arraste uma imagem para a tela/)).not.toBeInTheDocument();
  });

  it('dropping an image never starts the analysis: no import hint, and the picture just goes on the board', async () => {
    const t = tools();
    const s = store();
    render(<App store={s} imageTools={t} imageImport={false} pictureTools={{ load: async () => ({ src: 'data:image/png;base64,AAAA', width: 20, height: 20 }) }} />);
    fireEvent.dragEnter(document.body, { dataTransfer: { files: [png()], types: ['Files'] } });
    expect(screen.queryByText('Solte a imagem para importar')).not.toBeInTheDocument();
    fireEvent.drop(document.body, { dataTransfer: { files: [png()], types: ['Files'] } });
    await waitFor(() => expect(s.getState().elements).toHaveLength(1));
    expect(s.getState().elements[0]!.type).toBe('image');
    expect(t.decode).not.toHaveBeenCalled();
  });

  it('pasting a picture never starts the analysis; Ctrl+V with no picture keeps pasting copied elements', () => {
    const s = store();
    const t = tools();
    render(<App store={s} imageTools={t} imageImport={false} />);
    s.setElements([{ ...createElement('rectangle', 0, 0), id: 'a', width: 50, height: 50 } as SceneElement]);
    act(() => s.select(['a']));
    s.copy();
    fireEvent.paste(document.body, { clipboardData: { files: [], types: [] } });
    expect(s.getState().elements).toHaveLength(2); // the copied element, as before
    fireEvent.paste(document.body, { clipboardData: { files: [png()], types: ['Files'] } });
    expect(t.decode).not.toHaveBeenCalled();
  });

  it('the rest of the app is untouched: the board and its tools are still there', () => {
    render(<App store={store()} imageTools={tools()} imageImport={false} />);
    expect(screen.getByRole('toolbar', { name: 'Ferramentas' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Importar imagem' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('reference-image')).not.toBeInTheDocument();
  });
});
