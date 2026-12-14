import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReferenceStore, createMemoryStorage, type ReferenceImage } from '../src/core/reference';

const image = (over: Partial<ReferenceImage> = {}): ReferenceImage => ({ blob: new Blob(['x'], { type: 'image/png' }), x: 10, y: 20, width: 300, height: 200, opacity: 0.5, visible: true, ...over });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ReferenceStore', () => {
  it('starts empty, holds an image, and tells its subscribers', () => {
    const store = new ReferenceStore(createMemoryStorage());
    const seen = vi.fn();
    store.subscribe(seen);
    expect(store.getState()).toBeNull();
    store.set(image());
    expect(store.getState()).toMatchObject({ x: 10, width: 300 });
    expect(seen).toHaveBeenCalled();
  });

  it('keeps opacity between 10% and 100%, and can hide and show the image', () => {
    const store = new ReferenceStore(createMemoryStorage());
    store.set(image());
    store.update({ opacity: 3 });
    expect(store.getState()!.opacity).toBe(1);
    store.update({ opacity: -1 });
    expect(store.getState()!.opacity).toBe(0.1);
    store.update({ visible: false });
    expect(store.getState()!.visible).toBe(false);
  });

  it('does nothing when there is no image to update', () => {
    const store = new ReferenceStore(createMemoryStorage());
    store.update({ opacity: 0.2 });
    expect(store.getState()).toBeNull();
  });

  it('saves for the open workspace shortly after a change, and not on every slider tick', async () => {
    const storage = createMemoryStorage();
    const save = vi.spyOn(storage, 'save');
    const store = new ReferenceStore(storage);
    await store.switchTo('a');
    store.set(image());
    store.update({ opacity: 0.4 });
    store.update({ opacity: 0.3 });
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
    expect((await storage.load('a'))!.opacity).toBe(0.3);
  });

  it('each workspace has its own image; switching saves the old one first and loads the new one', async () => {
    const storage = createMemoryStorage();
    const store = new ReferenceStore(storage);
    await store.switchTo('a');
    store.set(image({ x: 1 }));
    await store.switchTo('b');
    expect(store.getState()).toBeNull(); // b has none
    store.set(image({ x: 2 }));
    await store.switchTo('a');
    expect(store.getState()!.x).toBe(1);
    await store.switchTo('b');
    expect(store.getState()!.x).toBe(2);
  });

  it('ends on the last workspace asked for even if the loads finish out of order', async () => {
    const storage = createMemoryStorage();
    await storage.save('a', image({ x: 1 }));
    await storage.save('b', image({ x: 2 }));
    const slow = storage.load.bind(storage);
    storage.load = async (id) => {
      if (id === 'a') await new Promise((r) => setTimeout(r, 100));
      return slow(id);
    };
    const store = new ReferenceStore(storage);
    const first = store.switchTo('a');
    const second = store.switchTo('b');
    await vi.advanceTimersByTimeAsync(200);
    await Promise.all([first, second]);
    expect(store.getState()!.x).toBe(2);
  });

  it('an image set while the saved one is still loading is not replaced by it', async () => {
    const storage = createMemoryStorage();
    await storage.save('a', image({ x: 1 }));
    const slow = storage.load.bind(storage);
    storage.load = async (id) => {
      await new Promise((r) => setTimeout(r, 100));
      return slow(id);
    };
    const store = new ReferenceStore(storage);
    const loading = store.switchTo('a');
    store.set(image({ x: 99 })); // the user imports a picture right away
    await vi.advanceTimersByTimeAsync(200);
    await loading;
    expect(store.getState()!.x).toBe(99);
  });

  it('remove clears it here and in storage', async () => {
    const storage = createMemoryStorage();
    const store = new ReferenceStore(storage);
    await store.switchTo('a');
    store.set(image());
    await store.flush();
    await store.remove();
    expect(store.getState()).toBeNull();
    expect(await storage.load('a')).toBeNull();
  });

  it('a storage that fails does not break the board', async () => {
    const storage = createMemoryStorage();
    storage.save = async () => {
      throw new Error('quota');
    };
    const store = new ReferenceStore(storage);
    await store.switchTo('a');
    store.set(image());
    await expect(store.flush()).resolves.toBeUndefined();
    expect(store.getState()).not.toBeNull();
  });

  it('prune forgets images of workspaces that no longer exist', async () => {
    const storage = createMemoryStorage();
    await storage.save('a', image());
    await storage.save('gone', image());
    await new ReferenceStore(storage).prune(['a']);
    expect(await storage.load('gone')).toBeNull();
    expect(await storage.load('a')).not.toBeNull();
  });
});
