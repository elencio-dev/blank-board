import { beforeEach, describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { describeElement } from '../src/core/describe';
import { bendHandlePosition, curveApex, curveControl, curvedPoints, getBounds, hitTest, isCurved } from '../src/core/geometry';
import { Gestures, type PointerInfo } from '../src/core/gestures';
import { parseScene, serializeScene } from '../src/core/serialize';
import { createEditorStore, type EditorStore } from '../src/core/store';
import { elementPaths } from '../src/render/shapes';
import { sceneToSvg } from '../src/render/exportScene';
import type { LinearElement, SceneElement } from '../src/core/types';

const arrow = (over: Partial<LinearElement> = {}): LinearElement => ({ ...createElement('arrow', 10, 20), id: 'ar', points: [[0, 0], [100, 0]], width: 100, height: 0, roughness: 0, ...over }) as LinearElement;
const box = (id: string, x: number, y: number) => ({ ...createElement('rectangle', x, y), id, width: 60, height: 60 }) as SceneElement;

describe('curve geometry', () => {
  it('the control point sits beside the middle of the chord, by curve × length (positive: below for a left-to-right arrow)', () => {
    expect(curveControl([[0, 0], [100, 0]], 0.4)).toEqual([50, 40]);
    expect(curveControl([[0, 0], [100, 0]], -0.4)).toEqual([50, -40]);
    expect(curveControl([[0, 0], [0, 100]], 0.5)).toEqual([-50, 50]); // follows the direction of the arrow
  });

  it('the curve passes halfway to its control point', () => {
    expect(curveApex([[0, 0], [100, 0]], 0.4)).toEqual([50, 20]);
    const pts = curvedPoints([[0, 0], [100, 0]], 0.4);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([100, 0]);
    expect(pts[Math.floor(pts.length / 2)]![1]).toBeCloseTo(20, 5);
  });

  it('only arrows and lines with a non-zero curve are curved', () => {
    expect(isCurved(arrow({ curve: 0.3 }))).toBe(true);
    expect(isCurved(arrow({ curve: 0 }))).toBe(false);
    expect(isCurved(arrow())).toBe(false);
    expect(isCurved(box('b', 0, 0))).toBe(false);
  });

  it('the box around a curved arrow includes the bulge', () => {
    const b = getBounds(arrow({ curve: 0.4 }));
    expect(b.y).toBe(20);
    expect(b.height).toBeCloseTo(20, 0);
    expect(getBounds(arrow())).toMatchObject({ y: 20, height: 0 });
  });

  it('clicking the curve hits, clicking the straight chord does not', () => {
    const el = arrow({ curve: 0.4 });
    expect(hitTest(el, [10 + 50, 20 + 20], 4)).toBe(true);
    expect(hitTest(el, [10 + 50, 20], 4)).toBe(false);
  });

  it('the grab handle is at the middle of the curve; straight arrows have none', () => {
    expect(bendHandlePosition(arrow({ curve: 0.4 }))).toEqual([60, 40]);
    expect(bendHandlePosition(arrow())).toBeNull();
  });
});

describe('drawing a curve', () => {
  it('is a quadratic path with the head following the curve end', () => {
    const [main, ...head] = elementPaths(arrow({ curve: 0.4 }));
    expect(main!.d).toMatch(/C/); // rough turns the quadratic into a cubic
    expect(head.length).toBe(2);
    // The head points along the tangent at the end (from the control point), so it leans back and down: not a straight arrow's head.
    const straight = elementPaths(arrow()).slice(1);
    expect(head.map((h) => h.d)).not.toEqual(straight.map((h) => h.d));
  });

  it('shows up in an SVG export', () => {
    expect(sceneToSvg([arrow({ curve: 0.4 })]).svg).toMatch(/ C/);
  });
});

describe('editing a curve', () => {
  let store: EditorStore;
  let g: Gestures;
  const info = (x: number, y: number): PointerInfo => ({ scene: [x, y], screen: [x, y], shift: false, button: 0 });
  const els = () => store.getState().elements;
  const one = () => els().find((e) => e.id === 'ar') as LinearElement;
  beforeEach(() => {
    store = createEditorStore({ measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) });
    g = new Gestures(store);
  });

  it('the Seta curva tool draws an arrow that is already curved', () => {
    store.setTool('curve');
    g.down(info(100, 100));
    g.move(info(200, 100));
    g.up(info(300, 100));
    const a = els()[0] as LinearElement;
    expect(a.type).toBe('arrow');
    expect(a.curve).toBeGreaterThan(0);
    expect(a.points).toHaveLength(2);
    expect(a.elbow).toBeUndefined();
  });

  it('dragging the handle changes the curve, either side, and it can be undone', () => {
    store.setElements([arrow({ curve: 0.3 })]);
    store.select(['ar']);
    const handle = bendHandlePosition(one())!;
    g.down(info(handle[0], handle[1]));
    g.move(info(60, 20 - 25)); // pull to the other side of the chord: 25 above it
    g.up(info(60, 20 - 25));
    expect(one().curve).toBeCloseTo(-0.5, 5);
    expect(store.getState().history.past).toHaveLength(1);
    store.undo();
    expect(one().curve).toBe(0.3);
  });

  it('the curve is limited so it cannot fly off', () => {
    store.setElements([arrow({ curve: 0.3 })]);
    store.select(['ar']);
    const h = bendHandlePosition(one())!;
    g.down(info(h[0], h[1]));
    g.move(info(60, 2000));
    g.up(info(60, 2000));
    expect(one().curve).toBeLessThanOrEqual(1.5);
  });

  it('a curved arrow attached to shapes follows them and keeps its curve', () => {
    const a = arrow({ curve: 0.3, startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' } });
    store.setElements([box('a', 0, 0), box('b', 200, 0), a]);
    store.select(['b']);
    store.nudge(0, 40);
    expect(one().curve).toBe(0.3);
    expect(one().points).toHaveLength(2);
    expect(one().points[1]![1]).toBeCloseTo(40, 5);
  });

  it('turning an arrow into another kind: straight, right-angle, curve; one undo step each; attachments kept', () => {
    const a = arrow({ startBinding: { elementId: 'a', side: 'right' }, endBinding: { elementId: 'b', side: 'left' } });
    store.setElements([box('a', 0, 0), box('b', 200, 100), a]);
    store.select(['ar']);
    store.setArrowKind('curve');
    expect(one().curve).toBeGreaterThan(0);
    expect(one().elbow).toBeUndefined();
    expect(one().startBinding?.elementId).toBe('a');
    store.setArrowKind('elbow');
    expect(one().elbow).toBe(true);
    expect(one().curve).toBeUndefined();
    expect(one().points.length).toBeGreaterThan(2);
    store.setArrowKind('straight');
    expect(one().elbow).toBeUndefined();
    expect(one().points).toHaveLength(2);
    expect(store.getState().history.past).toHaveLength(3);
  });

  it('asking for the kind it already has changes nothing and records nothing', () => {
    store.setElements([arrow()]);
    store.select(['ar']);
    store.setArrowKind('straight');
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('ignores what is not an arrow', () => {
    store.setElements([box('a', 0, 0)]);
    store.select(['a']);
    store.setArrowKind('curve');
    expect(store.getState().history.past).toHaveLength(0);
  });
});

describe('saving and describing', () => {
  it('a curve survives a save and reopen; junk values are dropped or limited', () => {
    expect((parseScene(serializeScene([arrow({ curve: 0.4 })]))[0] as LinearElement).curve).toBe(0.4);
    const bad = JSON.parse(serializeScene([arrow({ curve: 0.4 })]));
    bad.elements[0].curve = 'big';
    expect((parseScene(JSON.stringify(bad))[0] as LinearElement).curve).toBeUndefined();
    bad.elements[0].curve = 99;
    expect((parseScene(JSON.stringify(bad))[0] as LinearElement).curve).toBe(1.5);
  });

  it('is announced as a curved arrow', () => {
    expect(describeElement(arrow({ curve: 0.3 }), [arrow({ curve: 0.3 })])).toMatch(/^Seta curva/);
  });
});
