import { describe, expect, it } from 'vitest';
import { applyBounds, getBounds, hitTest, resizeBounds, unionBounds } from '../src/core/geometry';
import { createElement } from '../src/core/elements';
import type { LinearElement } from '../src/core/types';

const rect = (over = {}) => ({ ...createElement('rectangle', 100, 100), width: 200, height: 100, ...over });

describe('hitTest', () => {
  it('an empty rectangle is hit only near its border', () => {
    const r = rect();
    expect(hitTest(r, [100, 150], 4)).toBe(true); // left edge
    expect(hitTest(r, [200, 150], 4)).toBe(false); // hollow middle
    expect(hitTest(r, [50, 50], 4)).toBe(false);
  });

  it('a filled rectangle is hit anywhere inside', () => {
    expect(hitTest(rect({ backgroundColor: '#ffc9c9' }), [200, 150], 4)).toBe(true);
  });

  it('ellipses follow the curve, not the bounding box', () => {
    const e = { ...createElement('ellipse', 0, 0), width: 100, height: 100 };
    expect(hitTest(e, [50, 0], 4)).toBe(true); // top of the circle
    expect(hitTest(e, [2, 2], 4)).toBe(false); // corner of the box, outside the circle
    expect(hitTest({ ...e, backgroundColor: '#a5d8ff' }, [50, 50], 4)).toBe(true);
  });

  it('diamonds are hit along their edges', () => {
    const d = { ...createElement('diamond', 0, 0), width: 100, height: 100 };
    expect(hitTest(d, [25, 25], 4)).toBe(true); // middle of the top-left edge
    expect(hitTest(d, [5, 5], 4)).toBe(false);
  });

  it('lines are hit near any segment', () => {
    const l: LinearElement = { ...(createElement('line', 0, 0) as LinearElement), points: [[0, 0], [100, 0], [100, 100]] };
    expect(hitTest(l, [50, 2], 4)).toBe(true);
    expect(hitTest(l, [98, 60], 4)).toBe(true);
    expect(hitTest(l, [50, 50], 4)).toBe(false);
  });

  it('text and formulas are hit anywhere in their box', () => {
    const f = { ...createElement('formula', 10, 10), width: 80, height: 40, latex: 'x^2' };
    expect(hitTest(f, [50, 30], 4)).toBe(true);
    expect(hitTest(f, [200, 30], 4)).toBe(false);
  });
});

describe('getBounds', () => {
  it('uses the points for linear elements, which may go negative', () => {
    const l: LinearElement = { ...(createElement('arrow', 50, 50) as LinearElement), points: [[0, 0], [-30, 40]] };
    expect(getBounds(l)).toEqual({ x: 20, y: 50, width: 30, height: 40 });
  });

  it('unions several bounds', () => {
    expect(unionBounds([{ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 5, width: 10, height: 30 }])).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 35,
    });
  });
});

describe('resizeBounds', () => {
  const b = { x: 0, y: 0, width: 100, height: 50 };

  it('drags the east edge', () => {
    expect(resizeBounds(b, 'e', [160, 20], false)).toEqual({ x: 0, y: 0, width: 160, height: 50 });
  });

  it('flips when dragged past the opposite side', () => {
    expect(resizeBounds(b, 'e', [-40, 20], false)).toEqual({ x: -40, y: 0, width: 40, height: 50 });
  });

  it('keeps the ratio on corners and anchors the opposite corner', () => {
    const r = resizeBounds(b, 'se', [200, 60], true);
    expect(r.x).toBe(0);
    expect(r.y).toBe(0);
    expect(r.width / r.height).toBeCloseTo(2);
  });

  it('never collapses below a minimum size', () => {
    const r = resizeBounds(b, 'e', [0, 20], false);
    expect(r.width).toBeGreaterThanOrEqual(4);
  });
});

describe('applyBounds', () => {
  it('scales the points of a line with the box', () => {
    const l: LinearElement = { ...(createElement('line', 0, 0) as LinearElement), points: [[0, 0], [100, 50]], width: 100, height: 50 };
    const out = applyBounds(l, { x: 0, y: 0, width: 200, height: 100 }) as LinearElement;
    expect(out.points).toEqual([[0, 0], [200, 100]]);
  });

  it('scales the font of text and formulas with the height', () => {
    const f = { ...createElement('formula', 0, 0), width: 100, height: 40, fontSize: 20, latex: 'x' };
    const out = applyBounds(f, { x: 0, y: 0, width: 200, height: 80 });
    expect(out).toMatchObject({ width: 200, height: 80, fontSize: 40 });
  });
});
