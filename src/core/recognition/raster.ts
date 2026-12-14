/** Raw RGBA pixels, the same layout as the browser's ImageData, so the core needs no DOM. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type Rgb = readonly [number, number, number];

/** Which pixels are "ink" (a stroke, text, an icon) as opposed to page. */
export interface Ink {
  width: number;
  height: number;
  /** 1 = ink, 0 = page. */
  mask: Uint8Array;
  raster: Raster;
  background: Rgb;
}

const luminance = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Pixel colour with transparency flattened onto white. */
export function pixelAt(img: Raster, x: number, y: number): Rgb {
  const i = (y * img.width + x) * 4;
  const a = img.data[i + 3]! / 255;
  return [0, 1, 2].map((c) => Math.round(img.data[i + c]! * a + 255 * (1 - a))) as unknown as Rgb;
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

export function colorDistance(a: Rgb, b: Rgb): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Median colour of a list of samples, channel by channel. */
export function medianColor(samples: readonly Rgb[]): Rgb {
  const mid = (c: 0 | 1 | 2) => {
    const sorted = samples.map((s) => s[c]).sort((p, q) => p - q);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
  };
  return [mid(0), mid(1), mid(2)];
}

/** Shrinks (box average) so the longest side is at most `maxSide`. `factor` is original / new size. */
export function downscale(img: Raster, maxSide: number): { raster: Raster; factor: number } {
  const factor = Math.max(img.width, img.height) / maxSide;
  if (factor <= 1) return { raster: img, factor: 1 };
  const width = Math.max(1, Math.round(img.width / factor));
  const height = Math.max(1, Math.round(img.height / factor));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy0 = Math.floor((y * img.height) / height);
    const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * img.height) / height));
    for (let x = 0; x < width; x++) {
      const sx0 = Math.floor((x * img.width) / width);
      const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * img.width) / width));
      const sum = [0, 0, 0];
      let n = 0;
      for (let sy = sy0; sy < sy1; sy++)
        for (let sx = sx0; sx < sx1; sx++) {
          const p = pixelAt(img, sx, sy);
          sum[0]! += p[0];
          sum[1]! += p[1];
          sum[2]! += p[2];
          n++;
        }
      data.set([sum[0]! / n, sum[1]! / n, sum[2]! / n, 255], (y * width + x) * 4);
    }
  }
  return { raster: { width, height, data }, factor };
}

/** The page colour: the commonest colour along the border of the image. */
export function pageColor(img: Raster): Rgb {
  const bins = new Map<number, { n: number; sum: [number, number, number] }>();
  const add = (x: number, y: number) => {
    const p = pixelAt(img, x, y);
    const key = (p[0] >> 4) * 256 + (p[1] >> 4) * 16 + (p[2] >> 4);
    const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
    bin.n++;
    for (let c = 0; c < 3; c++) bin.sum[c]! += p[c]!;
    bins.set(key, bin);
  };
  for (let x = 0; x < img.width; x++) {
    add(x, 0);
    add(x, img.height - 1);
  }
  for (let y = 0; y < img.height; y++) {
    add(0, y);
    add(img.width - 1, y);
  }
  let best = { n: 0, sum: [255, 255, 255] as [number, number, number] };
  for (const bin of bins.values()) if (bin.n > best.n) best = bin;
  return best.sum.map((v) => Math.round(v / Math.max(1, best.n))) as unknown as Rgb;
}

/**
 * Marks the pixels that differ enough from the page colour (or, on a panel, from the panel's). `sensitivity` > 1 also picks up fainter
 * strokes (and more noise); < 1 only the dark ones. Works the same on light and dark pages.
 */
export function inkOf(img: Raster, sensitivity = 1, local?: { labels: Int32Array; colors: readonly Rgb[] }): Ink {
  const background = pageColor(img);
  const bgLum = luminance(...background);
  const panelLum = local?.colors.map((c) => luminance(...c)) ?? [];
  const limit = (0.3 * 255) / sensitivity;
  const mask = new Uint8Array(img.width * img.height);
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const p = pixelAt(img, x, y);
      // On a coloured panel, ink is whatever differs from the panel, not from the page.
      const panel = local ? local.labels[y * img.width + x]! : -1;
      if (Math.abs(luminance(...p) - (panel >= 0 ? panelLum[panel]! : bgLum)) > limit) mask[y * img.width + x] = 1;
    }
  return { width: img.width, height: img.height, mask, raster: img, background };
}
