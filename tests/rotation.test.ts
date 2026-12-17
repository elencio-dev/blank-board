import { beforeEach, describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { hitTest } from '../src/core/geometry';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { rotatePoint } from '../src/core/angle';
import { getAABB } from '../src/core/rotation';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore, type EditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const RAD90 = Math.PI / 2;
const info = (x: number, y: number, over: Partial<PointerInfo> = {}): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0, ...over });

let store: EditorStore;
let g: Gestures;
const els = () => store.getState().elements;

function drag(from: [number, number], to: [number, number], over: Partial<PointerInfo> = {}) {
  g.down(info(...from, over));
  g.move(info((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, over));
  g.move(info(...to, over));
  g.up(info(...to, over));
}

const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 5));

beforeEach(() => {
  store = createEditorStore({
    measureText: (t, s) => ({ width: t.length * s * 0.6, height: s * 1.25 }),
    measureFormula: () => ({ width: 80, height: 40 }),
  });
  g = new Gestures(store);
});

function square() {
  store.setTool('rectangle');
  drag([0, 0], [100, 100]);
  return els()[0]!;
}

describe('rotation maths', () => {
  it('rotates a point clockwise on screen', () => {
    near(rotatePoint([100, 50], [50, 50], RAD90), [50, 100]); // right becomes bottom
    near(rotatePoint([50, 0], [50, 50], RAD90), [100, 50]); // top becomes right
  });

  it('the bounding box of a rotated element covers its corners', () => {
    const r = { ...createElement('rectangle', 0, 0), width: 100, height: 20, angle: RAD90 } as SceneElement;
    const box = getAABB(r);
    near([box.x, box.y, box.width, box.height], [40, -40, 20, 100]);
  });
});

describe('hit testing a rotated element', () => {
  it('follows the rotation', () => {
    const r = { ...createElement('rectangle', 0, 0), width: 100, height: 20, backgroundColor: '#ffc9c9', angle: RAD90 } as SceneElement;
    expect(hitTest(r, [50, -30], 3)).toBe(true); // now stands up: reaches above the original box
    expect(hitTest(r, [90, 10], 3)).toBe(false); // the old right end is empty
  });
});

describe('rotating with the handle', () => {
  it('shows the handle above the selection and turns the shape with the pointer', () => {
    const r = square(); // selected after drawing; centre (50,50), handle at (50,-24)
    drag([50, -24], [150, 50]);
    const out = els()[0]!;
    expect(out.id).toBe(r.id);
    expect(out.angle).toBeCloseTo(RAD90, 5);
  });

  it('shift snaps to 15 degree steps', () => {
    square();
    drag([50, -24], [140, 60], { shift: true });
    expect((els()[0]!.angle ?? 0) / (Math.PI / 12)).toBeCloseTo(Math.round((els()[0]!.angle ?? 0) / (Math.PI / 12)), 5);
    expect(els()[0]!.angle).toBeCloseTo(RAD90, 5);
  });

  it('is one undo step', () => {
    square();
    drag([50, -24], [150, 50]);
    store.undo();
    expect(els()[0]!.angle ?? 0).toBe(0);
  });

  it('works on text and formulas too', () => {
    store.setTool('formula');
    g.down(info(0, 0));
    g.up(info(0, 0));
    store.commitFormula('x^2'); // 80 x 40 at (0,0); centre (40,20)
    drag([40, -24 + 0], [140, 20]);
    expect(els()[0]!.angle).toBeCloseTo(RAD90, 5);
  });

  it('keeps the rotation when the shape is moved', () => {
    square();
    store.rotateSelected(RAD90 / 2);
    store.nudge(10, 0);
    expect(els()[0]!.angle).toBeCloseTo(RAD90 / 2, 5);
  });
});

describe('rotating buttons', () => {
  it('rotateSelected turns the selection by a quarter turn and accumulates', () => {
    square();
    store.rotateSelected(RAD90);
    store.rotateSelected(RAD90);
    expect(els()[0]!.angle).toBeCloseTo(Math.PI, 5);
    store.rotateSelected(Math.PI);
    expect(els()[0]!.angle).toBeCloseTo(0, 5); // wraps around
  });

  it('rotates a group around its common centre', () => {
    store.setTool('rectangle');
    drag([0, 0], [100, 100]);
    store.setTool('rectangle');
    drag([200, 0], [300, 100]);
    store.selectAll();
    store.rotateSelected(Math.PI); // half a turn about (150,50)
    const [a, b] = els();
    near([a!.x + a!.width / 2, a!.y + a!.height / 2], [250, 50]);
    near([b!.x + b!.width / 2, b!.y + b!.height / 2], [50, 50]);
  });

  it('bakes the turn into the points of lines', () => {
    store.setTool('line');
    drag([0, 0], [100, 0]);
    store.rotateSelected(RAD90);
    const line = els()[0] as LinearElement;
    const abs = line.points.map((p) => [line.x + p[0], line.y + p[1]]);
    near(abs[0]!, [50, -50]);
    near(abs[1]!, [50, 50]);
    expect(line.angle ?? 0).toBe(0);
  });
});

describe('resizing a rotated element', () => {
  it('stretches along its own axis and keeps the opposite side where it is', () => {
    store.setTool('rectangle');
    drag([0, 0], [100, 50]);
    store.rotateSelected(RAD90); // centre (50,25); local east handle is now at (50,75)
    drag([50, 75], [50, 125]);
    const r = els()[0]!;
    near([r.width, r.height], [150, 50]);
    expect(r.angle).toBeCloseTo(RAD90, 5);
    near([r.x + r.width / 2, r.y + r.height / 2], [50, 50]); // the west side stayed at (50,-25)
  });
});

describe('arrows follow rotated shapes', () => {
  it('an arrow attached to a side moves with that side', () => {
    const a = square();
    store.setTool('arrow');
    drag([95, 50], [300, 50]);
    const arrow = els().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding?.elementId).toBe(a.id);
    store.select([a.id]);
    store.rotateSelected(RAD90); // the right side is now at the bottom
    const after = els().find((e) => e.type === 'arrow') as LinearElement;
    near([after.x, after.y], [50, 100]);
  });

  it('an arrow can be attached to the visible side of a rotated shape', () => {
    store.setTool('rectangle');
    drag([0, 0], [100, 50]);
    store.rotateSelected(RAD90); // now stands tall: centre (50,25), occupies x 25..75, y -25..75
    store.select([]);
    store.setTool('arrow');
    drag([80, 60], [300, 60]); // near the right edge of the rotated shape
    const arrow = els().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding).toBeTruthy();
    near([arrow.x, arrow.y], [75, 60]); // on that side, where the pointer was (no longer pulled to the middle)
  });
});

describe('marquee and saving', () => {
  it('a rotated element is selected only when its rotated box is fully inside', () => {
    store.setTool('rectangle');
    drag([0, 0], [100, 20]);
    store.rotateSelected(RAD90); // box becomes x 40..60, y -40..60
    store.select([]);
    drag([-5, -5], [200, 200]); // misses the part above y=-5
    expect(store.getState().selectedIds).toHaveLength(0);
    drag([-100, -100], [200, 200]);
    expect(store.getState().selectedIds).toHaveLength(1);
  });

  it('the angle survives saving and opening', () => {
    square();
    store.rotateSelected(1);
    const out = parseScene(serializeScene(els()));
    expect(out[0]!.angle).toBeCloseTo(1, 5);
  });
});
