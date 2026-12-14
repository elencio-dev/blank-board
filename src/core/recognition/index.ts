import { createElement, newId } from '../elements';
import type { Binding, Bounds, LinearElement, Point, SceneElement, TextElement } from '../types';
import { detectLines } from './lines';
import { linkArrows } from './link';
import type { OcrEngine } from './ocr';
import { findPanels } from './panels';
import { downscale, inkOf, medianColor, pageColor, pixelAt, toHex, type Raster, type Rgb } from './raster';
import { dilate } from './regions';
import { detectShapes } from './shapes';
import { findTextRegions } from './textRegions';
import type { Recognition, Suggestion } from './types';

export type { OcrEngine, OcrReading } from './ocr';
export type { Raster } from './raster';
export type { Recognition, Suggestion } from './types';

export interface RecognizeOptions {
  /** Reads text. `null`/absent: only shapes and arrows. */
  ocr?: OcrEngine | null;
  /** Where the top-left corner of the image goes in the scene. */
  origin?: Point;
  /** How wide the image becomes in the scene. Default: its own width, up to 1200. */
  width?: number;
  /** Longest side used for the analysis; bigger images are shrunk. */
  maxSide?: number;
  /** > 1 picks up fainter strokes. */
  sensitivity?: number;
  /** Real text measure, so labels are sized with the font the board uses. */
  measureText?: (text: string, fontSize: number) => { width: number; height: number };
  signal?: AbortSignal;
  onProgress?: (stage: 'formas' | 'linhas' | 'texto', fraction: number) => void;
}

const MIN_OCR_CONFIDENCE = 0.5;
const STROKES = [1, 2, 4];
const FORMULA_HINT = /[=^_\\√∑∫±×÷≤≥≠≈∞αβγδεθλμπρσφψωΔΣΩ]|\d\/\d/;

const pct = (n: number) => `${Math.round(n * 100)}%`;
const strokeFor = (px: number) => STROKES.reduce((best, s) => (Math.abs(s - px) < Math.abs(best - px) ? s : best));
/** Lets the page repaint (progress, cancel button) between heavy stages. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const defaultMeasure = (t: string, size: number) => ({ width: Math.max(...t.split('\n').map((l) => l.length)) * size * 0.6, height: t.split('\n').length * size * 1.25 });

/** Text made of letters and digits, not of the dashes, bars and slashes that pieces of a drawing look like. */
function plausibleText(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  if (!/[\p{L}\p{N}]/u.test(compact)) return false;
  const letters = (compact.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (letters / compact.length < 0.6) return false;
  return !/[|\\/_—–-]{3,}/.test(compact);
}

/**
 * A copy of the picture where what is not text (outlines, arrows, heads) is painted over with the colour
 * around it, so the reader is not tempted to read a dashed arrow as letters. The original is left alone.
 */
function withoutDrawing(raster: Raster, mask: Uint8Array, text: Uint8Array, labels: Int32Array, panelColors: Rgb[]): Raster {
  const { width, height } = raster;
  const drawing = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) drawing[i] = mask[i] && !text[i] ? 1 : 0;
  const reach = dilate(drawing, width, height, 1); // anti-aliasing around the strokes
  const page = pageColor(raster);
  const data = Uint8ClampedArray.from(raster.data);
  for (let i = 0; i < reach.length; i++) {
    if (!reach[i] || text[i]) continue;
    const c = labels[i]! >= 0 ? (panelColors[labels[i]!] ?? page) : page;
    data.set([c[0], c[1], c[2], 255], i * 4);
  }
  return { width, height, data };
}

/** Sizes that stand far above the rest of the diagram are read from a region swollen by stray ink: bring them back. */
function evenOutFonts(suggestions: Suggestion[], measure: (t: string, size: number) => { width: number; height: number }): void {
  const texts = suggestions.filter((s) => s.element.type === 'text');
  if (texts.length < 4) return;
  const sizes = texts.map((s) => (s.element as TextElement).fontSize).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)]!;
  const limit = Math.round(median * 1.5);
  for (const s of texts) {
    const el = s.element as TextElement;
    if (el.fontSize <= limit) continue;
    const size = measure(el.text, limit);
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    s.element = { ...el, fontSize: limit, width: size.width, height: size.height, x: cx - size.width / 2, y: cy - size.height / 2 };
    s.reasons = [...s.reasons, 'tamanho ajustado ao das outras legendas'];
  }
}

