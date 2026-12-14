import { reconcileBindings } from '../src/core/binding';
import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, panBy, screenToScene, sceneToScreen, zoomAt } from '../src/core/camera';
import { createElement } from '../src/core/elements';
import { emptyHistory, record, redo, undo } from '../src/core/history';
import { parseScene, serializeScene } from '../src/core/serialize';

describe('camera', () => {
  it('converts between screen and scene and back', () => {
    const cam = { x: 100, y: 50, zoom: 2 };
    expect(screenToScene(cam, [40, 20])).toEqual([120, 60]);
    expect(sceneToScreen(cam, [120, 60])).toEqual([40, 20]);
  });

  it('zooming keeps the point under the cursor in place', () => {
    const cam = { x: 0, y: 0, zoom: 1 };
    const next = zoomAt(cam, 2, [300, 200]);
    expect(next.zoom).toBe(2);
    expect(sceneToScreen(next, screenToScene(cam, [300, 200]))).toEqual([300, 200]);
  });

  it('limits the zoom', () => {
    expect(zoomAt({ x: 0, y: 0, zoom: MAX_ZOOM }, 3, [0, 0]).zoom).toBe(MAX_ZOOM);
  });

  it('panning follows the finger', () => {
    expect(panBy({ x: 0, y: 0, zoom: 2 }, [20, 10])).toEqual({ x: -10, y: -5, zoom: 2 });
  });
});

describe('history', () => {
  const a = [createElement('rectangle', 0, 0)];
  const b = [...a, createElement('ellipse', 10, 10)];

  it('undoes and redoes', () => {
    const h = record(emptyHistory(), a);
    const undone = undo(h, b)!;
    expect(undone.elements).toBe(a);
    const redone = redo(undone.history, undone.elements)!;
    expect(redone.elements).toBe(b);
  });

  it('a new change drops the redo path', () => {
    const h = record(emptyHistory(), a);
    const undone = undo(h, b)!;
    expect(record(undone.history, a).future).toEqual([]);
  });

  it('has nothing to undo at the start', () => {
    expect(undo(emptyHistory(), a)).toBeNull();
    expect(redo(emptyHistory(), a)).toBeNull();
  });
});

describe('serialize', () => {
  it('round-trips a scene including formulas', () => {
    const f = { ...createElement('formula', 5, 5), latex: '\\frac{a}{b}', width: 50, height: 30 };
    const out = parseScene(serializeScene([createElement('rectangle', 0, 0), f]));
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ type: 'formula', latex: '\\frac{a}{b}' });
  });

  it('rejects files that are not ours', () => {
    expect(() => parseScene('not json')).toThrow(/JSON/);
    expect(() => parseScene('{"type":"other"}')).toThrow(/não é um quadro/);
  });

  it('skips broken elements instead of crashing', () => {
    const good = createElement('ellipse', 0, 0);
    const text = JSON.stringify({ type: 'quadro-com-formulas', version: 1, elements: [good, { id: 1 }, null] });
    expect(parseScene(text)).toHaveLength(1);
  });
});

describe('elbow arrows in files', () => {
  it('keep their elbow flag when saved and opened', () => {
    const a = { ...createElement('arrow', 0, 0), elbow: true, points: [[0, 0], [5, 0], [5, 5], [10, 5]] };
    const out = parseScene(serializeScene([a as never]));
    expect(out[0]).toMatchObject({ elbow: true });
  });
});

describe('opening a file from someone else', () => {
  const rect = () => ({ ...createElement('rectangle', 0, 0), width: 10, height: 10 });
  const open = (els: unknown[]) => parseScene(JSON.stringify({ type: 'quadro-com-formulas', version: 1, elements: els }));

  it('keeps ordinary colours', () => {
    for (const c of ['#1e1e1e', '#fff', '#ffc9c9cc', 'red', 'transparent', 'rgb(1, 2, 3)', 'rgba(1,2,3,0.5)', 'hsl(10, 20%, 30%)']) {
      expect(open([{ ...rect(), strokeColor: c }])[0]!.strokeColor, c).toBe(c);
    }
  });

  it('replaces colours that could load something or break the markup, keeping the element', () => {
    for (const c of ['url(https://evil.example/x.svg#a)', 'red" onload="alert(1)', 'javascript:1', 'expression(1)', '']) {
      const [el] = open([{ ...rect(), strokeColor: c, backgroundColor: c }]);
      expect(el, c).toBeDefined();
      expect(el!.strokeColor, c).toBe('#1e1e1e');
      expect(el!.backgroundColor, c).toBe('transparent');
    }
  });

  it('drops arrow links that are not a real shape id and side, keeping the arrow', () => {
    const arrow = { ...createElement('arrow', 0, 0), points: [[0, 0], [5, 5]] };
    const [a] = open([{ ...arrow, startBinding: { elementId: 'x', side: 'bogus' }, endBinding: 'nope' }]);
    expect(a).toMatchObject({ type: 'arrow', startBinding: null, endBinding: null });
    const [b] = open([{ ...arrow, startBinding: { elementId: 'x', side: 'left' }, endBinding: { elementId: 5, side: 'top' } }]);
    expect(b).toMatchObject({ startBinding: { elementId: 'x', side: 'left' }, endBinding: null });
  });

  it('ignores elbow and bend values of the wrong type', () => {
    const arrow = { ...createElement('arrow', 0, 0), points: [[0, 0], [5, 5]] };
    const [a] = open([{ ...arrow, elbow: 'yes', bend: 'half' }]) as unknown as Array<Record<string, unknown>>;
    expect(a!.elbow).toBeUndefined();
    expect(a!.bend).toBeUndefined();
  });

  it('a hostile file can no longer make editing throw', () => {
    const r = rect();
    const arrow = { ...createElement('arrow', 0, 0), points: [[0, 0], [5, 5]], startBinding: { elementId: r.id, side: 'bogus' } };
    expect(() => reconcileBindings(open([r, arrow]))).not.toThrow();
  });
});
