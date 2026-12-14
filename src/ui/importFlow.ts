import type { ImportSession } from '../core/importSession';
import type { OcrEngine, Raster, Recognition } from '../core/recognition';
import type { ReferenceStore } from '../core/reference';
import type { EditorStore } from '../core/store';
import { measureText } from '../render/text';
import type { ImageTools } from './imageTools';

export type Sensitivity = 'low' | 'normal' | 'high';
const SENSITIVITY: Record<Sensitivity, number> = { low: 0.7, normal: 1, high: 1.6 };

export interface ImportFlow {
  /** Puts the picture under the board and looks for the diagram in it. */
  importFile(file: Blob): Promise<void>;
  /** Looks again at the picture already there. */
  reanalyze(sensitivity: Sensitivity): Promise<void>;
}

/** Where the picture lands: top-left of what is on screen, as wide as the screen allows. */
function placement(raster: Raster, store: EditorStore) {
  const { camera } = store.getState();
  const width = Math.min(raster.width, Math.max(300, (window.innerWidth * 0.7) / camera.zoom));
  return { x: camera.x + 60 / camera.zoom, y: camera.y + 90 / camera.zoom, width, height: (width * raster.height) / raster.width };
}

export function createImportFlow(store: EditorStore, reference: ReferenceStore, session: ImportSession, tools: ImageTools): ImportFlow {
  async function analyze(raster: Raster, at: { x: number; y: number; width: number }, sensitivity: number, signal: AbortSignal, onProgress: (stage: string, fraction: number) => void): Promise<Recognition> {
    // A text reader that cannot start must not sink the whole analysis: shapes and arrows still come out.
    let failure: string | null = null;
    let engine: OcrEngine | null = null;
    try {
      engine = tools.ocr();
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const safe: OcrEngine | null = engine && {
      async recognize(image, region, s) {
        if (failure) return null;
        try {
          return await engine!.recognize(image, region, s);
        } catch (error) {
          if (s?.aborted) throw error;
          failure = error instanceof Error ? error.message : String(error);
          return null;
        }
      },
    };
    // Loaded when a picture is imported, not with the page.
    const { recognizeDiagram } = await import('../core/recognition');
    const result = await recognizeDiagram(raster, { ocr: safe, origin: [at.x, at.y], width: at.width, sensitivity, measureText, signal, onProgress });
    if (failure) result.warnings.unshift(`O leitor de texto não pôde ser carregado (${failure}). Só formas e setas foram reconhecidas.`);
    return result;
  }

  return {
    importFile: (file) =>
      session.start(async ({ signal, onProgress }) => {
        const raster = await tools.decode(file);
        signal.throwIfAborted();
        const at = placement(raster, store);
        reference.set({ blob: file, ...at, opacity: 0.6, visible: true });
        return analyze(raster, at, 1, signal, onProgress);
      }),
    reanalyze: (sensitivity) => {
      const current = reference.getState();
      if (!current) return Promise.resolve();
      return session.start(async ({ signal, onProgress }) => analyze(await tools.decode(current.blob), current, SENSITIVITY[sensitivity], signal, onProgress));
    },
  };
}