/**
 * Looks for the parts of a diagram in a picture: closed shapes, lines and arrows (attached to the
 * shapes they touch), and text. What it finds are suggestions to review, never a final answer.
 */
export async function recognizeDiagram(image: Raster, options: RecognizeOptions = {}): Promise<Recognition> {
  const { ocr = null, origin = [0, 0], signal, onProgress } = options;
  const warnings: string[] = [];
  const check = () => signal?.throwIfAborted();

  const { raster } = downscale(image, options.maxSide ?? 1500);
  const sceneWidth = options.width ?? Math.min(image.width, 1200);
  const k = sceneWidth / raster.width;
  const toScene = (x: number, y: number): Point => [origin[0] + x * k, origin[1] + y * k];
  const boxToScene = (b: Bounds): Bounds => ({ x: origin[0] + b.x * k, y: origin[1] + b.y * k, width: b.width * k, height: b.height * k });
  const background: Bounds = { x: origin[0], y: origin[1], width: sceneWidth, height: (sceneWidth * raster.height) / raster.width };

  check();
  const { panels, labels } = findPanels(raster);
  const ink = inkOf(raster, options.sensitivity, { labels, colors: panels.map((p) => p.color) });
  const shapes = detectShapes(ink);
  // A panel that is also an outlined shape is the same thing: keep the outlined one.
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) => {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? (w * h) / (a.width * a.height + b.width * b.height - w * h) : 0;
  };
  const maxSide = Math.max(raster.width, raster.height);
  // Small things lying on a coloured panel are almost always parts of an icon, not boxes of the diagram.
  const small = (b: { width: number; height: number }) => Math.max(b.width, b.height) <= 0.08 * maxSide;
  // "On a panel" means inside one at least three times as big (an icon's own flat colour is a panel too).
  const onPanel = (b: { width: number; height: number }, x: number, y: number) =>
    panels.some((p) => x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height && p.width * p.height >= 3 * b.width * b.height);
  const keptShapes = shapes.filter((s) => !(small(s) && onPanel(s, s.x + s.width / 2, s.y + s.height / 2)));
  const freePanels = panels.filter((p) => !shapes.some((s) => overlap(p, s) > 0.5) && !(small(p) && onPanel(p, p.x - 3, p.y + p.height / 2)));
  const faintPanels = panels.filter((p) => !shapes.some((s) => overlap(p, s) > 0.5) && small(p) && onPanel(p, p.x - 3, p.y + p.height / 2));
  const keptSet = new Set(keptShapes);
  // Nothing found is thrown away: what looks like a piece of an icon is kept, but faint, below the default confidence filter.
  const FAINT = 0.3;
  onProgress?.('formas', 1);
  await breathe();
  check();

  const { lines, leftover } = detectLines(ink, shapes);
  // A short, loose stroke is a speck of a drawing, not an arrow of the diagram.
  const loose = (l: (typeof lines)[number]) => Math.hypot(l.points[l.points.length - 1]![0] - l.points[0]![0], l.points[l.points.length - 1]![1] - l.points[0]![1]) < 0.05 * maxSide;
  const allLinks = linkArrows(lines, keptShapes);
  const keepLine = lines.map((l, i) => !(loose(l) && !allLinks[i]!.start && !allLinks[i]!.end));
  const faintLine = lines.map((l, i) => !keepLine[i] || !!l.irregular);
  const faintCount = faintPanels.length + (shapes.length - keptShapes.length) + faintLine.filter(Boolean).length;
  const keptLines = lines;
  const links = allLinks;
  // Whether a stroke runs from one shape to another (plain lines stay loose, but this makes a dashed one believable).
  const joined = linkArrows(lines.map((l) => ({ ...l, arrow: true })), keptShapes);
  onProgress?.('linhas', 1);
  await breathe();
  check();

  const suggestions: Suggestion[] = [];

  // Panels first, biggest first: they sit behind everything else.
  for (const p of [...freePanels, ...faintPanels]) {
    const faint = faintPanels.includes(p);
    const at = toScene(p.x, p.y);
    const dark = toHex(p.color.map((c) => Math.round(c * 0.75)) as unknown as Rgb);
    const element: SceneElement = { ...createElement(p.type, at[0], at[1]), width: p.width * k, height: p.height * k, strokeColor: dark, backgroundColor: p.fill, strokeWidth: 1, roughness: 0 };
    suggestions.push({
      id: element.id,
      element,
      confidence: faint ? FAINT : Math.min(0.9, 0.55 + 0.35 * p.fillRatio),
      source: boxToScene(p),
      reasons: [`região de cor uniforme (${p.fill}), sem contorno`, ...(faint ? ['pequena sobre um painel: possível parte de ícone'] : [])],
      dependsOn: [],
    });
  }

  const ids = new Map(shapes.map((sh) => [sh, newId()]));
  const shapeIds = keptShapes.map((sh) => ids.get(sh)!);
  shapes.forEach((s) => {
    const faint = !keptSet.has(s);
    const at = toScene(s.x, s.y);
    const element: SceneElement = {
      ...createElement(s.type, at[0], at[1]),
      id: ids.get(s)!,
      width: s.width * k,
      height: s.height * k,
      strokeColor: s.strokeColor,
      backgroundColor: s.backgroundColor,
      strokeWidth: strokeFor(s.strokeWidth * k),
      roughness: 0,
      ...(s.radius ? { radius: Math.round(s.radius * k) } : {}),
    };
    suggestions.push({
      id: element.id,
      element,
      confidence: faint ? Math.min(FAINT, s.confidence) : s.confidence,
      source: boxToScene({ x: s.x, y: s.y, width: s.width, height: s.height }),
      reasons: [`contorno ${pct(s.confidence)} completo`, ...(faint ? ['pequena sobre um painel: possível parte de ícone'] : []), ...(s.alternatives?.length ? ['também parece ' + s.alternatives.join(' ou ')] : [])],
      dependsOn: [],
      ...(s.alternatives?.length ? { alternatives: s.alternatives } : {}),
    });
  });

  keptLines.forEach((line, i) => {
    const abs = line.points.map((p) => toScene(p[0], p[1]));
    const [first] = abs;
    const points: Array<[number, number]> = abs.map((p) => [p[0] - first![0], p[1] - first![1]]);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const bind = (link: { shape: number; side: Binding['side'] } | null): Binding | null => (link ? { elementId: shapeIds[link.shape]!, side: link.side } : null);
    const base = createElement(line.arrow ? 'arrow' : 'line', first![0], first![1]) as LinearElement;
    const element: LinearElement = {
      ...base,
      points,
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
      strokeColor: line.strokeColor,
      strokeWidth: strokeFor(line.strokeWidth * k),
      roughness: 0,
    };
    if (line.curve !== undefined) element.curve = line.curve;
    if (line.arrow) {
      element.startBinding = bind(links[i]!.start);
      element.endBinding = bind(links[i]!.end);
      if (line.elbow) {
        element.elbow = true;
        if (points.length === 4) {
          const horizontalFirst = Math.abs(points[1]![0] - points[0]![0]) > Math.abs(points[1]![1] - points[0]![1]);
          const [along, total] = horizontalFirst ? [points[1]![0], points[3]![0]] : [points[1]![1], points[3]![1]];
          element.bend = total === 0 ? 0.5 : Math.max(0.05, Math.min(0.95, along / total));
        }
      }
    }
    const dependsOn = [element.startBinding?.elementId, element.endBinding?.elementId].filter((id): id is string => !!id);
    const xsAbs = abs.map((p) => p[0]);
    const ysAbs = abs.map((p) => p[1]);
    suggestions.push({
      id: element.id,
      element,
      // A dashed line with no head is a doubtful find, unless it runs from one shape to another.
      confidence: faintLine[i] ? Math.min(FAINT, line.confidence) : line.dashed && joined[i]!.start && joined[i]!.end ? Math.max(line.confidence, 0.6) : line.confidence,
      source: { x: Math.min(...xsAbs), y: Math.min(...ysAbs), width: Math.max(...xsAbs) - Math.min(...xsAbs), height: Math.max(...ysAbs) - Math.min(...ysAbs) },
      reasons: [
        line.arrow ? 'ponta de seta num dos extremos' : 'traço sem ponta: linha',
        ...(keepLine[i] ? [] : ['traço curto e solto: possível detalhe de desenho']),
        ...(line.irregular ? ['tracejado irregular: pode ser texto ou pedaços de outros traços'] : []),
        ...(line.twoHeaded ? ['pontas nos dois extremos: mantida só a do fim'] : []),
        ...(line.elbow ? ['só ângulos retos'] : []),
        ...(line.curve !== undefined ? ['traço em curva suave: seta curva'] : []),
        ...(line.dashed ? ['tracejada (desenhada contínua)'] : []),
        ...(dependsOn.length ? [`ligada a ${dependsOn.length === 2 ? 'duas formas' : 'uma forma'}`] : line.arrow ? ['extremos soltos'] : []),
      ],
      dependsOn,
    });
  });

  // Text: needs the OCR.
  if (!ocr) {
    warnings.push('OCR indisponível: só formas e setas foram reconhecidas.');
  } else {
    const regions = findTextRegions(leftover, raster.width, raster.height);
    const clean = withoutDrawing(raster, ink.mask, leftover, labels, panels.map((p) => p.color));
    let dropped = 0;
    for (let i = 0; i < regions.length; i++) {
      check();
      const region = regions[i]!;
      const reading = await ocr.recognize(clean, region, signal);
      onProgress?.('texto', (i + 1) / regions.length);
      const text = reading?.text.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim() ?? '';
      const meaningful = plausibleText(text) && (reading?.confidence ?? 0) >= MIN_OCR_CONFIDENCE && !(text.length === 1 && (reading?.confidence ?? 0) < 0.8);
      if (!meaningful) {
        dropped++;
        continue;
      }
      const lineCount = text.split('\n').length;
      const area = boxToScene(region);
      const measure = options.measureText ?? defaultMeasure;
      const byHeight = Math.max(8, Math.round(area.height / lineCount / 0.85));
      const natural = measure(text, byHeight).width;
      // Match the width of the original ink, but never stray far from what its height says.
      const fontSize = Math.round(Math.max(0.7 * byHeight, Math.min(1.3 * byHeight, natural > 0 ? (byHeight * area.width) / natural : byHeight)));
      const size = measure(text, fontSize);

      const colors = [];
      for (let y = region.y; y < region.y + region.height; y++)
        for (let x = region.x; x < region.x + region.width; x++) if (leftover[y * raster.width + x] && (x + y) % 2 === 0) colors.push(pixelAt(raster, x, y));
      const element: TextElement = {
        ...(createElement('text', 0, 0) as TextElement),
        text,
        fontSize,
        width: size.width,
        height: size.height,
        x: area.x + area.width / 2 - size.width / 2,
        y: area.y + area.height / 2 - size.height / 2,
        strokeColor: colors.length ? toHex(medianColor(colors)) : '#1e1e1e',
      };
      suggestions.push({
        id: element.id,
        element,
        confidence: reading!.confidence,
        source: area,
        reasons: [`texto lido pelo OCR (${pct(reading!.confidence)})`],
        dependsOn: [],
        ...(FORMULA_HINT.test(text) ? { alternatives: ['formula' as const] } : {}),
      });
    }
    if (dropped) warnings.push(`${dropped} região(ões) de texto descartada(s): leitura duvidosa ou sem letras.`);
    evenOutFonts(suggestions, options.measureText ?? defaultMeasure);
  }
  onProgress?.('texto', 1);
  if (faintCount > 0) warnings.push(`${faintCount} item(ns) duvidoso(s) (partes de ícones, traços curtos) ficam escondidos pelo filtro de confiança: baixe o filtro para vê-los.`);
  if (suggestions.length === 0) warnings.push('Nada foi reconhecido. Tente uma imagem com traços escuros sobre fundo claro, ou aumente a sensibilidade.');
  return { suggestions, background, warnings };
}
