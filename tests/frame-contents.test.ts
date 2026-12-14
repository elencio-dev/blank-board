import { describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { createEditorStore } from '../src/core/store';
import type { SceneElement } from '../src/core/types';

const deps = { measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) };
const frame = { ...createElement('frame', 0, 0), id: 'f', width: 300, height: 200 } as SceneElement;
const inside = { ...createElement('rectangle', 50, 50), id: 'in', width: 60, height: 40 } as SceneElement;
const outside = { ...createElement('rectangle', 500, 50), id: 'out', width: 60, height: 40 } as SceneElement;
const setup = () => {
  const store = createEditorStore(deps);
  store.setElements([frame, inside, outside]);
  store.select(['f']);
  return store;
};

describe('a frame and what is inside it', () => {
  it('duplicating the frame duplicates its contents, and the new frame stays behind them', () => {
    const store = setup();
    store.duplicateSelected();
    const list = store.getState().elements;
    expect(list).toHaveLength(5);
    expect(list.filter((e) => e.type === 'frame')).toHaveLength(2);
    // every frame sits before every non-frame
    const lastFrame = Math.max(...list.map((e, i) => (e.type === 'frame' ? i : -1)));
    const firstOther = Math.min(...list.map((e, i) => (e.type !== 'frame' ? i : 99)));
    expect(lastFrame).toBeLessThan(firstOther);
    expect(store.getState().selectedIds).toHaveLength(2); // the new frame and its copy of the rectangle
    expect(list.find((e) => e.id === 'out')).toBe(outside);
  });

  it('copy and paste do the same', () => {
    const store = setup();
    store.copy();
    store.paste();
    expect(store.getState().elements).toHaveLength(5);
  });

  it('an arrow key moves the frame and its contents together, as one undo', () => {
    const store = setup();
    store.nudge(10, 0);
    const by = (id: string) => store.getState().elements.find((e) => e.id === id)!;
    expect([by('f').x, by('in').x, by('out').x]).toEqual([10, 60, 500]);
    store.undo();
    expect([by('f').x, by('in').x]).toEqual([0, 50]);
  });

  it('deleting a frame keeps what was inside it', () => {
    const store = setup();
    store.deleteSelected();
    expect(store.getState().elements.map((e) => e.id)).toEqual(['in', 'out']);
  });

  it('a rectangle selected on its own is copied alone', () => {
    const store = setup();
    store.select(['in']);
    store.duplicateSelected();
    expect(store.getState().elements).toHaveLength(4);
  });
});
