import { isShape } from '../core/elements';
import type { EditorStore } from '../core/store';
import type { Tool } from '../core/types';
import { ALL_TOOLS } from './Toolbar';

/** Letter and digit keys of every tool, taken from the toolbar so the two cannot drift apart. */
const KEY_TO_TOOL: Record<string, Tool> = Object.fromEntries(
  ALL_TOOLS.flatMap((t) => [[t.key.toLowerCase(), t.tool], ...('digit' in t && t.digit ? [[t.digit, t.tool]] : [])]),
);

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
        // Leave an invisible mark on the system clipboard, so a later Ctrl+V knows the copied elements are the newest thing copied.
        if (store.getSelected().length > 0) void navigator.clipboard?.writeText('\u200b').catch(() => {});
        return true;
      // Ctrl+V is handled by the paste event (see useImageDrop): the clipboard may hold a picture.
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
  if (e.key === 'Enter' && !(target && ['BUTTON', 'SELECT', 'A'].includes(target.tagName))) {
    const only = store.getSelected();
    if (only.length === 1 && (isShape(only[0]!) || only[0]!.type === 'arrow' || only[0]!.type === 'line')) {
      store.editLabel(only[0]!.id);
      return true;
    }
  }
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
