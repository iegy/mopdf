const local = path => new URL('./assets/vendor/' + path, import.meta.url).href;
const pdfType = 'application/pdf';
const engineLoads = new Map();

function engine(globalName, path) {
  if (!engineLoads.has(globalName)) {
    engineLoads.set(globalName, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = local(path);
      script.onload = () => resolve(window[globalName]);
      script.onerror = () => reject(new Error('تعذّر تحميل أداة المعالجة. جرّب تحديث الصفحة.'));
      document.head.append(script);
    }).catch(error => {
      engineLoads.delete(globalName);
      throw error;
    }));
  }
  return engineLoads.get(globalName);
}

async function readFile(file) {
  try {
    return await file.arrayBuffer();
  } catch {
    throw new Error('مقدرناش نقرأ الملف «' + file.name + '».');
  }
}

export async function openPdf(file) {
  const { PDFDocument, EncryptedPDFError } = await engine('PDFLib', 'pdf-lib.min.js');
  const data = await readFile(file);
  try {
    return await PDFDocument.load(data, { updateMetadata: false });
  } catch (error) {
    if (error instanceof EncryptedPDFError) {
      throw new Error('الملف «' + file.name + '» محمي. استخدم نسخة مفتوحة منه.');
    }
    throw new Error('مقدرناش نفتح «' + file.name + '». اتأكد إنه ملف PDF سليم.');
  }
}

