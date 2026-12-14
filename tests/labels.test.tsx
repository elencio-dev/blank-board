import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { anchorOf } from '../src/core/geometry';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { describeKind } from '../src/core/describe';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';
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
const box = (over: Record<string, unknown> = {}) => ({ ...createElement('rectangle', 100, 100), id: 'r', width: 200, height: 100, roughness: 0, ...over }) as SceneElement;
const arrow = (over: Record<string, unknown> = {}) => ({ ...createElement('arrow', 0, 0), id: 'ar', points: [[0, 0], [200, 0]], width: 200, height: 0, roughness: 0, ...over }) as LinearElement;
afterEach(cleanup);

const info = (x: number, y: number): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0 });

describe('where a label sits', () => {
  it('in a shape: its centre', () => {
    expect(anchorOf(box())).toEqual([200, 150]);
  });
  it('on a straight arrow: the middle of its length', () => {
    expect(anchorOf(arrow({ x: 10, y: 20 }))).toEqual([110, 20]);
  });
  it('on a bent polyline: halfway along its length', () => {
    const el = arrow({ x: 0, y: 0, points: [[0, 0], [100, 0], [100, 100]], width: 100, height: 100 });
    expect(anchorOf(el)).toEqual([100, 0]);
  });
  it('on a curved arrow: on the curve, not the chord', () => {
    const [x, y] = anchorOf(arrow({ curve: 0.5 }));
    expect(x).toBeCloseTo(100);
    expect(Math.abs(y)).toBeGreaterThan(10);
  });
});

describe('label data', () => {
  it('setLabel writes, trims and clears; one undo each', () => {
    const store = createEditorStore(deps);
    store.setElements([box()]);
    store.setLabel('r', '  Gateway  ');
    expect((store.getState().elements[0] as { label?: string }).label).toBe('Gateway');
    store.setLabel('r', '   ');
    expect(store.getState().elements[0]).not.toHaveProperty('label');
    store.undo();
    expect((store.getState().elements[0] as { label?: string }).label).toBe('Gateway');
  });

  it('only shapes and arrows take labels', () => {
    const store = createEditorStore(deps);
    const text = { ...createElement('text', 0, 0), id: 't', text: 'x', fontSize: 20 } as SceneElement;
    store.setElements([text]);
    const before = store.getState().elements;
    store.setLabel('t', 'nope');
    expect(store.getState().elements).toBe(before);
  });

  it('survives save and reopen, is cut at 300 characters, and is dropped where it makes no sense', () => {
    expect((parseScene(serializeScene([box({ label: 'ASC' })]))[0] as { label?: string }).label).toBe('ASC');
    expect(((parseScene(serializeScene([box({ label: 'x'.repeat(900) })]))[0] as { label?: string }).label ?? '').length).toBe(300);
    const text = { ...createElement('text', 0, 0), text: 'x', fontSize: 20, label: 'bad' } as unknown as SceneElement;
    expect(parseScene(serializeScene([text]))[0]).not.toHaveProperty('label');
    const bad = JSON.parse(serializeScene([box({ label: 'a' })]));
    bad.elements[0].label = 42;
    expect(parseScene(JSON.stringify(bad))[0]).not.toHaveProperty('label');
  });

  it('shows in the description for screen readers', () => {
    expect(describeKind(box({ label: 'Gateway de borda' }))).toContain('Gateway de borda');
  });
});

describe('label drawing', () => {
  const svg = (el: SceneElement) => sceneToSvg([el]).svg;
  it('is drawn in the middle of a shape, one line per row, in the stroke colour', () => {
    const out = svg(box({ label: 'Linha 1\nLinha 2', strokeColor: '#e03131' }));
    expect(out).toContain('Linha 1');
    expect(out).toContain('Linha 2');
    expect(out).toMatch(/text-anchor="middle"/);
    expect(out).toContain('#e03131');
  });
  it('on an arrow gets a halo so the line does not strike through it', () => {
    const out = svg(arrow({ label: 'ESP-NOW' }));
    expect(out).toContain('ESP-NOW');
    expect(out).toMatch(/paint-order/);
  });
  it('an element without a label draws no label text', () => {
    expect(svg(box())).not.toMatch(/<text/);
  });
  it('is escaped, never read as markup', () => {
    const out = svg(box({ label: '<img src=x onerror=alert(1)>' }));
    expect(out).not.toContain('<img');
  });
});

describe('editing a label', () => {
  it('double-clicking inside a transparent rectangle opens its label editor', () => {
    const store = createEditorStore(deps);
    const gestures = new Gestures(store);
    store.setElements([box()]);
    gestures.doubleClick(info(200, 150));
    expect(store.getState().editing).toMatchObject({ kind: 'label', id: 'r', text: '' });
  });

  it('double-clicking an arrow opens its label editor, with the current label', () => {
    const store = createEditorStore(deps);
    const gestures = new Gestures(store);
    store.setElements([arrow({ label: 'ESP-NOW' })]);
    gestures.doubleClick(info(100, 1));
    expect(store.getState().editing).toMatchObject({ kind: 'label', id: 'ar', text: 'ESP-NOW' });
  });

  it('double-clicking a text still edits the text', () => {
    const store = createEditorStore(deps);
    const gestures = new Gestures(store);
    store.setElements([{ ...createElement('text', 0, 0), id: 't', text: 'x', fontSize: 20, width: 20, height: 20 } as SceneElement]);
    gestures.doubleClick(info(2, 2));
    expect(store.getState().editing).toMatchObject({ kind: 'text', id: 't' });
  });

  it('Enter on a selected shape opens the editor; committing sets the label', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    act(() => {
      store.setElements([box()]);
      store.select(['r']);
    });
    await userEvent.keyboard('{Enter}');
    const field = await screen.findByLabelText('Texto da forma');
    await userEvent.type(field, 'ASC');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect((store.getState().elements[0] as { label?: string }).label).toBe('ASC');
    expect(store.getState().editing).toBeNull();
  });

  it('Escape in the editor keeps what was typed (same as text)', async () => {
    const store = createEditorStore(deps);
    render(<App store={store} />);
    act(() => {
      store.setElements([arrow()]);
      store.startEdit({ kind: 'label', id: 'ar', x: 100, y: 0, text: '' });
    });
    await userEvent.type(await screen.findByLabelText('Texto da seta'), 'oi');
    await userEvent.keyboard('{Escape}');
    expect((store.getState().elements[0] as { label?: string }).label).toBe('oi');
  });
});
