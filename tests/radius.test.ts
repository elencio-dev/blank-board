import { describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { parseScene, serializeScene } from '../src/core/serialize';
import { elementPaths } from '../src/render/shapes';
import { sceneToSvg } from '../src/render/exportScene';
import type { SceneElement, ShapeElement } from '../src/core/types';

const box = (over: Partial<ShapeElement> = {}) => ({ ...createElement('rectangle', 10, 10), id: 'r', width: 200, height: 100, roughness: 0, ...over }) as ShapeElement;

describe('rounded rectangles', () => {
  it('are drawn with curves at the corners', () => {
    const square = elementPaths(box()).map((p) => p.d).join(' ');
    const round = elementPaths(box({ radius: 20 })).map((p) => p.d).join(' ');
    expect(round).not.toBe(square);
    const curves = (d: string) => (d.match(/C/g) ?? []).length;
    expect(curves(round)).toBeGreaterThan(curves(square)); // four more pieces: the corners
  });

  it('keep the fill inside the rounded outline', () => {
    const paths = elementPaths(box({ radius: 20, backgroundColor: '#a5d8ff' }));
    expect(paths.some((p) => p.fill === '#a5d8ff')).toBe(true);
  });

  it('show up in an export', () => {
    expect(sceneToSvg([box({ radius: 20 })]).svg).toMatch(/ C/);
  });

  it('survive a save and reopen; odd values are dropped or limited to half the short side', () => {
    expect((parseScene(serializeScene([box({ radius: 20 })]))[0] as ShapeElement).radius).toBe(20);
    const bad = JSON.parse(serializeScene([box({ radius: 20 })]));
    bad.elements[0].radius = 'round';
    expect((parseScene(JSON.stringify(bad))[0] as ShapeElement).radius).toBeUndefined();
    bad.elements[0].radius = 999;
    expect((parseScene(JSON.stringify(bad))[0] as ShapeElement).radius).toBe(50);
    bad.elements[0].radius = -4;
    expect((parseScene(JSON.stringify(bad))[0] as ShapeElement).radius).toBeUndefined();
  });

  it('only rectangles take a radius', () => {
    const odd = { ...createElement('ellipse', 0, 0), id: 'e', width: 80, height: 80, radius: 10 } as unknown as SceneElement;
    expect((parseScene(serializeScene([odd]))[0] as ShapeElement).radius).toBeUndefined();
  });
});
