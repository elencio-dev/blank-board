import { describe, expect, it, vi } from 'vitest';
import { elementsToApply, changeKind, editText } from '../src/core/recognition/review';
import type { OcrEngine } from '../src/core/recognition/ocr';
import type { Suggestion } from '../src/core/recognition/types';
import { recognizeDiagram } from '../src/core/recognition';
import { parseScene, serializeScene } from '../src/core/serialize';
import type { LinearElement, SceneElement, TextElement } from '../src/core/types';
import { Synth } from './helpers/synth';

/** A fake OCR: reads a label from where the region sits. */
const fakeOcr = (labels: Array<{ at: [number, number]; text: string; confidence?: number }>): OcrEngine => ({
  async recognize(_image, region) {
    const hit = labels.find((l) => l.at[0] >= region.x && l.at[0] <= region.x + region.width && l.at[1] >= region.y && l.at[1] <= region.y + region.height);
    return hit ? { text: hit.text, confidence: hit.confidence ?? 0.9 } : null;
  },
});
const measureText = (text: string, size: number) => ({ width: Math.max(...text.split('\n').map((l) => l.length)) * size * 0.6, height: text.split('\n').length * size * 1.25 });

function diagram() {
  return new Synth(460, 160)
    .rect(20, 30, 120, 80)
    .rect(320, 30, 120, 80)
    .block(50, 63, 60, 14)
    .block(350, 63, 60, 14)
    .arrow([[140, 70], [320, 70]]);
}
const ocr = fakeOcr([{ at: [80, 70], text: 'Cliente' }, { at: [380, 70], text: 'Servidor' }]);
const byType = (r: { suggestions: Suggestion[] }, type: string) => r.suggestions.filter((s) => s.element.type === type);

