import type { Camera, Point } from './types';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export const INITIAL_CAMERA: Camera = { x: 0, y: 0, zoom: 1 };

export function screenToScene(camera: Camera, screen: Point): Point {
  return [camera.x + screen[0] / camera.zoom, camera.y + screen[1] / camera.zoom];
}

export function sceneToScreen(camera: Camera, scene: Point): Point {
  return [(scene[0] - camera.x) * camera.zoom, (scene[1] - camera.y) * camera.zoom];
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Zooms by `factor` keeping the scene point under `screen` where it is. */
export function zoomAt(camera: Camera, factor: number, screen: Point): Camera {
  const zoom = clampZoom(camera.zoom * factor);
  const anchor = screenToScene(camera, screen);
  return { zoom, x: anchor[0] - screen[0] / zoom, y: anchor[1] - screen[1] / zoom };
}

export function panBy(camera: Camera, screenDelta: Point): Camera {
  return { ...camera, x: camera.x - screenDelta[0] / camera.zoom, y: camera.y - screenDelta[1] / camera.zoom };
}
