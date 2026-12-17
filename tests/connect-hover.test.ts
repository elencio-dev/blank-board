import { describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { connectDots } from '../src/core/geometry';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { createEditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const info = (x: number, y: number): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0 });
function drag(g: Gestures, a: [number, number], b: [number, number]) {
  g.down(info(...a));
  g.move(info((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  g.move(info(...b));
  g.up(info(...b));
}
const rect = (id: string, x: number, y: number) => ({ ...createElement('rectangle', x, y), id, width: 100, height: 60, roughness: 0 }) as SceneElement;
const text = (id: string, x: number, y: number) => ({ ...createElement('text', x, y), id, text: 'abc', fontSize: 20, width: 60, height: 25 }) as SceneElement;
const setup = (els: SceneElement[]) => {
  const store = createEditorStore(deps);
  store.setElements(els);
  return { store, g: new Gestures(store) };
};
const dot = (el: SceneElement, side: string) => connectDots(el, 1).find((d) => d.side === side)!.at;

describe('every shape starts arrows by itself', () => {
  it.each([['text'], ['image'], ['icon']])('a selected %s has its dots too', (kind) => {
    const el = kind === 'text' ? text('t', 0, 0) : ({ ...createElement('rectangle', 0, 0), id: 't', type: kind, ...(kind === 'image' ? { src: 'data:image/png;base64,AAAA' } : { name: 'cloud' }), width: 64, height: 64 } as unknown as SceneElement);
    const { store, g } = setup([el, rect('b', 400, 0)]);
    store.select(['t']);
    drag(g, dot(el, 'right') as [number, number], [450, 30]);
    const arrow = store.getState().elements.find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding).toMatchObject({ elementId: 't', side: 'right' });
    expect(arrow.endBinding?.elementId).toBe('b');
  });

  it('a shape under the pointer shows its dots without being selected, and they work', () => {
    const a = rect('a', 0, 0);
    const { store, g } = setup([a, rect('b', 400, 0)]);
    g.move(info(50, 30));
    expect(store.getState().hoverId).toBe('a');
    const right = dot(a, 'right') as [number, number];
    g.move(info(right[0] - 5, right[1])); // on the way to the dot, still over the shape's reach
    g.move(info(...right));
    expect(store.getState().hoverId).toBe('a');
    drag(g, right, [450, 30]);
    const arrow = store.getState().elements.find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding).toMatchObject({ elementId: 'a', side: 'right' });
    expect(arrow.endBinding?.elementId).toBe('b');
  });

  it('far from any shape, nothing is hovered', () => {
    const { store, g } = setup([rect('a', 0, 0)]);
    g.move(info(50, 30));
    g.move(info(600, 600));
    expect(store.getState().hoverId).toBeNull();
  });

  it('hover only happens with the Selecionar tool', () => {
    const { store, g } = setup([rect('a', 0, 0)]);
    store.setTool('rectangle');
    g.move(info(50, 30));
    expect(store.getState().hoverId).toBeNull();
  });

  it('a click on a dot of a hovered shape leaves no stray arrow', () => {
    const a = rect('a', 0, 0);
    const { store, g } = setup([a]);
    g.move(info(50, 30));
    const p = dot(a, 'bottom') as [number, number];
    g.down(info(...p));
    g.up(info(...p));
    expect(store.getState().elements).toHaveLength(1);
  });

  it('a frame is only a container: no dots', () => {
    const frame = { ...createElement('frame', 0, 0), id: 'f', width: 300, height: 200 } as SceneElement;
    const { store, g } = setup([frame]);
    store.select(['f']);
    const start = store.getState().elements.length;
    drag(g, dot(frame, 'right') as [number, number], [500, 100]);
    expect(store.getState().elements.filter((e) => e.type === 'arrow')).toHaveLength(0);
    expect(store.getState().elements.length).toBe(start);
  });
});
