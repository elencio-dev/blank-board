import type { Bounds } from '../types';
import type { Raster } from './raster';

export interface OcrReading {
  text: string;
  /** 0..1 */
  confidence: number;
}

/**
 * Reads the text inside one region of an image. The real engine (tesseract.js) lives in the UI layer
 * and is loaded only when needed; tests pass a fake. Returns null when nothing was read.
 */
export interface OcrEngine {
  recognize(image: Raster, region: Bounds, signal?: AbortSignal): Promise<OcrReading | null>;
}
