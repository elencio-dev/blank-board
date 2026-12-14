import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveWorkspaceData } from '../src/core/persist';
import { createEditorStore } from '../src/core/store';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('autosave when the browser storage is full', () => {
  it('saveWorkspaceData says whether it saved', () => {
    const data = { activeId: 'a', workspaces: [{ id: 'a', name: 'A', elements: [], links: [] }] };
    expect(saveWorkspaceData(data, 'light', { setItem: () => {} })).toBe(true);
    expect(
      saveWorkspaceData(data, 'light', {
        setItem: () => {
          throw new DOMException('full', 'QuotaExceededError');
        },
      }),
    ).toBe(false);
  });

  it('the app warns once that the board is not being remembered, and keeps working', async () => {
    vi.useFakeTimers();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const store = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) });
    render(<App store={store} />);
    act(() => store.insertIcon('cloud', [0, 0]));
    await act(async () => void vi.advanceTimersByTime(500));
    expect(screen.getByText(/não coube no armazenamento do navegador/i)).toBeInTheDocument();
    act(() => store.insertIcon('lock', [100, 0]));
    await act(async () => void vi.advanceTimersByTime(500));
    expect(screen.getAllByText(/não coube no armazenamento do navegador/i)).toHaveLength(1);
    expect(store.getState().elements).toHaveLength(2);
  });
});