export async function openPreview(file) {
  const renderer = await import('./assets/vendor/pdf.min.js').catch(() => {
    throw new Error('تعذّر تحميل أداة المعاينة. جرّب تحديث الصفحة.');
  });
  renderer.GlobalWorkerOptions.workerSrc = local('pdf.worker.min.js');
  const job = renderer.getDocument({
    data: await readFile(file),
    cMapUrl: local('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: local('standard_fonts/'),
    wasmUrl: local('wasm/'),
    iccUrl: local('iccs/'),
    isEvalSupported: false,
  });
  try {
    return await job.promise;
  } catch (error) {
    await job.destroy().catch(() => {});
    if (error.name === 'PasswordException') {
      throw new Error('الملف «' + file.name + '» محمي. استخدم نسخة مفتوحة منه.');
    }
    throw new Error('مقدرناش نعرض «' + file.name + '». اتأكد إنه ملف PDF سليم.');
  }
}

function baseName(file) {
  return file.name.replace(/\.[^.]+$/, '') || 'MOPDF';
}

function makePdf(bytes, name) {
  return { name: name + '.pdf', blob: new Blob([bytes], { type: pdfType }) };
}

async function newPdf(title) {
  const { PDFDocument } = await engine('PDFLib', 'pdf-lib.min.js');
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator('MOPDF');
  return doc;
}

async function writePages(target, source, indices) {
  const copied = await target.copyPages(source, indices);
  for (const page of copied) target.addPage(page);
  return copied;
}

async function merge({ files, report }) {
  const output = await newPdf('MOPDF - دمج الملفات');
  for (const [index, file] of files.entries()) {
    progress(report, index + 1, files.length, 'ملف');
    const doc = await openPdf(file);
    await writePages(output, doc, doc.getPageIndices());
  }
  if (!output.getPageCount()) throw new Error('الملفات اللي اخترتها مفيهاش صفحات.');
  return makePdf(await output.save(), 'MOPDF-دمج');
}

function asciiDigits(value) {
  return value.replace(/[٠-٩]/g, char => String(char.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, char => String(char.charCodeAt(0) - 0x06f0));
}

function pageRanges(raw, total) {
  if (!raw.trim()) return Array.from({ length: total }, (_, index) => [index]);
  const parts = asciiDigits(raw)
    .replace(/[–—−]/g, '-').split(/[,،;؛\n]/);
  return parts.map(part => {
    const match = part.trim().match(/^(\d+)\s*(?:-\s*(\d+))?$/);
    const first = Number(match?.[1]);
    const last = Number(match?.[2] ?? first);
    if (!Number.isInteger(first) || first < 1 || last > total || last < first) {
      throw new Error('اتأكد إن أرقام الصفحات بين ١ و' + total.toLocaleString('ar-EG') + '، وإن بداية كل مدى أصغر من نهايته أو مساوية ليها.');
    }
    return Array.from({ length: last - first + 1 }, (_, index) => first - 1 + index);
  });
}

async function makeZip(title, write) {
  const JSZip = await engine('JSZip', 'jszip.min.js');
  const zip = new JSZip();
  await write(zip);
  return { name: title + '.zip', blob: await zip.generateAsync({ type: 'blob' }) };
}

function progress(report, index, count, unit = 'صفحة') {
  report('بنعالج ' + unit + ' ' + index.toLocaleString('ar-EG') + ' من ' + count.toLocaleString('ar-EG') + '…');
}

async function split({ pdf, files, range, report }) {
  const groups = pageRanges(range, pdf.getPageCount());
  const source = baseName(files[0]);
  if (!groups.length) throw new Error('الملف مفيهوش صفحات.');
  async function save(indices) {
    const part = await newPdf(source);
    await writePages(part, pdf, indices);
    return part.save();
  }
  if (groups.length === 1) return makePdf(await save(groups[0]), source + '-صفحات');
  return makeZip(source + '-تقسيم', async zip => {
    for (const [index, indices] of groups.entries()) {
      progress(report, index + 1, groups.length, 'جزء');
      zip.file('جزء-' + (index + 1) + '.pdf', await save(indices));
    }
  });
}

async function organize({ pdf, files, pages }) {
  const { degrees } = await engine('PDFLib', 'pdf-lib.min.js');
  const name = baseName(files[0]);
  const output = await newPdf(name);
  const copied = await writePages(output, pdf, pages.map(page => page.index));
  copied.forEach((page, index) => {
    if (pages[index].turn) page.setRotation(degrees((page.getRotation().angle + pages[index].turn) % 360));
  });
  return makePdf(await output.save(), name + '-ترتيب');
}

async function images({ files, pageSize, report }) {
  const output = await newPdf('MOPDF - الصور إلى PDF');
  for (const [index, file] of files.entries()) {
    progress(report, index + 1, files.length, 'صورة');
    const data = new Uint8Array(await readFile(file));
    const isPng = data[0] === 137 && data[1] === 80 && data[2] === 78 && data[3] === 71;
    let image;
    try {
      image = isPng ? await output.embedPng(data) : await output.embedJpg(data);
    } catch {
      throw new Error('مقدرناش نقرأ الصورة «' + file.name + '». اتأكد إنها JPG أو PNG سليمة.');
    }
    const a4 = pageSize === 'a4';
    const portrait = image.height >= image.width;
    const width = a4 ? (portrait ? 595.28 : 841.89) : Math.min(image.width, 14400);
    const height = a4 ? (portrait ? 841.89 : 595.28) : Math.min(image.height, 14400);
    const padding = a4 ? 18 : 0;
    const factor = Math.min((width - padding * 2) / image.width, (height - padding * 2) / image.height);
    const size = image.scale(factor);
    const page = output.addPage([width, height]);
    page.drawImage(image, { ...size, x: (width - size.width) / 2, y: (height - size.height) / 2 });
  }
  return makePdf(await output.save(), 'MOPDF-صور');
}

async function rasterize(page, requestedScale, rotation) {
  const original = page.getViewport({ scale: 1, rotation });
  const scale = Math.min(requestedScale, 8192 / Math.max(original.width, original.height),
    Math.sqrt(16000000 / (original.width * original.height)));
  const viewport = page.getViewport({ scale, rotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;
  return canvas;
}

async function encodeCanvas(canvas, type, quality) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, type, quality));
  canvas.width = 0;
  if (!blob) throw new Error('مقدرناش نحفظ الصورة. جرّب ملف أصغر.');
  return blob;
}

export async function previewPage(document, item) {
  const page = await document.getPage(item.index + 1);
  const rotation = (page.rotate + item.turn) % 360;
  const viewport = page.getViewport({ scale: 1, rotation });
  return rasterize(page, Math.min(190 / viewport.width, 155 / viewport.height), rotation);
}

async function withPreview(file, task) {
  const document = await openPreview(file);
  try {
    if (!document.numPages) throw new Error('الملف مفيهوش صفحات.');
    return await task(document);
  } finally {
    await document.destroy().catch(() => {});
  }
}

async function render({ files, format, scale, report }) {
  const name = baseName(files[0]);
  const extension = format === 'jpeg' ? 'jpg' : 'png';
  return withPreview(files[0], async document => {
    async function makeImage(index) {
      progress(report, index, document.numPages);
      const page = await document.getPage(index);
      const canvas = await rasterize(page, scale);
      const blob = await encodeCanvas(canvas, 'image/' + format, .9);
      page.cleanup();
      return blob;
    }
    if (document.numPages === 1) {
      return { name: name + '.' + extension, blob: await makeImage(1) };
    }
    return makeZip(name + '-صور', async zip => {
      const digits = String(document.numPages).length;
      for (let index = 1; index <= document.numPages; index++) {
        const image = await makeImage(index);
        zip.file('صفحة-' + String(index).padStart(digits, '0') + '.' + extension, await image.arrayBuffer());
      }
    });
  });
}

function needsSpace(previous, current) {
  if (!previous?.str || previous.hasEOL || !current.str || /\s$/.test(previous.str) || /^\s/.test(current.str)) {
    return false;
  }
  if (previous.dir !== 'rtl' && current.dir !== 'rtl') return false;
  const [, previousSlope, , , previousX, previousY] = previous.transform;
  const [, currentSlope, , , currentX, currentY] = current.transform;
  const height = Math.min(previous.height, current.height);
  if (Math.abs(previousY - currentY) > 0.2 * height || Math.abs(previousSlope) + Math.abs(currentSlope) > 0.1 * height) {
    return false;
  }
  // Some PDFs position individual Arabic glyphs and leave word spaces as gaps.
  const gap = Math.max(previousX, currentX) - Math.min(previousX + previous.width, currentX + current.width);
  return gap > 0.12 * height;
}

function extractPageText(items) {
  const text = [];
  let previous;
  for (const item of items) {
    if (!('str' in item)) continue;
    if (needsSpace(previous, item)) text.push(' ');
    text.push(item.str);
    if (item.hasEOL) text.push('\n');
    previous = item;
  }
  // Preserve general Unicode while converting Arabic presentation glyphs to searchable letters.
  return text.join('').replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]+/g, forms => forms.normalize('NFKC')).trim();
}

