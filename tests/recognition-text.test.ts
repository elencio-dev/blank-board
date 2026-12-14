import { describe, expect, it } from 'vitest';
import { detectLines } from '../src/core/recognition/lines';
import { inkOf } from '../src/core/recognition/raster';
import { detectShapes } from '../src/core/recognition/shapes';
import { findTextRegions } from '../src/core/recognition/textRegions';
import { Synth } from './helpers/synth';

function regionsOf(s: Synth) {
  const ink = inkOf(s.raster());
  const { leftover } = detectLines(ink, detectShapes(ink));
  return findTextRegions(leftover, ink.width, ink.height);
}

describe('findTextRegions', () => {
  it('joins the letters of a word into one region', () => {
    const s = new Synth(300, 100);
    [20, 32, 44, 56].forEach((x) => s.block(x, 30, 9, 12)); // four letters, 3px apart
    const regions = regionsOf(s);
    expect(regions).toHaveLength(1);
    expect(regions[0]).toMatchObject({ x: 20, y: 30, width: 46, height: 13 });
  });

  it('keeps distant words apart and joins stacked lines into one label', () => {
    const s = new Synth(400, 160).block(20, 20, 60, 12).block(250, 20, 60, 12).block(20, 80, 60, 12).block(20, 97, 60, 12);
    const regions = regionsOf(s).sort((a, b) => a.y - b.y || a.x - b.x);
    expect(regions).toHaveLength(3);
    expect(regions[2]).toMatchObject({ x: 20, y: 80, width: 61, height: 30 });
  });

  it('finds text inside a shape but not the shape, nor an arrow', () => {
    const s = new Synth(460, 160).rect(20, 30, 140, 80).block(50, 62, 60, 14).arrow([[160, 70], [440, 70]]);
    const regions = regionsOf(s);
    expect(regions).toHaveLength(1);
    expect(regions[0]).toMatchObject({ x: 50, y: 62 });
  });

  it('ignores specks and finds nothing on an empty page', () => {
    expect(regionsOf(new Synth(200, 100))).toEqual([]);
    expect(regionsOf(new Synth(200, 100).block(50, 50, 2, 2))).toEqual([]);
  });
});
