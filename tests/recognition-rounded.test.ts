import { describe, expect, it } from 'vitest';
import { recognizeDiagram } from '../src/core/recognition';
import { detectLines } from '../src/core/recognition/lines';
import { inkOf } from '../src/core/recognition/raster';
import { detectShapes } from '../src/core/recognition/shapes';
import { Synth } from './helpers/synth';

const shapesOf = (s: Synth) => detectShapes(inkOf(s.raster()));

describe('rounded corners', () => {
  it('reads the corner radius of a rounded box, and none for a square one', () => {
    const rounded = shapesOf(new Synth(400, 240).rect(40, 40, 300, 120, { radius: 24 }));
    expect(rounded).toHaveLength(1);
    expect(rounded[0]!.type).toBe('rectangle');
    expect(rounded[0]!.radius).toBeGreaterThan(18);
    expect(rounded[0]!.radius).toBeLessThan(30);
    expect(shapesOf(new Synth(400, 240).rect(40, 40, 300, 120))[0]!.radius).toBeUndefined();
  });

  it('a mild rounding is read too, a hairline one is not', () => {
    expect(shapesOf(new Synth(400, 240).rect(40, 40, 300, 120, { radius: 12 }))[0]!.radius).toBeGreaterThan(8);
    expect(shapesOf(new Synth(400, 240).rect(40, 40, 300, 120, { radius: 3 }))[0]!.radius).toBeUndefined();
  });

  it('the arcs of the corners are not left over as lines or arrows', () => {
    const s = new Synth(400, 240).rect(40, 40, 300, 120, { radius: 24 });
    const ink = inkOf(s.raster());
    expect(detectLines(ink, detectShapes(ink)).lines).toHaveLength(0);
  });

  it('two rounded boxes and an arrow come out as two boxes and one arrow, nothing else strong', async () => {
    const s = new Synth(700, 220).rect(30, 50, 200, 110, { radius: 28 }).rect(450, 50, 200, 110, { radius: 28 }).arrow([[230, 105], [450, 105]]);
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 700 });
    const strong = r.suggestions.filter((x) => x.confidence >= 0.5);
    expect(strong.map((x) => x.element.type).sort()).toEqual(['arrow', 'rectangle', 'rectangle']);
    expect(r.suggestions).toHaveLength(3);
    const box = strong.find((x) => x.element.type === 'rectangle')!.element as { radius?: number };
    expect(box.radius).toBeGreaterThan(15);
  });

  it('a dashed rounded container with boxes inside keeps its boxes', async () => {
    const s = new Synth(600, 360)
      .rect(40, 40, 520, 280, { radius: 30, thick: 2 })
      .rect(90, 120, 160, 90, { radius: 20 })
      .rect(340, 120, 160, 90, { radius: 20 })
      .arrow([[250, 165], [340, 165]]);
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 600 });
    expect(r.suggestions.filter((x) => x.confidence >= 0.5 && x.element.type === 'rectangle').length).toBeGreaterThanOrEqual(3);
    expect(r.suggestions.filter((x) => x.confidence >= 0.5 && x.element.type === 'arrow')).toHaveLength(1);
  });
});
