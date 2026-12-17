import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeKind } from '../src/core/describe';
import { createElement } from '../src/core/elements';
import { ICONS, ICON_NAMES, isIconName } from '../src/core/iconLibrary';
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
afterEach(cleanup);

describe('brand icons', () => {
  it('Docker, Jira and GitHub are in the library, drawn filled', () => {
    for (const name of ['docker', 'jira', 'github']) {
      expect(isIconName(name)).toBe(true);
      expect(ICONS[name as keyof typeof ICONS].filled).toBe(true);
    }
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(23);
  });

  it('is drawn with a fill in the stroke colour and no outline', () => {
    const store = createEditorStore(deps);
    store.insertIcon('docker', [0, 0]);
    store.update([store.getState().elements[0]!.id], (e) => ({ ...e, strokeColor: '#1971c2' }));
    const { svg } = sceneToSvg(store.getState().elements);
    expect(svg).toMatch(/fill="#1971c2"/);
    expect(svg).toMatch(/stroke="none"/);
  });

  it('outline icons keep drawing as outlines', () => {
    const store = createEditorStore(deps);
    store.insertIcon('cloud', [0, 0]);
    expect(sceneToSvg(store.getState().elements).svg).toMatch(/fill="none"/);
  });

  it('is saved, reopened and described by name', () => {
    const store = createEditorStore(deps);
    store.insertIcon('github', [0, 0]);
    const back = parseScene(serializeScene(store.getState().elements))[0] as SceneElement;
    expect(back).toMatchObject({ type: 'icon', name: 'github' });
    expect(describeKind(back)).toBe('Ícone github');
  });

  it('is offered in the Ícones list, after the plain icons', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ícones' }));
    const menu = screen.getByRole('menu', { name: 'Ícones' });
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Jira' }));
    expect(store.getState().elements[0]).toMatchObject({ type: 'icon', name: 'jira' });
  });

  it('keeps the old rule: an unknown name drops the element', () => {
    const odd = { ...createElement('rectangle', 0, 0), id: 'c', type: 'icon', name: 'evilcorp', width: 64, height: 64 } as unknown as SceneElement;
    expect(parseScene(serializeScene([odd]))).toHaveLength(0);
  });
});
