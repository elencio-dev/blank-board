import type { OcrEngine, Raster } from '../core/recognition';
import { createTesseractOcr } from './ocr';
import { decodeImage } from './rasterCanvas';

/** What importing a picture needs from the browser. The app uses the real ones; tests pass fakes. */
export interface ImageTools {
  decode: (blob: Blob) => Promise<Raster>;
  /** The text reader, or null when there is none. Created on first use. */
  ocr: () => OcrEngine | null;
  /** Frees the text reader (it holds some tens of MB while loaded). */
  dispose?: () => Promise<void>;
}

export function realImageTools(): ImageTools {
  let engine: ReturnType<typeof createTesseractOcr> | null = null;
  return {
    decode: decodeImage,
    ocr: () => (engine ??= createTesseractOcr()),
    dispose: async () => {
      const current = engine;
      engine = null;
      await current?.dispose();
    },
  };
}
