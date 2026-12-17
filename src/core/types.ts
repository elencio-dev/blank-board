import type { IconName } from './iconLibrary';

export type Point = readonly [number, number];

export type Tool =
  | 'select'
  | 'hand'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'cylinder'
  | 'frame'
  | 'arrow'
  | 'line'
  | 'elbow'
  | 'curve'
  | 'freedraw'
  | 'text'
  | 'formula'
  | 'eraser';

export type Side = 'top' | 'right' | 'bottom' | 'left';

/** An arrow end stuck to one side of another element, at `ratio` along it (0 to 1; absent: the middle). */
export interface Binding {
  elementId: string;
  side: Side;
  ratio?: number;
}

export type Roughness = 0 | 1 | 2;

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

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
  /** Shapes and arrows with a label: the colour of the text (absent: the stroke colour). */
  labelColor?: string;
  /** Text, labels: the plain sans-serif font. Absent means the hand-written one. */
  font?: 'sans';
  /** Shapes and arrows with a label: its font size. Absent means the default. */
  labelSize?: number;
  /** Dashed or dotted outline. Absent means solid. */
  strokeStyle?: 'dashed' | 'dotted';
  /** Clockwise rotation in radians around the centre of the box. Absent means 0. */
  angle?: number;
}

export interface ShapeElement extends Common {
  type: 'rectangle' | 'diamond' | 'ellipse' | 'cylinder' | 'frame';
  /** Text shown in the middle of the shape. */
  label?: string;
  /** Rectangles only: how round the corners are, in scene units. Absent or 0: square corners. */
  radius?: number;
}

/** Points are relative to (x, y). width/height always mirror the points' bounding box. */
export interface LinearElement extends Common {
  type: 'line' | 'arrow' | 'freedraw';
  points: Point[];
  /** An arrow whose segments are all horizontal or vertical (right-angle turns). */
  elbow?: boolean;
  /**
   * Arrows and lines with two points: how far the curve bulges sideways, as a share of the length
   * (positive: to the right of the direction of travel on screen). Absent or 0: straight.
   */
  curve?: number;
  /** Where the middle segment of an elbow arrow sits between start (0) and end (1). */
  bend?: number;
  /** Arrows and lines: text shown on the stroke. */
  label?: string;
  /** Where along the stroke the text sits, as a share of its length (0.1–0.9). Absent: halfway. */
  labelAt?: number;
  /** Arrows only: a solid triangle tip instead of the open one. Absent means open. */
  tip?: 'filled';
  /** Arrows only: where the arrowheads are. Absent means one at the end. */
  heads?: 'start' | 'both' | 'none';
  /** Arrows only: the shapes the ends are attached to. They follow when the shapes move. */
  startBinding?: Binding | null;
  endBinding?: Binding | null;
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

/** A picture, kept in the file as a data URL (PNG, JPEG, WebP or GIF only). */
export interface ImageElement extends Common {
  type: 'image';
  src: string;
}

/** One of the built-in icons (see iconLibrary). */
export interface IconElement extends Common {
  type: 'icon';
  name: IconName;
}

export type SceneElement = ShapeElement | LinearElement | TextElement | FormulaElement | ImageElement | IconElement;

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
  strokeStyle: StrokeStyle;
  /** Not kept as a default for new shapes: only applied to what is selected. */
  labelColor?: string | null;
  font: 'hand' | 'sans';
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
