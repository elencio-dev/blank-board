import { describe, expect, it } from 'vitest';
import { downscale, inkOf } from '../src/core/recognition/raster';
import { detectShapes } from '../src/core/recognition/shapes';
import { Synth } from './helpers/synth';

const shapesOf = (s: Synth) => detectShapes(inkOf(s.raster()));
const near = (a: number, b: number, tol = 4) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe('raster', () => {
  it('downscale keeps small images and shrinks big ones, reporting the factor', () => {
    const small = new Synth(100, 50).raster();
    expect(downscale(small, 200)).toMatchObject({ factor: 1 });
    const big = downscale(new Synth(400, 200).raster(), 100);
    expect(big.raster.width).toBe(100);
    expect(big.raster.height).toBe(50);
    expect(big.factor).toBe(4);
  });

  it('finds ink on a light page and on a dark page alike', () => {
    const light = new Synth(60, 60).rect(10, 10, 40, 40);
    const dark = new Synth(60, 60, '#202020').rect(10, 10, 40, 40, { stroke: '#f0f0f0' });
    const count = (m: Uint8Array) => m.reduce((a, b) => a + b, 0);
    expect(count(inkOf(light.raster()).mask)).toBeGreaterThan(100);
    expect(count(inkOf(dark.raster()).mask)).toBeGreaterThan(100);
    expect(count(inkOf(new Synth(60, 60).raster()).mask)).toBe(0);
  });
});

describe('detectShapes', () => {
  it('recognises a rectangle, an ellipse and a diamond with their boxes', () => {
    const s = new Synth(520, 200).rect(20, 30, 140, 80).ellipse(200, 30, 140, 80).diamond(380, 20, 120, 100);
    const found = shapesOf(s).sort((a, b) => a.x - b.x);
    expect(found.map((f) => f.type)).toEqual(['rectangle', 'ellipse', 'diamond']);
    near(found[0]!.x, 20); near(found[0]!.y, 30); near(found[0]!.width, 140); near(found[0]!.height, 80);
    near(found[1]!.x, 200); near(found[1]!.width, 140);
    near(found[2]!.x, 380); near(found[2]!.height, 100);
  });

  it('is not fooled by an arrow touching the box, nor by text inside it', () => {
    const s = new Synth(400, 160).rect(20, 30, 140, 80).block(50, 60, 60, 14).arrow([[160, 70], [380, 70]]);
    const found = shapesOf(s);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ type: 'rectangle' });
    near(found[0]!.width, 140);
  });

  it('treats a rounded rectangle as a rectangle', () => {
    const found = shapesOf(new Synth(300, 160).rect(20, 20, 220, 110, { radius: 18 }));
    expect(found).toHaveLength(1);
    expect(found[0]!.type).toBe('rectangle');
  });

  it('keeps nested shapes and ignores the little holes of letters', () => {
    const s = new Synth(400, 260).rect(20, 20, 340, 220).rect(60, 60, 120, 70).ellipse(240, 150, 14, 14); // the tiny ellipse is a letter "o"
    const found = shapesOf(s);
    expect(found.map((f) => f.type)).toEqual(['rectangle', 'rectangle']);
  });

  it('reads fill and stroke colours; a page-coloured fill is transparent', () => {
    const s = new Synth(400, 160).rect(20, 30, 140, 80, { stroke: '#1971c2', fill: '#a5d8ff' }).rect(220, 30, 140, 80);
    const [a, b] = shapesOf(s).sort((p, q) => p.x - q.x);
    expect(a!.backgroundColor).toBe('#a5d8ff');
    expect(a!.strokeColor).toBe('#1971c2');
    expect(b!.backgroundColor).toBe('transparent');
    expect(b!.strokeColor).toBe('#000000');
  });

  it('measures the stroke thickness', () => {
    const [thin] = shapesOf(new Synth(200, 120).rect(20, 20, 140, 80, { thick: 2 }));
    const [thick] = shapesOf(new Synth(200, 120).rect(20, 20, 140, 80, { thick: 6 }));
    expect(thick!.strokeWidth).toBeGreaterThan(thin!.strokeWidth);
  });

  it('is confident about clean shapes and offers the runner-up when unsure', () => {
    const [clean] = shapesOf(new Synth(200, 120).rect(20, 20, 140, 80));
    expect(clean!.confidence).toBeGreaterThan(0.9);
    expect(clean!.alternatives ?? []).toEqual([]);
  });

  it('does not take the counters of a line of big letters for shapes', () => {
    const s = new Synth(900, 140);
    [20, 100, 180, 260, 340].forEach((x) => s.ellipse(x, 40, 44, 52, { thick: 8 })); // the "o"s of a bold title
    expect(shapesOf(s)).toEqual([]);
  });

  it('keeps a row of real boxes, which are bigger and have room between them', () => {
    const s = new Synth(520, 140).rect(10, 30, 120, 80).rect(190, 30, 120, 80).rect(370, 30, 120, 80);
    expect(shapesOf(s)).toHaveLength(3);
  });

  it('finds nothing in an empty page or in open strokes', () => {
    expect(shapesOf(new Synth(200, 120))).toEqual([]);
    expect(shapesOf(new Synth(200, 120).line(10, 10, 190, 100))).toEqual([]);
  });
});
