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
