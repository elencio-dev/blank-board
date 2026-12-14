import { isCurved } from './geometry';
import { ICONS } from './iconLibrary';
import type { Binding, SceneElement } from './types';

const NAMES = {
  rectangle: 'Retângulo',
  diamond: 'Losango',
  ellipse: 'Elipse',
  cylinder: 'Cilindro',
  frame: 'Moldura',
  line: 'Linha',
  freedraw: 'Desenho livre',
  arrow: 'Seta',
} as const;

const MAX_TEXT = 40;

function quoted(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return `“${flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT)}…` : flat}”`;
}

/** What an element is, in a few words, without its place in the order. */
export function describeKind(el: SceneElement): string {
  const label = 'label' in el && el.label ? ` ${quoted(el.label)}` : '';
  return `${baseKind(el)}${label}`;
}

function baseKind(el: SceneElement): string {
  switch (el.type) {
    case 'text':
      return `Texto ${quoted(el.text)}`;
    case 'formula':
      return `Fórmula ${el.latex.length > MAX_TEXT ? `${el.latex.slice(0, MAX_TEXT)}…` : el.latex}`;
    case 'image':
      return 'Imagem';
    case 'icon':
      return `Ícone ${ICONS[el.name].label.toLowerCase()}`;
    case 'arrow':
      return el.elbow ? 'Seta em ângulo' : isCurved(el) ? 'Seta curva' : NAMES.arrow;
    default:
      return NAMES[el.type];
  }
}

/** For screen readers: "Retângulo, 2 de 5", or "Seta de Retângulo para Texto “IV”, 3 de 5". */
export function describeElement(el: SceneElement, elements: readonly SceneElement[]): string {
  const position = `${elements.indexOf(el) + 1} de ${elements.length}`;
  if (el.type === 'arrow') {
    const end = (b: Binding | null | undefined): string | null => {
      const target = b ? elements.find((x) => x.id === b.elementId) : undefined;
      return target ? describeKind(target) : null;
    };
    const from = end(el.startBinding);
    const to = end(el.endBinding);
    if (from || to) return `${NAMES.arrow} de ${from ?? 'ponta solta'} para ${to ?? 'ponta solta'}, ${position}`;
  }
  return `${describeKind(el)}, ${position}`;
}
