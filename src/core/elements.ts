import type { Roughness, SceneElement, Style } from './types';

export const DEFAULT_STYLE: Style = {
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  strokeWidth: 2,
  roughness: 1 as Roughness,
  strokeStyle: 'solid',
  font: 'hand',
  opacity: 100,
  fontSize: 28,
};

let counter = 0;

export function newId(): string {
  counter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}-${counter.toString(36)}-${random}`;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** A new, empty element of the given type at (x, y). */
export function createElement(type: SceneElement['type'], x: number, y: number, style: Style = DEFAULT_STYLE): SceneElement {
  const common = {
    id: newId(),
    x,
    y,
    width: 0,
    height: 0,
    strokeColor: style.strokeColor,
    backgroundColor: style.backgroundColor,
    strokeWidth: style.strokeWidth,
    roughness: style.roughness,
    opacity: style.opacity,
    seed: randomSeed(),
    ...(style.font === 'sans' && (type === 'text' || type === 'rectangle' || type === 'diamond' || type === 'ellipse' || type === 'arrow' || type === 'line') ? { font: 'sans' as const } : {}),
    ...(style.strokeStyle !== 'solid' && style.strokeStyle ? { strokeStyle: style.strokeStyle } : {}),
  };
  switch (type) {
    case 'rectangle':
    case 'diamond':
    case 'ellipse':
      return { ...common, type };
    case 'line':
    case 'arrow':
    case 'freedraw':
      return { ...common, type, points: [[0, 0]] };
    case 'text':
      return { ...common, type, text: '', fontSize: style.fontSize };
    case 'formula':
      return { ...common, type, latex: '', fontSize: style.fontSize };
    case 'image':
      return { ...common, type, src: '' };
    case 'icon':
      return { ...common, type, name: 'database' };
  }
}

export function isLinear(el: SceneElement): el is Extract<SceneElement, { points: unknown }> {
  return el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw';
}

export function hasFont(el: SceneElement): el is Extract<SceneElement, { fontSize: number }> {
  return el.type === 'text' || el.type === 'formula';
}
