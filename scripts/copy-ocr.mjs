// The text reader (tesseract.js) runs from our own files, so it works offline and the page never calls out.
// Copied to public/ocr and fetched only when someone imports an image.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public/ocr', { recursive: true });
const files = [
  'node_modules/tesseract.js/dist/worker.min.js',
  'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz',
];
for (const file of files) copyFileSync(file, `public/ocr/${file.split('/').pop()}`);
