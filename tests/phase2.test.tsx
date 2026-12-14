import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { anchorOf, connectDots, hitTest } from '../src/core/geometry';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';
import { elementPaths } from '../src/render/shapes';

vi.mock('../src/render/formula', () => ({
  loadMathJax: () => Promise.resolve(),
  isMathReady: () => true,
  onMathReady: () => () => {},
  renderLatex: () => ({ viewBox: [0, -1000, 500, 2000], inner: '<g/>' }),
  measureFormula: () => ({ width: 10, height: 10 }),
}));
import { App } from '../src/ui/App';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const info = (x: number, y: number): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0 });
function drag(g: Gestures, a: [number, number], b: [number, number]) {
  g.down(info(...a));
  g.move(info((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  g.move(info(...b));
  g.up(info(...b));
}
const setup = () => {
  const store = createEditorStore(deps);
  return { store, g: new Gestures(store) };
};
const rect = (id: string, x: number, y: number, w = 100, h = 60) => ({ ...createElement('rectangle', x, y), id, width: w, height: h, roughness: 0 }) as SceneElement;
afterEach(cleanup);

describe('cylinder', () => {
  it('is drawn by dragging with its tool, and can hold a label', () => {
    const { store, g } = setup();
    store.setTool('cylinder');
    drag(g, [10, 10], [110, 150]);
    const el = store.getState().elements[0]!;
    expect(el).toMatchObject({ type: 'cylinder', x: 10, y: 10, width: 100, height: 140 });
    store.setLabel(el.id, 'InfluxDB');
    expect((store.getState().elements[0] as { label?: string }).label).toBe('InfluxDB');
  });

  it('has an outline, an extra curve for the top rim, and fills when it has a background', () => {
    const el = { ...createElement('cylinder', 0, 0), width: 100, height: 140, roughness: 0 } as SceneElement;
    expect(elementPaths(el).length).toBeGreaterThanOrEqual(2);
    expect(elementPaths({ ...el, backgroundColor: '#a5d8ff' }).some((p) => p.fill !== 'none')).toBe(true);
  });

  it('is hit on its outline, holds arrows, and survives saving', () => {
    const el = { ...createElement('cylinder', 0, 0), id: 'c', width: 100, height: 140 } as SceneElement;
    expect(hitTest(el, [0, 70], 2)).toBe(true);
    expect(hitTest(el, [50, 70], 2)).toBe(false);
    expect(parseScene(serializeScene([el]))[0]!.type).toBe('cylinder');
    const { store, g } = setup();
    store.setElements([el, rect('r', 300, 40)]);
    store.setTool('arrow');
    drag(g, [51, 70], [350, 70]);
    const arrow = store.getState().elements.find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding?.elementId).toBe('c');
  });
});

describe('frame', () => {
  it('is drawn dashed, rounded, see-through, and goes behind everything', () => {
    const { store, g } = setup();
    store.setElements([rect('r', 50, 50)]);
    store.setTool('frame');
    drag(g, [0, 0], [300, 200]);
    const [first, second] = store.getState().elements;
    expect(first).toMatchObject({ type: 'frame', strokeStyle: 'dashed', backgroundColor: 'transparent' });
    expect((first as { radius?: number }).radius).toBeGreaterThan(0);
    expect(second!.id).toBe('r');
  });

  it('its title sits along the top, not in the middle', () => {
    const frame = { ...createElement('frame', 0, 0), width: 300, height: 200, label: 'Nuvem' } as SceneElement;
    const [x, y] = anchorOf(frame);
    expect(x).toBe(150);
    expect(y).toBeLessThan(40);
  });

  it('dragging its border takes what is inside along, and leaves the rest', () => {
    const { store, g } = setup();
    const frame = { ...createElement('frame', 0, 0), id: 'f', width: 300, height: 200, roughness: 0 } as SceneElement;
    store.setElements([frame, rect('in', 50, 50), rect('out', 500, 50)]);
    drag(g, [150, 0], [170, 30]); // grab the top border
    const by = (id: string) => store.getState().elements.find((e) => e.id === id)!;
    expect([by('f').x, by('f').y]).toEqual([20, 30]);
    expect([by('in').x, by('in').y]).toEqual([70, 80]);
    expect([by('out').x, by('out').y]).toEqual([500, 50]);
    store.undo();
    expect([by('in').x, by('in').y]).toEqual([50, 50]);
  });

  it('survives saving', () => {
    const frame = { ...createElement('frame', 0, 0), width: 300, height: 200, label: 'Nó' } as SceneElement;
    expect(parseScene(serializeScene([frame]))[0]).toMatchObject({ type: 'frame', label: 'Nó' });
  });
});

describe('numbered badges', () => {
  it('count up from 1, centred where asked, as small filled circles', () => {
    const store = createEditorStore(deps);
    store.insertBadge([100, 100]);
    store.insertBadge([200, 100]);
    const [a, b] = store.getState().elements;
    expect(a).toMatchObject({ type: 'ellipse', width: 32, height: 32, x: 84, y: 84, label: '1' });
    expect(a!.backgroundColor).not.toBe('transparent');
    expect((b as { label?: string }).label).toBe('2');
    expect(store.getState().selectedIds).toEqual([b!.id]);
  });

  it('after deleting the last one, the next number is reused', () => {
    const store = createEditorStore(deps);
    store.insertBadge([0, 0]);
    store.insertBadge([50, 0]);
    store.deleteSelected();
    store.insertBadge([50, 0]);
    expect((store.getState().elements[1] as { label?: string }).label).toBe('2');
  });
});

describe('drawing an arrow from a selected shape', () => {
  it('shows four connection dots outside the sides', () => {
    const dots = connectDots(rect('a', 0, 0, 100, 60), 1);
    expect(dots.map((d) => d.side).sort()).toEqual(['bottom', 'left', 'right', 'top']);
    const right = dots.find((d) => d.side === 'right')!;
    expect(right.at[0]).toBeGreaterThan(100);
    expect(right.at[1]).toBe(30);
  });

  it('dragging from a dot makes an arrow stuck to that side, ending on another shape', () => {
    const { store, g } = setup();
    store.setElements([rect('a', 0, 0), rect('b', 300, 0)]);
    store.select(['a']);
    const dot = connectDots(store.getState().elements[0]!, 1).find((d) => d.side === 'right')!;
    drag(g, [dot.at[0], dot.at[1]], [350, 30]);
    const arrow = store.getState().elements.find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding).toEqual({ elementId: 'a', side: 'right' });
    expect(arrow.endBinding?.elementId).toBe('b');
    expect(store.getState().tool).toBe('select');
    expect(store.getState().selectedIds).toEqual([arrow.id]);
  });

  it('a plain click on a dot does not leave a stray arrow', () => {
    const { store, g } = setup();
    store.setElements([rect('a', 0, 0)]);
    store.select(['a']);
    const dot = connectDots(store.getState().elements[0]!, 1).find((d) => d.side === 'bottom')!;
    g.down(info(...dot.at));
    g.up(info(...dot.at));
    expect(store.getState().elements).toHaveLength(1);
  });

  it('the dots are not offered for text or while several things are selected', () => {
    const { store, g } = setup();
    store.setElements([rect('a', 0, 0), rect('b', 300, 0)]);
    store.select(['a', 'b']);
    g.down(info(110, 30));
    g.up(info(110, 30));
    expect(store.getState().elements).toHaveLength(2);
  });
});

describe('toolbar', () => {
  it('has Moldura, Cilindro and Numeração in the extra menu / icons', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    await userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Moldura/ })).toBeInTheDocument();
    await userEvent.click(within(menu).getByRole('menuitem', { name: /Cilindro/ }));
    expect(store.getState().tool).toBe('cylinder');
    await userEvent.click(screen.getByRole('button', { name: 'Mais ferramentas' }));
    await userEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /Numeração/ }));
    expect(store.getState().elements[0]).toMatchObject({ type: 'ellipse', label: '1' });
  });
});
