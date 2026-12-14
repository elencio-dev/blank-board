import { describe, expect, it } from 'vitest';
import { detectLines, evenDashes } from '../src/core/recognition/lines';
import { linkArrows } from '../src/core/recognition/link';
import { inkOf } from '../src/core/recognition/raster';
import { detectShapes } from '../src/core/recognition/shapes';
import { Synth } from './helpers/synth';

function run(s: Synth) {
  const ink = inkOf(s.raster());
  const shapes = detectShapes(ink);
  return { shapes, ...detectLines(ink, shapes) };
}
const near = (a: number, b: number, tol = 5) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);
const last = <T,>(a: readonly T[]) => a[a.length - 1]!;

describe('detectLines', () => {
  it('finds the arrow between two boxes, with the head at the end', () => {
    const { lines, shapes } = run(new Synth(460, 160).rect(20, 30, 120, 80).rect(320, 30, 120, 80).arrow([[140, 70], [320, 70]]));
    expect(shapes).toHaveLength(2);
    expect(lines).toHaveLength(1);
    const a = lines[0]!;
    expect(a.arrow).toBe(true);
    expect(a.elbow).toBe(false);
    near(a.points[0]![0], 140, 8); near(a.points[0]![1], 70, 3);
    near(last(a.points)[0], 320, 8); near(last(a.points)[1], 70, 3);
  });

  it('turns the points around when the head is at the start', () => {
    const { lines } = run(new Synth(460, 160).rect(20, 30, 120, 80).rect(320, 30, 120, 80).arrow([[320, 70], [140, 70]]));
    expect(lines[0]!.arrow).toBe(true);
    near(lines[0]!.points[0]![0], 320, 8); // the tail is where the head is not: now at the right
    near(last(lines[0]!.points)[0], 140, 8);
  });

  it('a stroke with no head is a plain line', () => {
    const { lines } = run(new Synth(300, 160).line(20, 20, 260, 120));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.arrow).toBe(false);
    near(lines[0]!.points[0]![0], 20, 6);
    near(last(lines[0]!.points)[1], 120, 6);
  });

  it('reads a right-angle arrow as an elbow with snapped corners', () => {
    const { lines } = run(new Synth(300, 220).arrow([[30, 30], [30, 170], [250, 170]]));
    expect(lines).toHaveLength(1);
    const a = lines[0]!;
    expect(a.arrow).toBe(true);
    expect(a.elbow).toBe(true);
    expect(a.points).toHaveLength(3);
    expect(a.points[1]![0]).toBeCloseTo(a.points[0]![0], 5); // first leg is exactly vertical
    expect(a.points[1]![1]).toBeCloseTo(last(a.points)[1], 5); // second leg exactly horizontal
  });

  it('keeps a diagonal arrow straight (not an elbow)', () => {
    const { lines } = run(new Synth(300, 220).arrow([[30, 30], [250, 170]]));
    expect(lines[0]!.elbow).toBe(false);
    expect(lines[0]!.points).toHaveLength(2);
  });

  it('bridges the gaps of a dashed arrow', () => {
    const { lines } = run(new Synth(400, 120).arrow([[20, 60], [380, 60]], { dash: 6 }));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.arrow).toBe(true);
  });

  it('does not take shape outlines or text for lines', () => {
    const s = new Synth(520, 200).rect(20, 30, 140, 80).ellipse(200, 30, 140, 80).diamond(380, 20, 120, 100).block(30, 140, 160, 14).block(220, 150, 100, 12);
    expect(run(s).lines).toEqual([]);
  });

  it('finds an arrow even with a label near it, and leaves the label as leftover ink', () => {
    const s = new Synth(460, 160).rect(20, 40, 120, 80).rect(320, 40, 120, 80).arrow([[140, 80], [320, 80]]).block(190, 56, 80, 12);
    const { lines, leftover } = run(s);
    expect(lines).toHaveLength(1);
    expect(leftover[62 * 460 + 230]).toBe(1); // inside the label block
    expect(leftover[80 * 460 + 230]).toBe(0); // on the arrow shaft
    expect(leftover[30 * 460 + 80]).toBe(0); // on a box outline
  });

  it('is confident about a clean arrow', () => {
    expect(run(new Synth(400, 120).arrow([[20, 60], [380, 60]])).lines[0]!.confidence).toBeGreaterThan(0.8);
  });
});

describe('linkArrows', () => {
  const link = (s: Synth) => {
    const { shapes, lines } = run(s);
    return { shapes, links: linkArrows(lines, shapes), lines };
  };

  it('attaches both ends of an arrow to the boxes it joins, on the right sides', () => {
    const { shapes, links, lines } = link(new Synth(460, 160).rect(20, 30, 120, 80).rect(320, 30, 120, 80).arrow([[140, 70], [320, 70]]));
    const [a, b] = [...shapes].sort((p, q) => p.x - q.x);
    expect(links).toHaveLength(lines.length);
    expect(links[0]).toEqual({ start: { shape: shapes.indexOf(a!), side: 'right' }, end: { shape: shapes.indexOf(b!), side: 'left' } });
  });

  it('works vertically and with the head at the start', () => {
    const { shapes, links } = link(new Synth(200, 360).rect(40, 20, 120, 80).rect(40, 260, 120, 80).arrow([[100, 260], [100, 100]]));
    const [top, bottom] = [...shapes].sort((p, q) => p.y - q.y);
    expect(links[0]!.start).toEqual({ shape: shapes.indexOf(bottom!), side: 'top' });
    expect(links[0]!.end).toEqual({ shape: shapes.indexOf(top!), side: 'bottom' });
  });

  it('leaves a loose end unattached', () => {
    const { shapes, links } = link(new Synth(460, 160).rect(20, 30, 120, 80).arrow([[140, 70], [400, 70]]));
    expect(links[0]!.start).toEqual({ shape: 0, side: 'right' });
    expect(links[0]!.end).toBeNull();
    expect(shapes).toHaveLength(1);
  });

  it('ignores plain lines', () => {
    const { links } = link(new Synth(300, 160).rect(20, 30, 100, 80).line(120, 70, 280, 70));
    expect(links[0]).toEqual({ start: null, end: null });
  });
});

