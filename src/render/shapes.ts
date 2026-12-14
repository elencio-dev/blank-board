import rough from 'roughjs';
import type { Options } from 'roughjs/bin/core';
import { curveControl, diamondVertices, isCurved } from '../core/geometry';
import type { LinearElement, Point, SceneElement } from '../core/types';

export interface PathSpec {
  d: string;
  stroke: string;
  strokeWidth: number;
  fill: string;
  /** stroke-dasharray, for dashed and dotted outlines. */
  dash?: string;
}

const generator = rough.generator();
const cache = new WeakMap<SceneElement, PathSpec[]>();

function options(el: SceneElement): Options {
  const filled = el.backgroundColor !== 'transparent';
  return {
    seed: el.seed,
    roughness: el.roughness,
    stroke: el.strokeColor,
    strokeWidth: el.strokeWidth,
    fill: filled ? el.backgroundColor : undefined,
    fillStyle: 'solid',
    bowing: el.roughness === 0 ? 0 : 1,
  };
}

function arrowHead(points: readonly Point[]): Point[][] {
  const a = points[points.length - 2];
  const b = points[points.length - 1];
  if (!a || !b) return [];
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const length = Math.min(18, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.45);
  const spread = Math.PI / 7;
  return [-1, 1].map((side): Point[] => [
    [b[0] - Math.cos(angle + side * spread) * length, b[1] - Math.sin(angle + side * spread) * length],
    b,
  ]);
}

/** Smooth freehand stroke as a single path (no wobble: it is already hand-made). */
export function freehandPath(points: readonly Point[]): string {
  const first = points[0];
  if (!first) return '';
  if (points.length === 1) return `M ${first[0]} ${first[1]} l 0.01 0.01`;
  let d = `M ${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const next = points[i + 1]!;
    d += ` Q ${p[0]} ${p[1]} ${(p[0] + next[0]) / 2} ${(p[1] + next[1]) / 2}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L ${last[0]} ${last[1]}`;
}

/** Dash pattern for the outline, scaled to the stroke width. Dots rely on round line caps. */
function dashPattern(el: SceneElement): string | undefined {
  const w = el.strokeWidth;
  if (el.strokeStyle === 'dashed') return `${4 * w + 4} ${3 * w + 3}`;
  if (el.strokeStyle === 'dotted') return `0.1 ${2 * w + 3}`;
  return undefined;
}

function toSpecs(drawable: ReturnType<typeof generator.line>): PathSpec[] {
  return generator.toPaths(drawable).map((p) => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth, fill: p.fill ?? 'none' }));
}

/** A rectangle with round corners as one closed path (the corners are quarter arcs). */
export function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  return `M ${x + r} ${y} L ${x + w - r} ${y} A ${r} ${r} 0 0 1 ${x + w} ${y + r} L ${x + w} ${y + h - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} L ${x + r} ${y + h} A ${r} ${r} 0 0 1 ${x} ${y + h - r} L ${x} ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
}

/** The hand-drawn outline (and fill) of a shape or line, in scene coordinates. */
export function elementPaths(el: SceneElement): PathSpec[] {
  const cached = cache.get(el);
  if (cached) return cached;
  const o = options(el);
  let specs: PathSpec[] = [];
  let bodyCount = Infinity; // an arrow's head stays solid
  switch (el.type) {
    case 'rectangle': {
      const r = Math.min(el.radius ?? 0, el.width / 2, el.height / 2);
      specs = r > 0 ? toSpecs(generator.path(roundedRectPath(el.x, el.y, el.width, el.height, r), o)) : toSpecs(generator.rectangle(el.x, el.y, el.width, el.height, o));
      break;
    }
    case 'frame': {
      const r = Math.min(el.radius ?? 16, el.width / 2, el.height / 2);
      specs = toSpecs(generator.path(roundedRectPath(el.x, el.y, el.width, el.height, r), o));
      break;
    }
    case 'cylinder': {
      const { x, y, width: w, height: h } = el;
      const rx = w / 2;
      const ry = Math.max(1, Math.min(h / 6, w / 4));
      const body = `M ${x} ${y + ry} A ${rx} ${ry} 0 0 1 ${x + w} ${y + ry} L ${x + w} ${y + h - ry} A ${rx} ${ry} 0 0 1 ${x} ${y + h - ry} Z`;
      const rim = `M ${x} ${y + ry} A ${rx} ${ry} 0 0 0 ${x + w} ${y + ry}`;
      specs = [...toSpecs(generator.path(body, o)), ...toSpecs(generator.path(rim, { ...o, fill: undefined }))];
      break;
    }
    case 'ellipse':
      specs = toSpecs(generator.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width, el.height, o));
      break;
    case 'diamond':
      specs = toSpecs(generator.polygon(diamondVertices(el).map((p): [number, number] => [p[0], p[1]]), o));
      break;
    case 'line':
    case 'arrow': {
      const abs = (el as LinearElement).points.map((p): [number, number] => [el.x + p[0], el.y + p[1]]);
      const bent = isCurved(el);
      const control = bent ? curveControl(el.points, el.curve) : null;
      const through: [number, number] = control ? [el.x + control[0], el.y + control[1]] : [0, 0];
      const [from, to] = [abs[0]!, abs[abs.length - 1]!];
      specs = bent ? toSpecs(generator.path(`M ${from[0]} ${from[1]} Q ${through[0]} ${through[1]} ${to[0]} ${to[1]}`, { ...o, fill: undefined })) : toSpecs(generator.linearPath(abs, { ...o, fill: undefined }));
      bodyCount = specs.length;
      if (el.type === 'arrow') {
        // A curve ends going in the direction from its control point, not from the other end.
        const heads = (el as LinearElement).heads;
        const filled = (el as LinearElement).tip === 'filled';
        const drawHead = (arms: Point[][]) => {
          if (arms.length < 2) return;
          if (filled) {
            // A solid triangle (the two arms and the tip) in the stroke colour; one path, no outline.
            const [p1, tip] = [arms[0]![0]!, arms[0]![1]!];
            const p2 = arms[1]![0]!;
            const d = `M ${p1[0]} ${p1[1]} L ${tip[0]} ${tip[1]} L ${p2[0]} ${p2[1]} Z`;
            specs.push({ d, stroke: el.strokeColor, strokeWidth: el.strokeWidth, fill: el.strokeColor });
          } else for (const arm of arms) specs.push(...toSpecs(generator.linearPath(arm.map((p): [number, number] => [p[0], p[1]]), { ...o, fill: undefined })));
        };
        if (heads !== 'start' && heads !== 'none') drawHead(arrowHead(bent ? [through, to] : abs));
        if (heads === 'start' || heads === 'both') drawHead(arrowHead(bent ? [through, from] : [...abs].reverse()));
      }
      break;
    }
    default:
      specs = [];
  }
  const dash = dashPattern(el);
  if (dash) specs = specs.map((p, i) => (i < bodyCount && p.fill === 'none' ? { ...p, dash } : p));
  cache.set(el, specs);
  return specs;
}
