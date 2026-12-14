import type { EditorState } from './store';

/**
 * Does the board need the formula renderer (MathJax, about 2 MB) right now? Only when a formula is on
 * the board, is being edited, or is about to be placed. Boards without formulas never download it.
 */
export function needsMath(state: Pick<EditorState, 'elements' | 'editing' | 'tool'>): boolean {
  return state.tool === 'formula' || state.editing?.kind === 'formula' || state.elements.some((e) => e.type === 'formula');
}
