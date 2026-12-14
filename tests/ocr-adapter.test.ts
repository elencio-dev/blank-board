import { beforeEach, describe, expect, it, vi } from 'vitest';

const recognize = vi.hoisted(() => vi.fn());
const terminate = vi.hoisted(() => vi.fn(async () => undefined));
const setParameters = vi.hoisted(() => vi.fn(async () => undefined));
const createWorker = vi.hoisted(() => vi.fn(async () => ({ recognize, terminate, setParameters })));

vi.mock('tesseract.js', () => ({ createWorker }));
vi.mock('../src/ui/rasterCanvas', () => ({ cropForOcr: () => ({ fake: 'canvas' }) }));

import { createTesseractOcr } from '../src/ui/ocr';

const image = { width: 10, height: 10, data: new Uint8ClampedArray(400) };
const region = { x: 0, y: 0, width: 10, height: 10 };

beforeEach(() => {
  recognize.mockReset();
  createWorker.mockClear();
  terminate.mockClear();
});

describe('createTesseractOcr', () => {
  it('loads nothing until the first read, then reuses one worker', async () => {
    const ocr = createTesseractOcr('/ocr');
    expect(createWorker).not.toHaveBeenCalled();
    recognize.mockResolvedValue({ data: { text: ' Olá \n', confidence: 87 } });
    expect(await ocr.recognize(image, region)).toEqual({ text: 'Olá', confidence: 0.87 });
    await ocr.recognize(image, region);
    expect(createWorker).toHaveBeenCalledTimes(1);
  });

  it('reads Portuguese and English from our own files, with no blob worker', async () => {
    recognize.mockResolvedValue({ data: { text: 'x', confidence: 50 } });
    await createTesseractOcr('/ocr').recognize(image, region);
    const [langs, , options] = createWorker.mock.calls[0] as unknown as [string[], number, Record<string, unknown>];
    expect(langs).toEqual(['por', 'eng']);
    expect(options).toMatchObject({ workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false });
  });

  it('returns null when nothing is read, and stops early when cancelled', async () => {
    const ocr = createTesseractOcr('/ocr');
    recognize.mockResolvedValue({ data: { text: '  \n', confidence: 0 } });
    expect(await ocr.recognize(image, region)).toBeNull();
    const controller = new AbortController();
    controller.abort();
    await expect(ocr.recognize(image, region, controller.signal)).rejects.toThrow();
  });

  it('dispose ends the worker, and a later read starts a new one', async () => {
    const ocr = createTesseractOcr('/ocr');
    recognize.mockResolvedValue({ data: { text: 'a', confidence: 90 } });
    await ocr.recognize(image, region);
    await ocr.dispose();
    expect(terminate).toHaveBeenCalledTimes(1);
    await ocr.recognize(image, region);
    expect(createWorker).toHaveBeenCalledTimes(2);
  });
});
