import { useSyncExternalStore } from 'react';
import type { EditorState, EditorStore } from '../core/store';
import { isMathReady, onMathReady } from '../render/formula';

export function useEditorState(store: EditorStore): EditorState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** Becomes true when MathJax finishes loading, so formulas redraw. */
export function useMathReady(): boolean {
  return useSyncExternalStore(onMathReady, isMathReady);
}
