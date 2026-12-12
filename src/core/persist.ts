import { parseScene, serializeScene } from './serialize';
import type { SceneElement } from './types';

const KEY = 'quadro-com-formulas:v1';

interface Saved {
  elements: SceneElement[];
  theme: 'light' | 'dark';
}

export function loadSaved(storage: Pick<Storage, 'getItem'> = localStorage): Saved | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { scene?: string; theme?: string };
    return { elements: parseScene(data.scene ?? ''), theme: data.theme === 'dark' ? 'dark' : 'light' };
  } catch {
    return null;
  }
}

export function save(elements: readonly SceneElement[], theme: 'light' | 'dark', storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify({ scene: serializeScene(elements), theme }));
  } catch {
    // Storage may be full or blocked (private mode): the board still works, it just is not remembered.
  }
}
