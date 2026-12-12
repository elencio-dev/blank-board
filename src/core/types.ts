export type Point = readonly [number, number];

export type Tool =
  | 'select'
  | 'hand'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'elbow'
  | 'freedraw'
  | 'text'
  | 'formula'
  | 'eraser';

export type Roughness = 0 | 1 | 2;

interface Common {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: number;
  roughness: Roughness;
  /** 0–100 */
  opacity: number;
  /** Keeps the hand-drawn wobble stable between renders. */
  seed: number;
}

export interface ShapeElement extends Common {
  type: 'rectangle' | 'diamond' | 'ellipse';
}

/** Points are relative to (x, y). width/height always mirror the points' bounding box. */
export interface LinearElement extends Common {
  type: 'line' | 'arrow' | 'freedraw';
  points: Point[];
  /** An arrow whose segments are all horizontal or vertical (right-angle turns). */
  elbow?: boolean;
}

export interface TextElement extends Common {
  type: 'text';
  text: string;
  fontSize: number;
}

export interface FormulaElement extends Common {
  type: 'formula';
  /** LaTeX source, rendered with MathJax. */
  latex: string;
  fontSize: number;
}

export type SceneElement = ShapeElement | LinearElement | TextElement | FormulaElement;

export interface Camera {
  /** Scene coordinate shown at the top-left corner of the viewport. */
  x: number;
  y: number;
  zoom: number;
}

export interface Style {
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: number;
  roughness: Roughness;
  opacity: number;
  fontSize: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type HandleName = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
