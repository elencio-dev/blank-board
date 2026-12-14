// The text reader (tesseract.js) runs from our own files, so it works offline and the page never calls out.
// Copied to public/ocr and fetched only when someone imports an image.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';

// Importing a picture is off in production builds (src/ui/features.ts): do not ship its files either.
// Building with VITE_IMAGE_IMPORT=on turns both back on.
if (process.env.npm_lifecycle_event === 'prebuild' && process.env.VITE_IMAGE_IMPORT !== 'on') {
  rmSync('public/ocr', { recursive: true, force: true });
  console.log('copy-ocr: importar imagem está desligado neste build; arquivos do OCR não serão incluídos.');
  process.exit(0);
}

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
