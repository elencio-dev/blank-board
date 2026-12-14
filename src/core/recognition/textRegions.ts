import type { Bounds } from '../types';
import { labelInk } from './regions';

const MIN_SIDE = 6;
const MAX_SHARE = 0.25; // a region bigger than this share of the image is a picture, not text

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function find(parent: number[], i: number): number {
  while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
  return i;
}

/** Merges boxes (union-find) whose copies, grown by (ex, ey), overlap. Sorted by x so it only looks nearby. */
function mergeBoxes(boxes: Box[], ex: number, ey: number, extra?: (a: Box, b: Box) => boolean): Box[] {
  const order = boxes.map((b, i) => [b, i] as const).sort((p, q) => p[0].x0 - q[0].x0);
  const parent = boxes.map((_, i) => i);
  for (let i = 0; i < order.length; i++) {
    const [a, ia] = order[i]!;
    for (let j = i + 1; j < order.length; j++) {
      const [b, ib] = order[j]!;
      if (b.x0 > a.x1 + ex) break;
      const touching = b.x0 <= a.x1 + ex && a.x0 <= b.x1 + ex && b.y0 <= a.y1 + ey && a.y0 <= b.y1 + ey;
      if (touching && (!extra || extra(a, b))) parent[find(parent, ia)] = find(parent, ib);
    }
  }
  const groups = new Map<number, Box>();
  boxes.forEach((b, i) => {
    const root = find(parent, i);
    const g = groups.get(root);
    groups.set(root, g ? { x0: Math.min(g.x0, b.x0), y0: Math.min(g.y0, b.y0), x1: Math.max(g.x1, b.x1), y1: Math.max(g.y1, b.y1) } : { ...b });
  });
  return [...groups.values()];
}

/**
 * Groups the leftover ink (what is neither outline nor line) into text: letters into words and lines,
 * then lines that sit close together into one label. Boxes are in image pixels.
 */
export function findTextRegions(leftover: Uint8Array, width: number, height: number): Bounds[] {
  const { blobs } = labelInk(leftover, width, height);
  const specks = blobs.filter((b) => b.area >= 3);
  if (specks.length === 0) return [];
  const heights = specks.filter((b) => b.area >= 8).map((b) => b.y1 - b.y0 + 1).sort((p, q) => p - q);
  const typical = heights.length ? heights[Math.floor(heights.length / 2)]! : 8;

  const letters = specks.map((b): Box => ({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }));
  // Letters on a line: close sideways (a space is about half a letter), barely any gap up or down.
  const lines = mergeBoxes(letters, 0.7 * typical, 0.2 * typical);
  // Lines of one label: stacked closely and overlapping sideways.
  const overlapX = (a: Box, b: Box) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= 0.3 * Math.min(a.x1 - a.x0 + 1, b.x1 - b.x0 + 1);
  const blocks = mergeBoxes(lines, 0, 0.5 * typical, overlapX);

  return blocks
    .map((b): Bounds => ({ x: b.x0, y: b.y0, width: b.x1 - b.x0 + 1, height: b.y1 - b.y0 + 1 }))
    .filter((r) => r.width >= MIN_SIDE && r.height >= MIN_SIDE && (r.width * r.height) / (width * height) <= MAX_SHARE);
}