async function text({ files, report }) {
  return withPreview(files[0], async document => {
    const blocks = [];
    for (let index = 1; index <= document.numPages; index++) {
      progress(report, index, document.numPages);
      const page = await document.getPage(index);
      const content = await page.getTextContent();
      blocks.push(extractPageText(content.items));
      page.cleanup();
    }
    if (!blocks.some(Boolean)) {
      throw new Error('مفيش نص قابل للتحديد في الملف. الملفات الممسوحة كصور محتاجة OCR.');
    }
    return {
      name: baseName(files[0]) + '.txt',
      blob: new Blob(['\uFEFF', blocks.join('\r\n\r\n').replace(/(?<!\r)\n/g, '\r\n')], {
        type: 'text/plain;charset=utf-8',
      }),
    };
  });
}

const overlayFont = '700 88px "MOPDF Arabic", Tahoma, sans-serif';

async function labelImage(pdf, label, outline = false) {
  await document.fonts.load(overlayFont, label).catch(() => {});
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  context.font = overlayFont;
  canvas.width = Math.ceil(context.measureText(label).width) + 28;
  canvas.height = 142;
  context.font = overlayFont;
  const firstLetter = label.match(/\p{Letter}/u)?.[0] ?? '';
  context.direction = /\p{Script=Arabic}/u.test(firstLetter) ? 'rtl' : 'ltr';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const x = canvas.width / 2;
  const y = canvas.height / 2;
  if (outline) {
    context.strokeStyle = '#ffffff';
    context.lineWidth = 9;
    context.lineJoin = 'round';
    context.strokeText(label, x, y);
  }
  context.fillStyle = '#242238';
  context.fillText(label, x, y);
  const png = await encodeCanvas(canvas, 'image/png');
  return pdf.embedPng(await png.arrayBuffer());
}

