import type { EditorStore } from '../core/store';
import type { Tool } from '../core/types';

const KEY_TO_TOOL: Record<string, Tool> = {
  v: 'select', '1': 'select',
  h: 'hand', '2': 'hand',
  r: 'rectangle', '3': 'rectangle',
  d: 'diamond', '4': 'diamond',
  o: 'ellipse', '5': 'ellipse',
  a: 'arrow', '6': 'arrow',
  l: 'line', '7': 'line',
  c: 'elbow',
  p: 'freedraw', '8': 'freedraw',
  t: 'text', '9': 'text',
  f: 'formula',
  e: 'eraser', '0': 'eraser',
};

export interface ShortcutActions {
  save: () => void;
  open: () => void;
}

/** Handles one keydown. Returns true when the key was a shortcut (so the caller prevents default). */
export function handleShortcut(e: KeyboardEvent, store: EditorStore, actions: ShortcutActions): boolean {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return false;
  if (store.getState().editing) return false;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (mod) {
    switch (key) {
      case 'z':
        e.shiftKey ? store.redo() : store.undo();
        return true;
      case 'y':
        store.redo();
        return true;
      case 'a':
        store.selectAll();
        return true;
      case 'c':
        store.copy();
        return true;
      case 'v':
        store.paste();
        return true;
      case 'd':
        store.duplicateSelected();
        return true;
      case 's':
        actions.save();
        return true;
      case 'o':
        actions.open();
        return true;
      case '=':
      case '+':
        store.zoom(1.2, [window.innerWidth / 2, window.innerHeight / 2]);
        return true;
      case '-':
        store.zoom(1 / 1.2, [window.innerWidth / 2, window.innerHeight / 2]);
        return true;
      case '0':
        store.resetView();
        return true;
    }
    return false;
  }

  if (e.altKey && e.code === 'KeyR') {
    store.rotateSelected(Math.PI / 2);
    return true;
  }
  if (e.altKey) return false;
  const step = e.shiftKey ? 10 : 1;
  switch (e.key) {
    case 'Delete':
    case 'Backspace':
      store.deleteSelected();
      return true;
    case 'Escape':
      store.select([]);
      store.setTool('select');
      return true;
    case 'ArrowLeft':
      store.nudge(-step, 0);
      return true;
    case 'ArrowRight':
      store.nudge(step, 0);
      return true;
    case 'ArrowUp':
      store.nudge(0, -step);
      return true;
    case 'ArrowDown':
      store.nudge(0, step);
      return true;
    case ']':
      store.reorder('forward');
      return true;
    case '[':
      store.reorder('backward');
      return true;
    case '}':
      store.reorder('front');
      return true;
    case '{':
      store.reorder('back');
      return true;
  }
  if (key === 'q') {
    store.toggleToolLock();
    return true;
  }
  const tool = KEY_TO_TOOL[key];
  if (tool) {
    store.setTool(tool);
    return true;
  }
  return false;
}
