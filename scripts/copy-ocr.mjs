// Puts the web receipt scanner's files (tesseract.js worker, its LSTM engines, English data) in public/ocr,
// so the browser loads them from fracX itself, never from a CDN. Runs after every npm install (Vercel too).
import fs from 'node:fs';
const out = 'public/ocr';
fs.mkdirSync(out, { recursive: true });
const files = [
  'node_modules/tesseract.js/dist/worker.min.js',
  ...['', 'simd-', 'relaxedsimd-'].map((v) => `node_modules/tesseract.js-core/tesseract-core-${v}lstm.wasm.js`),
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
];
for (const f of files) fs.copyFileSync(f, `${out}/${f.split('/').pop()}`);
console.log(`copy-ocr: ${files.length} files in ${out}`);
