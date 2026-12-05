import { cp, mkdir, rm } from 'node:fs/promises';

const output = new URL('../dist/', import.meta.url);
const project = new URL('../', import.meta.url);
const vendor = new URL('assets/vendor/', output);
await rm(output, { recursive: true, force: true });
await mkdir(vendor, { recursive: true });

const copy = (source, destination = source) =>
  cp(new URL(source, project), new URL(destination, output), { recursive: true });

const pageFiles = [
  'index.html', 'style.css', 'app.js', 'pdf-tools.js', '.nojekyll',
  'assets/favicon.svg',
];
const pdfjsFiles = [
  ['legacy/build/pdf.min.mjs', 'pdf.min.mjs'],
  ['legacy/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['LICENSE', 'pdfjs-LICENSE.txt'],
  ...['cmaps', 'iccs', 'standard_fonts', 'wasm'].map(name => [name, name]),
];
await Promise.all([
  ...pageFiles.map(path => copy(path)),
  copy('node_modules/@fontsource-variable/noto-sans-arabic/files/noto-sans-arabic-arabic-wght-normal.woff2', 'assets/arabic.woff2'),
  copy('node_modules/@fontsource-variable/noto-sans-arabic/LICENSE', 'assets/Noto-LICENSE.txt'),
  ...pdfjsFiles.map(([source, destination]) => copy('node_modules/pdfjs-dist/' + source, 'assets/vendor/' + destination)),
  copy('node_modules/pdf-lib/dist/pdf-lib.min.js', 'assets/vendor/pdf-lib.min.js'),
  copy('node_modules/pdf-lib/LICENSE.md', 'assets/vendor/pdf-lib-LICENSE.txt'),
  copy('node_modules/jszip/dist/jszip.min.js', 'assets/vendor/jszip.min.js'),
  copy('node_modules/jszip/LICENSE.markdown', 'assets/vendor/jszip-LICENSE.txt'),
]);