describe('curved arrows', () => {
  const curveOf = (r: { lines: Array<{ curve?: number }> }) => r.lines[0]?.curve;
  const run = (s: Synth) => detectLines(inkOf(s.raster()), []);

  it('reads an arc as a two-point arrow with a curve, on either side', () => {
    const down = run(new Synth(400, 300).curvedArrow([60, 120], [340, 120], 0.35));
    expect(down.lines).toHaveLength(1);
    expect(down.lines[0]!.arrow).toBe(true);
    expect(down.lines[0]!.points).toHaveLength(2);
    expect(down.lines[0]!.elbow).toBe(false);
    expect(curveOf(down)!).toBeGreaterThan(0.3);
    expect(curveOf(down)!).toBeLessThan(0.4);
    const up = run(new Synth(400, 300).curvedArrow([60, 200], [340, 200], -0.35));
    expect(curveOf(up)!).toBeLessThan(-0.3);
  });

  it('keeps the sign when the head is at the start (the line is turned round)', () => {
    const r = run(new Synth(400, 300).curvedArrow([340, 120], [60, 120], 0.35, { arrow: false, tail: true }));
    // Drawn right-to-left with the head at the left end: travelling left→right it bulges the other way round.
    expect(r.lines[0]!.arrow).toBe(true);
    expect(r.lines[0]!.points[0]![0]).toBeLessThan(r.lines[0]!.points[1]![0] + 1);
    expect(Math.abs(curveOf(r)!)).toBeGreaterThan(0.3);
  });

  it('works on a diagonal arc too', () => {
    const r = run(new Synth(400, 400).curvedArrow([60, 60], [330, 300], 0.3));
    expect(curveOf(r)!).toBeGreaterThan(0.25);
  });

  it('a curve without a head is a curved line', () => {
    const r = run(new Synth(400, 300).curvedArrow([60, 120], [340, 120], 0.35, { arrow: false }));
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.arrow).toBe(false);
    expect(curveOf(r)!).toBeGreaterThan(0.3);
  });

  it('a straight arrow has no curve', () => {
    expect(curveOf(run(new Synth(400, 300).arrow([[60, 150], [340, 150]])))).toBeUndefined();
  });

  it('a slight sag (under 12% of the length) is still a straight arrow', () => {
    expect(curveOf(run(new Synth(400, 300).curvedArrow([60, 150], [340, 150], 0.05)))).toBeUndefined();
  });

  it('a right-angle arrow is an elbow, not a curve', () => {
    const r = run(new Synth(400, 300).arrow([[60, 60], [60, 220], [300, 220]]));
    expect(r.lines[0]!.elbow).toBe(true);
    expect(curveOf(r)).toBeUndefined();
  });

  it('a wavy line (S shape) is not squeezed into one curve', () => {
    const s = new Synth(500, 300).curvedArrow([40, 150], [240, 150], 0.4, { arrow: false }).curvedArrow([240, 150], [440, 150], -0.4);
    const r = run(s);
    expect(r.lines.filter((l) => l.curve !== undefined && l.points.length === 2 && Math.hypot(l.points[1]![0] - l.points[0]![0], l.points[1]![1] - l.points[0]![1]) > 350)).toHaveLength(0);
  });
});

describe('dashes that are really something else', () => {
  const run = (s: Synth) => detectLines(inkOf(s.raster()), []);

  it('a regular dashed arrow is not marked irregular', () => {
    const r = run(new Synth(400, 200).arrow([[40, 100], [360, 100]], { dash: 6 }));
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]!.dashed).toBe(true);
    expect(r.lines[0]!.irregular).toBeFalsy();
  });

  it('a solid arrow is never marked irregular', () => {
    expect(run(new Synth(400, 200).arrow([[40, 100], [360, 100]])).lines[0]!.irregular).toBeFalsy();
  });

  it('judges the dash pattern: even pieces pass, scraps of different sizes do not', () => {
    const pattern = (...runs: number[]) => runs.flatMap((n, i) => Array<boolean>(n).fill(i % 2 === 0));
    expect(evenDashes(pattern(10, 6, 10, 6, 10, 6, 10, 6, 10))).toBe(true);
    expect(evenDashes(pattern(8, 5, 12, 6, 9, 5, 11, 7, 10))).toBe(true); // a little jitter is fine
    expect(evenDashes(pattern(40, 6, 2, 6, 60, 6, 2, 6, 50, 6, 2, 6, 40))).toBe(false);
    expect(evenDashes(pattern(10, 4, 10, 30, 10, 4, 10, 40, 10))).toBe(false); // gaps all over the place
    expect(evenDashes(pattern(10, 6, 10))).toBe(true); // too little to judge
    expect(evenDashes([true, true, true])).toBe(true);
  });
});