describe('recognizeDiagram', () => {
  it('turns a boxes-and-arrow picture into shapes, an attached arrow and labels', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr, width: 460, measureText });
    expect(byType(r, 'rectangle')).toHaveLength(2);
    expect(byType(r, 'arrow')).toHaveLength(1);
    const texts = byType(r, 'text').map((s) => (s.element as TextElement).text).sort();
    expect(texts).toEqual(['Cliente', 'Servidor']);

    const [a, b] = byType(r, 'rectangle').sort((p, q) => p.element.x - q.element.x);
    const arrow = byType(r, 'arrow')[0]!;
    const el = arrow.element as LinearElement;
    expect(el.startBinding).toEqual({ elementId: a!.element.id, side: 'right' });
    expect(el.endBinding).toEqual({ elementId: b!.element.id, side: 'left' });
    expect(arrow.dependsOn.sort()).toEqual([a!.element.id, b!.element.id].sort());
  });

  it('places everything in scene coordinates: origin, and scale from the wanted width', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr: null, width: 920, origin: [100, 50] });
    expect(r.background).toEqual({ x: 100, y: 50, width: 920, height: 320 });
    const [a] = byType(r, 'rectangle').sort((p, q) => p.element.x - q.element.x);
    expect(Math.abs(a!.element.x - (100 + 20 * 2))).toBeLessThanOrEqual(3);
    expect(Math.abs(a!.element.width - 240)).toBeLessThanOrEqual(3);
  });

  it('centres a label on the text it read and sizes it with the real font', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr, width: 460, measureText });
    const label = byType(r, 'text').find((s) => (s.element as TextElement).text === 'Cliente')!;
    const el = label.element as TextElement;
    expect(Math.abs(el.x + el.width / 2 - 80)).toBeLessThanOrEqual(3);
    expect(Math.abs(el.y + el.height / 2 - 70)).toBeLessThanOrEqual(3);
    expect(Math.abs(el.width - 60)).toBeLessThanOrEqual(12); // fontSize was fitted to the width of the ink
    expect(label.source.width).toBeGreaterThan(50);
  });

  it('every suggestion explains itself and has a confidence', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr, width: 460, measureText });
    for (const s of r.suggestions) {
      expect(s.id).toBe(s.element.id);
      expect(s.confidence).toBeGreaterThan(0.4);
      expect(s.confidence).toBeLessThanOrEqual(1);
      expect(s.reasons.length).toBeGreaterThan(0);
      expect(s.source.width).toBeGreaterThan(0);
    }
  });

  it('without OCR it still gives shapes and arrows, and says why there is no text', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr: null, width: 460 });
    expect(byType(r, 'text')).toHaveLength(0);
    expect(r.suggestions).toHaveLength(3);
    expect(r.warnings.join(' ')).toMatch(/OCR/);
  });

  it('drops doubtful reading and junk, and counts them in a warning', async () => {
    const shaky = fakeOcr([{ at: [80, 70], text: 'Cliente', confidence: 0.2 }, { at: [380, 70], text: '###' }]);
    const r = await recognizeDiagram(diagram().raster(), { ocr: shaky, width: 460, measureText });
    expect(byType(r, 'text')).toHaveLength(0);
    expect(r.warnings.join(' ')).toMatch(/2/);
  });

  it('offers a formula for text with mathematical symbols', async () => {
    const maths = fakeOcr([{ at: [80, 70], text: 'E = mc^2' }]);
    const r = await recognizeDiagram(diagram().raster(), { ocr: maths, width: 460, measureText });
    expect(byType(r, 'text').find((s) => (s.element as TextElement).text === 'E = mc^2')!.alternatives).toContain('formula');
  });

  it('reports progress, and stops when cancelled', async () => {
    const progress = vi.fn();
    await recognizeDiagram(diagram().raster(), { ocr, width: 460, measureText, onProgress: progress });
    expect(progress).toHaveBeenCalled();
    expect(progress.mock.calls.at(-1)![1]).toBe(1);
    const controller = new AbortController();
    controller.abort();
    await expect(recognizeDiagram(diagram().raster(), { ocr, signal: controller.signal })).rejects.toThrow();
  });

  it('the elements survive the same checks as a saved file', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr, width: 460, measureText });
    const elements = r.suggestions.map((s) => s.element);
    expect(parseScene(serializeScene(elements))).toHaveLength(elements.length);
  });

  it('an empty page gives no suggestions and a warning', async () => {
    const r = await recognizeDiagram(new Synth(200, 100).raster(), { ocr });
    expect(r.suggestions).toEqual([]);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

describe('review helpers', () => {
  it('apply: only the chosen ones, in order; an arrow loses attachments to shapes that are not applied', async () => {
    const r = await recognizeDiagram(diagram().raster(), { ocr, width: 460, measureText });
    const [a, b] = byType(r, 'rectangle').sort((p, q) => p.element.x - q.element.x);
    const arrow = byType(r, 'arrow')[0]!;
    const out = elementsToApply(r.suggestions, new Set([a!.id, arrow.id]), []);
    expect(out.map((e) => e.type)).toEqual(['rectangle', 'arrow']);
    const el = out[1] as LinearElement;
    expect(el.startBinding?.elementId).toBe(a!.id);
    expect(el.endBinding).toBeNull();
    // A shape already on the board can still be attached to.
    const existing = [{ ...b!.element }] as SceneElement[];
    expect((elementsToApply(r.suggestions, new Set([arrow.id]), existing)[0] as LinearElement).endBinding?.elementId).toBe(b!.id);
  });

  it('changes a shape to its alternative, a text to a formula, and edits a text', async () => {
    const maths = fakeOcr([{ at: [80, 70], text: 'x^2' }]);
    const r = await recognizeDiagram(diagram().raster(), { ocr: maths, width: 460, measureText });
    const text = byType(r, 'text')[0]!;
    const asFormula = changeKind(text, 'formula');
    expect(asFormula.element).toMatchObject({ type: 'formula', latex: 'x^2' });
    expect(asFormula.id).toBe(text.id);
    expect(editText(text, 'novo').element).toMatchObject({ text: 'novo' });
    const shape = byType(r, 'rectangle')[0]!;
    expect(changeKind(shape, 'ellipse').element.type).toBe('ellipse');
  });
});

describe('curved arrows in the full import', () => {
  it('a curved arrow between two boxes comes as a curved arrow attached to both', async () => {
    const s = new Synth(600, 300).rect(20, 100, 100, 80).rect(480, 100, 100, 80).curvedArrow([120, 120], [480, 120], 0.3);
    const r = await recognizeDiagram(s.raster(), { ocr: null, width: 600 });
    const arrows = r.suggestions.filter((x) => x.element.type === 'arrow');
    expect(arrows).toHaveLength(1);
    const el = arrows[0]!.element as { curve?: number; elbow?: boolean; startBinding?: unknown; endBinding?: unknown; points: unknown[] };
    expect(el.curve).toBeGreaterThan(0.2);
    expect(el.elbow).toBeUndefined();
    expect(el.points).toHaveLength(2);
    expect(el.startBinding).not.toBeNull();
    expect(el.endBinding).not.toBeNull();
    expect(arrows[0]!.reasons.join(' ')).toMatch(/curva/);
  });
});
