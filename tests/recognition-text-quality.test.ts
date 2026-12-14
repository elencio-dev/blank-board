import { describe, expect, it } from 'vitest';
import { recognizeDiagram } from '../src/core/recognition';
import type { OcrEngine } from '../src/core/recognition/ocr';
import { pixelAt, type Raster } from '../src/core/recognition/raster';
import type { TextElement } from '../src/core/types';
import { Synth } from './helpers/synth';

const measureText = (text: string, size: number) => ({ width: Math.max(...text.split('\n').map((l) => l.length)) * size * 0.6, height: text.split('\n').length * size * 1.25 });
const reads = (labels: Array<{ at: [number, number]; text: string; confidence?: number }>, spy?: (image: Raster) => void): OcrEngine => ({
  async recognize(image, region) {
    spy?.(image);
    const hit = labels.find((l) => l.at[0] >= region.x && l.at[0] <= region.x + region.width && l.at[1] >= region.y && l.at[1] <= region.y + region.height);
    return hit ? { text: hit.text, confidence: hit.confidence ?? 0.9 } : null;
  },
});
/** A word of tall letters: `n` blocks of 8 × `h`, 5px apart. */
const word = (s: Synth, x: number, y: number, n: number, h: number) => {
  for (let i = 0; i < n; i++) s.block(x + i * 13, y, 8, h);
  return s;
};
const texts = (r: { suggestions: Array<{ element: { type: string } }> }) => r.suggestions.filter((s) => s.element.type === 'text').map((s) => s.element as TextElement);

describe('the reader only sees letters', () => {
  it('outlines and arrows are painted out of the picture handed to the OCR, the letters stay', async () => {
    const s = new Synth(460, 160).rect(20, 30, 120, 80).rect(320, 30, 120, 80).block(50, 63, 60, 14).arrow([[140, 70], [320, 70]]);
    let seen: Raster | null = null;
    await recognizeDiagram(s.raster(), { ocr: reads([{ at: [80, 70], text: 'Cliente' }], (img) => (seen = img)), width: 460, measureText });
    expect(seen).not.toBeNull();
    const dark = (x: number, y: number) => pixelAt(seen!, x, y).every((c) => c > 200);
    expect(dark(230, 70)).toBe(true); // the arrow shaft is gone
    expect(dark(20, 70)).toBe(true); // so is the left edge of the box
    expect(pixelAt(seen!, 80, 70).every((c) => c < 80)).toBe(true); // the letters stay
  });

  it('the original picture handed in is not changed', async () => {
    const raster = new Synth(300, 120).rect(20, 20, 100, 60).arrow([[120, 50], [280, 50]]).raster();
    const copy = Uint8ClampedArray.from(raster.data);
    await recognizeDiagram(raster, { ocr: reads([]), width: 300, measureText });
    expect(Array.from(raster.data)).toEqual(Array.from(copy));
  });
});

describe('what the reader gets wrong', () => {
  const page = () => new Synth(460, 160).rect(20, 30, 120, 80).block(50, 63, 60, 14);
  const read = async (text: string, confidence = 0.9) => texts(await recognizeDiagram(page().raster(), { ocr: reads([{ at: [80, 70], text, confidence }]), width: 460, measureText }));

  it('keeps real words', async () => {
    expect((await read('Cliente')).map((t) => t.text)).toEqual(['Cliente']);
    expect((await read('TLS 1.3 híbrido')).map((t) => t.text)).toEqual(['TLS 1.3 híbrido']);
  });

  it.each(['| | |', '" / |', 'Nome = — —', '|||', '\\ ~ \'', '> -'])('drops pieces of drawing read as text: %s', async (junk) => {
    expect(await read(junk)).toHaveLength(0);
  });

  it('a tiny scrap stuck to the corner of a box is not text', async () => {
    const s = new Synth(460, 160).rect(20, 30, 120, 80).block(23, 33, 4, 6);
    const r = await recognizeDiagram(s.raster(), { ocr: reads([{ at: [25, 36], text: 'X', confidence: 0.95 }]), width: 460, measureText });
    expect(texts(r)).toHaveLength(0);
  });

  it('a real one-letter label away from the corners stays', async () => {
    const s = new Synth(460, 160).rect(20, 30, 120, 80).block(70, 62, 8, 12);
    const r = await recognizeDiagram(s.raster(), { ocr: reads([{ at: [74, 68], text: 'A', confidence: 0.95 }]), width: 460, measureText });
    expect(texts(r).map((t) => t.text)).toEqual(['A']);
  });
});

describe('one font size for one diagram', () => {
  it('a label that came out far larger than the rest is brought back near them', async () => {
    const s = word(word(word(word(new Synth(520, 160), 20, 20, 4, 14), 120, 20, 4, 14), 220, 20, 4, 14), 320, 20, 6, 32);
    const ocr = reads([
      { at: [50, 27], text: 'um' },
      { at: [150, 27], text: 'dois' },
      { at: [250, 27], text: 'tres' },
      { at: [370, 36], text: 'GRANDE' },
    ]);
    const r = await recognizeDiagram(s.raster(), { ocr, width: 520, measureText });
    const sizes = texts(r).map((t) => t.fontSize).sort((a, b) => a - b);
    expect(sizes).toHaveLength(4);
    expect(sizes[3]!).toBeLessThanOrEqual(Math.round(sizes[1]! * 1.5));
  });

  it('with few labels nothing is adjusted', async () => {
    const s = word(word(new Synth(300, 160), 20, 20, 4, 14), 120, 20, 6, 32);
    const r = await recognizeDiagram(s.raster(), { ocr: reads([{ at: [40, 27], text: 'um' }, { at: [170, 36], text: 'GRANDE' }]), width: 300, measureText });
    expect(r.suggestions.some((x) => x.reasons.some((reason) => /ajustado/.test(reason)))).toBe(false);
  });
});
