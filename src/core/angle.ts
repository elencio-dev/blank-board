import type { Point } from './types';

const TURN = Math.PI * 2;

/** Rotates `p` clockwise (on screen) by `angle` radians around `center`. */
export function rotatePoint(p: Point, center: Point, angle: number): Point {
  if (angle === 0) return [p[0], p[1]];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p[0] - center[0];
  const dy = p[1] - center[1];
  return [center[0] + dx * cos - dy * sin, center[1] + dx * sin + dy * cos];
}

/** Keeps an angle in [0, 2π). Values within rounding error of a full turn become 0. */
export function normalizeAngle(angle: number): number {
  const a = ((angle % TURN) + TURN) % TURN;
  return Math.abs(a - TURN) < 1e-9 ? 0 : a;
}

/** Removes floating point dust such as 6e-17 left by sin and cos. */
export function tidy(n: number): number {
  return Math.round(n * 1e9) / 1e9;
}
