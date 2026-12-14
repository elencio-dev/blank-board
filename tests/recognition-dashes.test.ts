import { describe, expect, it } from 'vitest';
import { recognizeDiagram } from '../src/core/recognition';
import { detectLines } from '../src/core/recognition/lines';
import { inkOf } from '../src/core/recognition/raster';
import { detectShapes } from '../src/core/recognition/shapes';
import type { LinearElement } from '../src/core/types';
import { Synth } from './helpers/synth';

const run = (s: Synth) => {
  const ink = inkOf(s.raster());
  return detectLines(ink, detectShapes(ink));
};

describe('dashed arrows with wide gaps', () => {
  it('a straight dashed arrow with 12px dashes and 12px gaps is one arrow', () => {
    const r = run(new Synth(500, 200).arrow([[40, 100], [440, 100]], { dash: 12 }));
    expect(r.lines).toHaveLength(1);
    const l = r.lines[0]!;
    expect(l.arrow).toBe(true);
    expect(l.dashed).toBe(true);
    expect(l.points).toHaveLength(2);
    expect(Math.abs(l.points[0]![0] - 40)).toBeLessThanOrEqual(14);
    expect(Math.abs(l.points[1]![0] - 440)).toBeLessThanOrEqual(6);
    expect(l.irregular).toBeFalsy();
  });

  it('a dashed line without a head is a dashed line', () => {
    const r = run(new Synth(500, 200).line(40, 100, 440, 100, { dash: 12 }));
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.arrow).toBe(false);
    expect(r.lines[0]!.dashed).toBe(true);
  });

  it('a diagonal one too', () => {
    const r = run(new Synth(500, 400).arrow([[40, 40], [420, 330]], { dash: 12 }));
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.arrow).toBe(true);
    expect(Math.abs(r.lines[0]!.points[1]![0] - 420)).toBeLessThanOrEqual(8);
    expect(Math.abs(r.lines[0]!.points[1]![1] - 330)).toBeLessThanOrEqual(8);
  });

  it('a dashed curve is one curved arrow, the head at the right end', () => {
    const r = run(new Synth(500, 300).curvedArrow([50, 120], [450, 120], 0.3, { dash: 4 }));
    expect(r.lines).toHaveLength(1);
    const l = r.lines[0]!;
    expect(l.arrow).toBe(true);
    expect(l.curve).toBeGreaterThan(0.2);
    expect(l.curve).toBeLessThan(0.4);
    expect(l.points[1]![0]).toBeGreaterThan(l.points[0]![0]);
  });

  it('a dashed curve drawn the other way, head at the start side of the picture, keeps its bulge', () => {
    const r = run(new Synth(500, 300).curvedArrow([450, 200], [50, 200], 0.3, { dash: 4 }));
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.arrow).toBe(true);
    expect(r.lines[0]!.points[1]![0]).toBeLessThan(r.lines[0]!.points[0]![0]);
    expect(Math.abs(r.lines[0]!.curve!)).toBeGreaterThan(0.2);
  });

  it('two dashed arrows end to end are two arrows, not one long one', () => {
    const s = new Synth(700, 200).arrow([[30, 100], [320, 100]], { dash: 12 }).arrow([[330, 100], [660, 100]], { dash: 12 });
    const r = run(s);
    expect(r.lines.filter((l) => l.arrow)).toHaveLength(2);
  });

  it('a short run of letters is not a dashed arrow', () => {
    const s = new Synth(400, 200);
    for (let i = 0; i < 6; i++) s.block(40 + i * 24, 90, 8 + (i % 3) * 3, 14 + (i % 2) * 6);
    const r = run(s);
    expect(r.lines.filter((l) => l.arrow)).toHaveLength(0);
  });

  it('two dashes and nothing else are not a line', () => {
    expect(run(new Synth(300, 200).line(40, 100, 52, 100).line(64, 100, 76, 100)).lines).toHaveLength(0);
  });

  it('a solid arrow is still found the usual way, and not twice', () => {
    const r = run(new Synth(500, 200).arrow([[40, 100], [440, 100]]));
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.dashed).toBe(false);
  });
});

describe('dashed arrows in a full diagram', () => {
  it('joins two boxes: attached at both ends', async () => {
    const s = new Synth(700, 260).rect(20, 80, 150, 100).rect(520, 80, 150, 100).arrow([[170, 130], [520, 130]], { dash: 12 });
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 700 });
    const arrows = r.suggestions.filter((x) => x.element.type === 'arrow' && x.confidence >= 0.5);
    expect(arrows).toHaveLength(1);
    const el = arrows[0]!.element as LinearElement;
    expect(el.startBinding).not.toBeNull();
    expect(el.endBinding).not.toBeNull();
  });

  it('a dashed curve between two boxes is one curved arrow, attached', async () => {
    const s = new Synth(700, 320).rect(20, 120, 150, 100).rect(520, 120, 150, 100).curvedArrow([170, 150], [520, 150], 0.3, { dash: 4 });
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 700 });
    const arrows = r.suggestions.filter((x) => x.element.type === 'arrow' && x.confidence >= 0.5);
    expect(arrows).toHaveLength(1);
    expect((arrows[0]!.element as LinearElement).curve).toBeGreaterThan(0.2);
  });
});

describe('what is not an arrow', () => {
  it('a blob at the end of a dashed line that is not a head (a letter, an icon) does not get to be the head', () => {
    const s = new Synth(500, 200).line(60, 100, 440, 100, { dash: 12 });
    s.block(30, 88, 20, 22); // a round-ish lump at the left end, as wide as it is tall
    const r = run(s);
    expect(r.lines.filter((l) => l.arrow)).toHaveLength(0);
    expect(r.lines.length).toBeGreaterThanOrEqual(1);
  });

  it('lines of text, one under the other, are not a dashed line', () => {
    const s = new Synth(300, 300);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) s.block(40 + j * 14, 40 + i * 30, 9, 12); // letters
    expect(run(s).lines.filter((l) => !l.irregular && l.confidence >= 0.5)).toHaveLength(0);
  });

  it('a dashed line with no head starts below the default confidence unless it joins two boxes', async () => {
    const free = await recognizeDiagram(new Synth(500, 200).line(40, 100, 440, 100, { dash: 12 }).raster(), { ocr: null, width: 500 });
    const line = free.suggestions.find((x) => x.element.type === 'line')!;
    expect(line.confidence).toBeLessThan(0.5);
    const joined = await recognizeDiagram(new Synth(700, 260).rect(20, 80, 150, 100).rect(520, 80, 150, 100).line(170, 130, 520, 130, { dash: 12 }).raster(), { ocr: null, width: 700 });
    expect(joined.suggestions.find((x) => x.element.type === 'line')!.confidence).toBeGreaterThanOrEqual(0.5);
  });
});
