import { execSync } from 'node:child_process';
import { cpSync } from 'node:fs';

const copy = (from, to) => cpSync(`node_modules/${from}`, `public/${to}`, { recursive: true });

for (const folder of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) {
  copy(`pdfjs-dist/${folder}`, `pdfjs/${folder}`);
}

copy('tesseract.js/dist/worker.min.js', 'tesseract/worker.min.js');
copy('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'tesseract/eng.traineddata.gz');
for (const build of ['', '-simd', '-relaxedsimd']) {
  copy(`tesseract.js-core/tesseract-core${build}-lstm.wasm.js`, `tesseract/tesseract-core${build}-lstm.wasm.js`);
}

execSync('wasm-pack build ../crates/wasm --target web --out-dir ../../web/src/wasm --no-pack', {
  stdio: 'inherit',
});
