import type { Bounds, SceneElement } from '../types';

/** One thing the recogniser proposes to add to the board. Nothing is added until the user accepts it. */
export interface Suggestion {
  /** Same as `element.id`, so arrows can point at the shapes they attach to. */
  id: string;
  element: SceneElement;
  /** 0..1 */
  confidence: number;
  /** Where it came from, in scene units: lets the UI highlight the spot on the reference image. */
  source: Bounds;
  /** Plain-language evidence ("contorno 96% completo", "ponta de seta no fim"). */
  reasons: string[];
  /** Ids of the suggestions this one refers to (an arrow's shapes). */
  dependsOn: string[];
  /** Other kinds it could be (an ellipse that may be a rounded rectangle; a text that may be a formula). */
  alternatives?: SceneElement['type'][];
}

export interface Recognition {
  suggestions: Suggestion[];
  /** Where the reference image goes, in scene units. */
  background: Bounds;
  warnings: string[];
}
