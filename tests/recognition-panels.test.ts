import { describe, expect, it } from 'vitest';
import { recognizeDiagram } from '../src/core/recognition';
import type { OcrEngine } from '../src/core/recognition/ocr';
import { findPanels } from '../src/core/recognition/panels';
import { Synth } from './helpers/synth';

const BLUE = '#5b8cff';
const BEIGE = '#f5e6cc';
const near = (a: number, b: number, tol = 3) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe('findPanels', () => {
  it('finds flat-coloured panels that have no outline, with their colour and box', () => {
    const { panels } = findPanels(new Synth(400, 240).fillRect(20, 20, 160, 100, BLUE).fillRect(220, 60, 140, 120, BEIGE).raster());
    expect(panels).toHaveLength(2);
    const [a, b] = [...panels].sort((p, q) => p.x - q.x);
    expect(a).toMatchObject({ type: 'rectangle' });
    near(a!.x, 20); near(a!.y, 20); near(a!.width, 160); near(a!.height, 100);
    expect(a!.fill).toBe(BLUE);
    expect(b!.fill).toBe(BEIGE);
  });

  it('keeps a panel whole when text or an icon sits on it, and finds a panel inside a panel', () => {
    const s = new Synth(400, 260).fillRect(20, 20, 340, 220, BEIGE).fillRect(60, 60, 120, 90, '#ffffff').block(200, 100, 80, 14, '#222222');
    const { panels } = findPanels(s.raster());
    expect(panels.map((p) => p.fill).sort()).toEqual(['#f5e6cc', '#ffffff']);
    const outer = panels.find((p) => p.fill === BEIGE)!;
    near(outer.width, 340);
  });

  it('keeps a panel that is mostly covered by smaller panels on top of it, but not an outline ring', () => {
    const s = new Synth(500, 300).fillRect(20, 20, 460, 260, BEIGE).fillRect(40, 40, 150, 220, '#ffffff').fillRect(290, 40, 150, 220, '#e3fbeb');
    const { panels } = findPanels(s.raster());
    expect(panels.map((p) => p.fill)).toContain(BEIGE);
  });

  it('an empty outlined box is one shape, not a box plus a panel for its white inside', async () => {
    const r = await recognizeDiagram(new Synth(300, 200).rect(20, 20, 200, 120, { thick: 4 }).raster(), { ocr: null, width: 300 });
    expect(r.suggestions).toHaveLength(1);
  });

  it('knows an ellipse from a rectangle', () => {
    const { panels } = findPanels(new Synth(400, 200).fillEllipse(30, 30, 160, 120, BLUE).fillRect(230, 40, 140, 100, BEIGE).raster());
    expect(panels.map((p) => p.type).sort()).toEqual(['ellipse', 'rectangle']);
  });

  it('does not take the page, thin bars, specks or lines for panels', () => {
    const s = new Synth(400, 200).fillRect(20, 20, 300, 8, BLUE).fillRect(60, 80, 10, 10, BEIGE).line(20, 150, 380, 150);
    expect(findPanels(s.raster()).panels).toEqual([]);
    expect(findPanels(new Synth(200, 100).raster()).panels).toEqual([]);
  });

  it('labels every pixel of a panel, text on it included, for the ink step', () => {
    const { labels, panels } = findPanels(new Synth(300, 200).fillRect(20, 20, 200, 120, BLUE).block(60, 60, 50, 12, '#ffffff').raster());
    expect(panels).toHaveLength(1);
    expect(labels[66 * 300 + 80]).toBe(0); // the white text pixel belongs to the panel too
    expect(labels[180 * 300 + 150]).toBe(-1); // page
  });
});

const ocr: OcrEngine = { recognize: async () => ({ text: 'Docker Client', confidence: 0.9 }) };

describe('panels in a whole recognition', () => {
  it('suggests the panels, and reads light text on a dark panel (it is ink against the panel, not the page)', async () => {
    const s = new Synth(400, 220).fillRect(20, 20, 360, 90, BLUE).block(60, 55, 120, 16, '#ffffff').fillRect(20, 130, 360, 70, BEIGE);
    const r = await recognizeDiagram(s.raster(), { ocr, width: 400 });
    const panels = r.suggestions.filter((x) => x.element.type === 'rectangle');
    expect(panels).toHaveLength(2);
    expect(panels.map((p) => (p.element as { backgroundColor: string }).backgroundColor).sort()).toEqual([BEIGE, BLUE].sort());
    expect(r.suggestions.filter((x) => x.element.type === 'text')).toHaveLength(1);
    expect(panels[0]!.reasons.join(' ')).toMatch(/cor uniforme/);
    expect(panels[0]!.confidence).toBeGreaterThan(0.5);
  });

  it('an outlined, filled box is one suggestion, not two', async () => {
    const r = await recognizeDiagram(new Synth(300, 160).rect(20, 20, 200, 100, { fill: '#a5d8ff' }).raster(), { ocr: null, width: 300 });
    expect(r.suggestions.filter((x) => x.element.type === 'rectangle')).toHaveLength(1);
  });

  it('draws bigger panels behind smaller ones', async () => {
    const s = new Synth(400, 260).fillRect(60, 60, 120, 90, '#ffffff').fillRect(20, 20, 340, 220, BEIGE);
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 400 });
    const areas = r.suggestions.map((x) => x.element.width * x.element.height);
    expect(areas).toEqual([...areas].sort((a, b) => b - a));
  });
});

describe('icon fragments', () => {
  const icon = (s: Synth) => s.ellipse(70, 60, 34, 34, { fill: '#ffd43b' }).rect(120, 62, 30, 30, { fill: '#a5d8ff' });

  it('small shapes sitting on a panel are icon parts: kept, but faint (below the default filter)', async () => {
    const s = icon(new Synth(500, 300).fillRect(20, 20, 460, 260, BEIGE));
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 500 });
    const shown = r.suggestions.filter((x) => x.confidence >= 0.5);
    expect(shown).toHaveLength(1); // just the panel
    expect(r.suggestions).toHaveLength(3); // nothing was thrown away
    expect(r.suggestions.filter((x) => x.confidence < 0.5).every((x) => x.reasons.some((reason) => /ícone/.test(reason)))).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/duvidoso/);
  });

  it('the same small shapes on a plain page stay: they may be real boxes', async () => {
    const r = await recognizeDiagram(icon(new Synth(500, 300)).raster(), { ocr: null, width: 500 });
    expect(r.suggestions).toHaveLength(2);
  });

  it('a big box on a panel stays', async () => {
    const s = new Synth(500, 300).fillRect(20, 20, 460, 260, BEIGE).rect(60, 60, 200, 120, { fill: '#ffffff' });
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 500 });
    expect(r.suggestions.length).toBeGreaterThanOrEqual(2);
  });

  it('tiny loose strokes are specks of drawings, not arrows', async () => {
    const s = new Synth(600, 300).arrow([[100, 150], [128, 150]]).arrow([[100, 220], [500, 220]]);
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 600 });
    expect(r.suggestions.filter((x) => x.element.type === 'arrow' && x.confidence >= 0.5)).toHaveLength(1);
  });

  it('a short arrow that joins two boxes stays', async () => {
    const s = new Synth(600, 200).rect(20, 40, 100, 80).rect(170, 40, 100, 80).arrow([[120, 80], [170, 80]]);
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 600 });
    expect(r.suggestions.filter((x) => x.element.type === 'arrow')).toHaveLength(1);
  });
});