function visiblePage(page) {
  const box = page.getCropBox();
  const rotation = (page.getRotation().angle % 360 + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  return {
    width: sideways ? box.height : box.width,
    height: sideways ? box.width : box.height,
    rotation,
    toPage(x, y) {
      switch (rotation) {
        case 90: return { x: box.x + box.width - y, y: box.y + x };
        case 180: return { x: box.x + box.width - x, y: box.y + box.height - y };
        case 270: return { x: box.x + y, y: box.y + box.height - x };
        default: return { x: box.x + x, y: box.y + y };
      }
    },
  };
}

async function numberPages({ files, firstNumber, numberStyle, numberPlace, report }) {
  const digits = asciiDigits(firstNumber.trim());
  const start = Number(digits);
  if (!/^\d{1,9}$/.test(digits) || start < 1) {
    throw new Error('اكتب رقم بداية صحيح من ١ إلى ٩٩٩٩٩٩٩٩٩.');
  }
  const { degrees } = await engine('PDFLib', 'pdf-lib.min.js');
  const pdf = await openPdf(files[0]);
  const pages = pdf.getPages();
  if (!pages.length) throw new Error('الملف مفيهوش صفحات.');
  for (const [index, page] of pages.entries()) {
    progress(report, index + 1, pages.length);
    const label = String(start + index);
    const display = numberStyle === 'arabic' ? label.replace(/\d/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]) : label;
    const image = await labelImage(pdf, display, true);
    const view = visiblePage(page);
    const height = Math.min(23, view.height * .15, view.width * .55 * image.height / image.width);
    const width = height * image.width / image.height;
    const margin = Math.min(16, view.height * .07);
    const y = numberPlace === 'top' ? view.height - margin - height : margin;
    page.drawImage(image, {
      ...view.toPage((view.width - width) / 2, y), width, height, rotate: degrees(view.rotation),
    });
  }
  return makePdf(await pdf.save({ updateFieldAppearances: false }), baseName(files[0]) + '-مرقّم');
}

async function watermarkPages({ files, watermark, angle, opacity, report }) {
  const label = watermark.trim();
  if (!label || label.length > 90) throw new Error('اكتب نص العلامة المائية من حرف إلى ٩٠ حرف.');
  const { degrees } = await engine('PDFLib', 'pdf-lib.min.js');
  const pdf = await openPdf(files[0]);
  const pages = pdf.getPages();
  if (!pages.length) throw new Error('الملف مفيهوش صفحات.');
  const image = await labelImage(pdf, label);
  const radians = angle * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  for (const [index, page] of pages.entries()) {
    progress(report, index + 1, pages.length);
    const view = visiblePage(page);
    const scale = Math.min(
      view.width * .82 / (image.width * cosine + image.height * sine),
      view.height * .74 / (image.width * sine + image.height * cosine),
      Math.min(view.width, view.height) * .18 / image.height,
    );
    const { width, height } = image.scale(scale);
    const x = (view.width - width * cosine + height * sine) / 2;
    const y = (view.height - width * sine - height * cosine) / 2;
    page.drawImage(image, { ...view.toPage(x, y), width, height, opacity, rotate: degrees(view.rotation + angle) });
  }
  return makePdf(await pdf.save({ updateFieldAppearances: false }), baseName(files[0]) + '-علامة-مائية');
}

const compressionPresets = {
  small: { scale: 1.25, quality: .5 },
  balanced: { scale: 1.67, quality: .68 },
  high: { scale: 2.08, quality: .83 },
};

async function compress({ files, compression, report }) {
  const source = files[0];
  const preset = compressionPresets[compression];
  const output = await newPdf(baseName(source));
  return withPreview(source, async document => {
    for (let index = 1; index <= document.numPages; index++) {
      progress(report, index, document.numPages);
      const original = await document.getPage(index);
      const { width, height } = original.getViewport({ scale: 1 });
      const canvas = await rasterize(original, preset.scale);
      const jpeg = await encodeCanvas(canvas, 'image/jpeg', preset.quality);
      original.cleanup();
      const image = await output.embedJpg(await jpeg.arrayBuffer());
      output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    }
    const bytes = await output.save();
    if (bytes.length >= source.size) {
      throw new Error('الإعداد ده ما قلّلش حجم الملف. جرّب «أقل حجم» لو محتاج تضغطه أكتر.');
    }
    const saved = (1 - bytes.length / source.size).toLocaleString('ar-EG', {
      style: 'percent',
      maximumFractionDigits: 1,
    });
    return { ...makePdf(bytes, baseName(source) + '-مضغوط'), summary: 'حجم الملف قلّ بنسبة ' + saved + '.' };
  });
}

const operations = { merge, split, organize, images, render, text, number: numberPages, watermark: watermarkPages, compress };
export function runTool(id, settings) {
  return operations[id](settings);
}
