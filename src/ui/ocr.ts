import type { OcrEngine } from '../core/recognition/ocr';
import { cropForOcr } from './rasterCanvas';

export interface TesseractOcr extends OcrEngine {
  /** Frees the worker (a few tens of MB). The next `recognize` starts a new one. */
  dispose(): Promise<void>;
}

/**
 * Text reading with tesseract.js, Portuguese and English. Everything comes from our own origin
 * (public/ocr), the library and the language data are only fetched on the first read, and nothing
 * leaves the browser.
 */
export function createTesseractOcr(base = `${import.meta.env.BASE_URL}ocr`): TesseractOcr {
  type Worker = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;
  let worker: Promise<Worker> | null = null;

  const start = () =>
    (worker ??= import('tesseract.js').then(async ({ createWorker }) => {
      const w = await createWorker(['por', 'eng'], 1, {
        workerPath: `${base}/worker.min.js`,
        corePath: base,
        langPath: base,
        workerBlobURL: false, // start the worker from our file: no blob: scripts, so the page policy stays strict
        gzip: true,
      });
      await w.setParameters({ tessedit_pageseg_mode: '6' as never }); // a block of text
      return w;
    }));

  return {
    async recognize(image, region, signal) {
      signal?.throwIfAborted();
      const w = await start();
      signal?.throwIfAborted();
      const { data } = await w.recognize(cropForOcr(image, region));
      const text = data.text.trim();
      return text ? { text, confidence: Math.max(0, Math.min(1, data.confidence / 100)) } : null;
    },
    async dispose() {
      const current = worker;
      worker = null;
      if (current) await (await current).terminate();
    },
  };
}
