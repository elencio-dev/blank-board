import rough from 'roughjs';
import type { Options } from 'roughjs/bin/core';
import { diamondVertices } from '../core/geometry';
import type { LinearElement, Point, SceneElement } from '../core/types';

export interface PathSpec {
  d: string;
  stroke: string;
  strokeWidth: number;
  fill: string;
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

function toSpecs(drawable: ReturnType<typeof generator.line>): PathSpec[] {
  return generator.toPaths(drawable).map((p) => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth, fill: p.fill ?? 'none' }));
}

/** The hand-drawn outline (and fill) of a shape or line, in scene coordinates. */
export function elementPaths(el: SceneElement): PathSpec[] {
  const cached = cache.get(el);
  if (cached) return cached;
  const o = options(el);
  let specs: PathSpec[] = [];
  switch (el.type) {
    case 'rectangle':
      specs = toSpecs(generator.rectangle(el.x, el.y, el.width, el.height, o));
      break;
    case 'ellipse':
      specs = toSpecs(generator.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width, el.height, o));
      break;
    case 'diamond':
      specs = toSpecs(generator.polygon(diamondVertices(el).map((p): [number, number] => [p[0], p[1]]), o));
      break;
    case 'line':
    case 'arrow': {
      const abs = (el as LinearElement).points.map((p): [number, number] => [el.x + p[0], el.y + p[1]]);
      specs = toSpecs(generator.linearPath(abs, { ...o, fill: undefined }));
      if (el.type === 'arrow') {
        for (const head of arrowHead(abs)) specs.push(...toSpecs(generator.linearPath(head.map((p): [number, number] => [p[0], p[1]]), { ...o, fill: undefined })));
      }
      break;
    }
    default:
      specs = [];
  }
  cache.set(el, specs);
  return specs;
}
