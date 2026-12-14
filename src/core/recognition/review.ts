import type { Binding, LinearElement, SceneElement } from '../types';
import type { Suggestion } from './types';

/**
 * The elements to put on the board for the chosen suggestions, in their original order. An arrow keeps
 * its attachment to a shape only if that shape is being added too (or is already on the board).
 */
export function elementsToApply(suggestions: readonly Suggestion[], chosen: ReadonlySet<string>, existing: readonly SceneElement[]): SceneElement[] {
  const present = new Set([...existing.map((e) => e.id), ...chosen]);
  const keep = (b: Binding | null | undefined): Binding | null => (b && present.has(b.elementId) ? b : null);
  return suggestions
    .filter((s) => chosen.has(s.id))
    .map((s) => {
      const el = s.element;
      if (el.type !== 'arrow') return el;
      const arrow: LinearElement = { ...el, startBinding: keep(el.startBinding), endBinding: keep(el.endBinding) };
      return arrow;
    });
}

/** The same suggestion as another kind: a shape as one of its alternatives, a text as a formula. */
export function changeKind(s: Suggestion, kind: SceneElement['type']): Suggestion {
  const el = s.element;
  if (kind === el.type) return s;
  if (el.type === 'text' && kind === 'formula') return { ...s, element: { ...el, type: 'formula', latex: el.text, text: undefined } as unknown as SceneElement, alternatives: ['text'] };
  if (el.type === 'formula' && kind === 'text') return { ...s, element: { ...el, type: 'text', text: el.latex, latex: undefined } as unknown as SceneElement, alternatives: ['formula'] };
  if ((el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'diamond') && (kind === 'rectangle' || kind === 'ellipse' || kind === 'diamond')) {
    const others = [...new Set([el.type, ...(s.alternatives ?? [])])].filter((t) => t !== kind);
    return { ...s, element: { ...el, type: kind }, alternatives: others };
  }
  return s;
}

/** A text (or formula) suggestion with its content corrected. */
export function editText(s: Suggestion, text: string): Suggestion {
  const el = s.element;
  if (el.type === 'text') return { ...s, element: { ...el, text } };
  if (el.type === 'formula') return { ...s, element: { ...el, latex: text } };
  return s;
}
