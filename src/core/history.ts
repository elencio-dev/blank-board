import type { SceneElement } from './types';

type Snapshot = readonly SceneElement[];

const LIMIT = 200;

export interface History {
  past: Snapshot[];
  future: Snapshot[];
}

export const emptyHistory = (): History => ({ past: [], future: [] });

/** Remember `before` as an undo point. Any redo path is dropped. */
export function record(history: History, before: Snapshot): History {
  return { past: [...history.past, before].slice(-LIMIT), future: [] };
}

export function undo(history: History, current: Snapshot): { history: History; elements: Snapshot } | null {
  const previous = history.past[history.past.length - 1];
  if (!previous) return null;
  return { elements: previous, history: { past: history.past.slice(0, -1), future: [...history.future, current] } };
}

export function redo(history: History, current: Snapshot): { history: History; elements: Snapshot } | null {
  const next = history.future[history.future.length - 1];
  if (!next) return null;
  return { elements: next, history: { past: [...history.past, current], future: history.future.slice(0, -1) } };
}
