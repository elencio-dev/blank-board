import type { SceneElement } from './types';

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

const TYPES = new Set(['rectangle', 'diamond', 'ellipse', 'line', 'arrow', 'freedraw', 'text', 'formula']);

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
  const elements = file.elements.filter(isElement);
  return elements.map((el) => ({ ...el, roughness: (el as Partial<SceneElement>).roughness ?? 1 }) as SceneElement);
}
