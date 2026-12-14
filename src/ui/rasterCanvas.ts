import type { Bounds } from '../core/types';
import type { Raster } from '../core/recognition/raster';

/** Reads an image file into raw pixels. Refuses what a browser tab could not handle without freezing. */
export async function decodeImage(file: Blob): Promise<Raster> {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) throw new Error('Formato não suportado. Use PNG, JPG, WebP, GIF ou BMP.');
  if (file.size > 20 * 1024 * 1024) throw new Error('A imagem passa de 20 MB. Reduza-a antes de importar.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Não foi possível abrir a imagem. O arquivo pode estar corrompido.');
  }
  try {
    if (bitmap.width * bitmap.height > 40_000_000) throw new Error('A imagem é grande demais (mais de 40 megapixels).');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Este navegador não permite ler os pixels da imagem.');
    ctx.drawImage(bitmap, 0, 0);
    const { width, height, data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { width, height, data };
  } finally {
    bitmap.close();
  }
}

/**
 * A crop of the image ready for the text reader: on white, enlarged when small (it reads best at about
 * 30px letters) and inverted when it is light text on a dark ground.
 */
export function cropForOcr(image: Raster, region: Bounds): HTMLCanvasElement {
  const pad = 4;
  const x = Math.max(0, Math.floor(region.x) - pad);
  const y = Math.max(0, Math.floor(region.y) - pad);
  const w = Math.min(image.width - x, Math.ceil(region.width) + 2 * pad);
  const h = Math.min(image.height - y, Math.ceil(region.height) + 2 * pad);

  const source = document.createElement('canvas');
  source.width = w;
  source.height = h;
  const sctx = source.getContext('2d')!;
  const pixels = new Uint8ClampedArray(w * h * 4);
  let luminance = 0;
  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++) {
      const from = ((y + row) * image.width + x + col) * 4;
      const to = (row * w + col) * 4;
      pixels.set(image.data.subarray(from, from + 4), to);
      luminance += 0.299 * pixels[to]! + 0.587 * pixels[to + 1]! + 0.114 * pixels[to + 2]!;
    }
  sctx.putImageData(new ImageData(pixels, w, h), 0, 0);

  const scale = Math.max(1, Math.min(4, 36 / Math.max(1, h)));
  const out = document.createElement('canvas');
  out.width = Math.round(w * scale);
  out.height = Math.round(h * scale);
  const octx = out.getContext('2d')!;
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, out.width, out.height);
  if (luminance / (w * h) < 110) octx.filter = 'invert(1)';
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}
