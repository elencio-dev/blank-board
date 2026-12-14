import { normalizeUrl, type Link } from './links';
import { parseScene, serializeScene } from './serialize';
import type { SceneElement } from './types';
import { DEFAULT_NAME, type Workspace, type WorkspaceData } from './workspaces';

const KEY = 'quadro-com-formulas:v1';
const KEY_V2 = 'quadro-com-formulas:v2';

interface Saved {
  elements: SceneElement[];
  theme: 'light' | 'dark';
}

export interface SavedWorkspaces extends WorkspaceData {
  theme: 'light' | 'dark';
}

function safeScene(scene: unknown): SceneElement[] {
  try {
    return parseScene(typeof scene === 'string' ? scene : '');
  } catch {
    return [];
  }
}

function safeLinks(value: unknown): Link[] {
  if (!Array.isArray(value)) return [];
  const links: Link[] = [];
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue;
    const l = raw as Record<string, unknown>;
    const url = typeof l.url === 'string' ? normalizeUrl(l.url) : null;
    if (typeof l.id !== 'string' || !url) continue;
    links.push({ id: l.id, url, title: typeof l.title === 'string' && l.title ? l.title : url, note: typeof l.note === 'string' ? l.note : '' });
  }
  return links;
}

/** All workspaces, from the current format or (once) from the old single-board save. */
export function loadWorkspaceData(storage: Pick<Storage, 'getItem'> = localStorage): SavedWorkspaces | null {
  try {
    const raw = storage.getItem(KEY_V2);
    if (raw) {
      const data = JSON.parse(raw) as { theme?: string; activeId?: string; workspaces?: unknown };
      const workspaces: Workspace[] = [];
      for (const w of Array.isArray(data.workspaces) ? data.workspaces : []) {
        if (typeof w !== 'object' || w === null || typeof w.id !== 'string') continue;
        workspaces.push({ id: w.id, name: typeof w.name === 'string' && w.name.trim() ? w.name : DEFAULT_NAME, elements: safeScene(w.scene), links: safeLinks(w.links) });
      }
      if (workspaces.length === 0) return null;
      const activeId = workspaces.some((w) => w.id === data.activeId) ? data.activeId! : workspaces[0]!.id;
      return { workspaces, activeId, theme: data.theme === 'dark' ? 'dark' : 'light' };
    }
  } catch {
    return null;
  }
  const old = loadSaved(storage);
  if (!old) return null;
  return { workspaces: [{ id: 'w1', name: DEFAULT_NAME, elements: old.elements, links: [] }], activeId: 'w1', theme: old.theme };
}

export function saveWorkspaceData(data: WorkspaceData, theme: 'light' | 'dark', storage: Pick<Storage, 'setItem'> = localStorage): boolean {
  try {
    storage.setItem(
      KEY_V2,
      JSON.stringify({
        theme,
        activeId: data.activeId,
        workspaces: data.workspaces.map((w) => ({ id: w.id, name: w.name, scene: serializeScene(w.elements), links: w.links })),
      }),
    );
    return true;
  } catch {
    // Storage may be full or blocked: everything still works, it just is not remembered.
    return false;
  }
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
