import { MAX_CURVE } from './geometry';
import { isShape } from './elements';
import { isIconName } from './iconLibrary';

export const MAX_LABEL = 300;

import type { Binding, SceneElement, Side } from './types';

export const FILE_TYPE = 'quadro-com-formulas';
export const FILE_VERSION = 1;

export interface SceneFile {
  type: typeof FILE_TYPE;
  version: number;
  elements: SceneElement[];
}

export function serializeScene(elements: readonly SceneElement[]): string {
  const file: SceneFile = { type: FILE_TYPE, version: FILE_VERSION, elements: [...elements] };
  return JSON.stringify(file, null, 2);
}

const DEFAULT_STROKE = '#1e1e1e';
const DEFAULT_FILL = 'transparent';
const SIDES = new Set(['top', 'right', 'bottom', 'left']);
// Plain colours only: hex, a colour name, rgb()/hsl(). Anything else (url(), quotes, ...) is replaced.
const SAFE_COLOR = /^(?:transparent|#[0-9a-f]{3,8}|[a-z]{3,20}|(?:rgb|hsl)a?\([\d\s.,%/-]{1,40}\))$/i;

function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && SAFE_COLOR.test(value) ? value : fallback;
}

function safeBinding(value: unknown): Binding | null {
  if (typeof value !== 'object' || value === null) return null;
  const b = value as Record<string, unknown>;
  if (typeof b.elementId !== 'string' || typeof b.side !== 'string' || !SIDES.has(b.side)) return null;
  const out: Binding = { elementId: b.elementId, side: b.side as Side };
  if (isNumber(b.ratio) && b.ratio !== 0.5) out.ratio = Math.min(1, Math.max(0, b.ratio));
  return out;
}

const TYPES = new Set(['rectangle', 'diamond', 'ellipse', 'cylinder', 'frame', 'line', 'arrow', 'freedraw', 'text', 'formula', 'image', 'icon']);

/** Only these picture formats, only as base64 data (never a link, never SVG, which can carry scripts), and not huge. */
export const MAX_IMAGE_CHARS = 4_000_000;
const IMAGE_SRC = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isElement(value: unknown): value is SceneElement {
  if (typeof value !== 'object' || value === null) return false;
  const el = value as Record<string, unknown>;
  if (typeof el.id !== 'string' || typeof el.type !== 'string' || !TYPES.has(el.type)) return false;
  if (![el.x, el.y, el.width, el.height, el.strokeWidth, el.opacity, el.seed].every(isNumber)) return false;
  if (el.angle !== undefined && !isNumber(el.angle)) return false;
  if (typeof el.strokeColor !== 'string' || typeof el.backgroundColor !== 'string') return false;
  if (el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') {
    return (
      Array.isArray(el.points) &&
      el.points.length > 0 &&
      el.points.every((p) => Array.isArray(p) && p.length === 2 && isNumber(p[0]) && isNumber(p[1]))
    );
  }
  if (el.type === 'text') return typeof el.text === 'string' && isNumber(el.fontSize);
  if (el.type === 'formula') return typeof el.latex === 'string' && isNumber(el.fontSize);
  if (el.type === 'image') return typeof el.src === 'string' && el.src.length <= MAX_IMAGE_CHARS && IMAGE_SRC.test(el.src);
  if (el.type === 'icon') return isIconName(el.name);
  return true;
}

/** Parses a saved scene. Throws a readable error when the file is not one of ours. */
export function parseScene(json: string): SceneElement[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('O arquivo não é um JSON válido.');
  }
  const file = data as Partial<SceneFile> | null;
  if (!file || file.type !== FILE_TYPE || !Array.isArray(file.elements)) {
    throw new Error('Este arquivo não é um quadro salvo por este app.');
  }
  return file.elements.filter(isElement).map(clean);
}

/** Keeps only values the app understands, so a file made elsewhere cannot put odd things on the board. */
function clean(el: SceneElement): SceneElement {
  const raw = el as unknown as Record<string, unknown>;
  const base = {
    ...el,
    roughness: (el as Partial<SceneElement>).roughness ?? 1,
    strokeColor: safeColor(el.strokeColor, DEFAULT_STROKE),
    backgroundColor: safeColor(el.backgroundColor, DEFAULT_FILL),
  } as Record<string, unknown>;
  if (el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw') {
    if (typeof raw.elbow !== 'boolean') delete base.elbow;
    if (!isNumber(raw.bend)) delete base.bend;
    if (!isNumber(raw.curve)) delete base.curve;
    else base.curve = Math.max(-MAX_CURVE, Math.min(MAX_CURVE, raw.curve));
  }
  if (el.type === 'rectangle' || el.type === 'frame') {
    const radius = raw.radius;
    if (!isNumber(radius) || radius <= 0) delete base.radius;
    else base.radius = Math.min(radius, Math.min(el.width, el.height) / 2);
  } else delete base.radius;
  const labelled = isShape(el) || el.type === 'arrow' || el.type === 'line';
  if (!labelled || typeof raw.label !== 'string' || raw.label.trim() === '') delete base.label;
  else base.label = raw.label.slice(0, MAX_LABEL);
  if (!labelled || typeof raw.labelColor !== 'string' || !SAFE_COLOR.test(raw.labelColor)) delete base.labelColor;
  if (raw.font !== 'sans') delete base.font;
  if ((el.type !== 'arrow' && el.type !== 'line') || !isNumber(raw.labelAt)) delete base.labelAt;
  else base.labelAt = Math.min(0.9, Math.max(0.1, raw.labelAt));
  if (!labelled || !isNumber(raw.labelSize)) delete base.labelSize;
  else base.labelSize = Math.max(6, Math.min(200, raw.labelSize));
  if (raw.strokeStyle !== 'dashed' && raw.strokeStyle !== 'dotted') delete base.strokeStyle;
  if (el.type !== 'arrow' || raw.tip !== 'filled') delete base.tip;
  if (el.type !== 'arrow' || !['start', 'both', 'none'].includes(raw.heads as string)) delete base.heads;
  if (el.type === 'arrow') {
    base.startBinding = safeBinding(raw.startBinding);
    base.endBinding = safeBinding(raw.endBinding);
  }
  return base as unknown as SceneElement;
}
