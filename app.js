import { openPdf, openPreview, runTool, previewPage } from './pdf-tools.js?v=1.1';

const tools = [
  { id: 'merge', title: 'دمج ملفات PDF', description: 'اجمع أكتر من ملف في PDF واحد.', action: 'ادمج الملفات', multiple: true },
  { id: 'split', title: 'تقسيم PDF', description: 'استخرج صفحات محددة أو اقسم الملف.', action: 'قسّم الملف' },
  { id: 'organize', title: 'ترتيب الصفحات', description: 'عاين الصفحات ورتّبها أو دوّرها أو احذفها.', action: 'احفظ الترتيب' },
  { id: 'images', title: 'الصور إلى PDF', description: 'حوّل صور JPG وPNG لصفحات في ملف واحد.', action: 'حوّل الصور', multiple: true, images: true },
  { id: 'render', title: 'PDF إلى صور', description: 'نزّل الصفحات كصور JPG أو PNG.', action: 'حوّل الصفحات' },
  { id: 'text', title: 'استخراج النص', description: 'احفظ النص القابل للتحديد في ملف TXT.', action: 'استخرج النص' },
  { id: 'number', title: 'ترقيم الصفحات', description: 'ضيف أرقام الصفحات بالعربي أو الإنجليزي.', action: 'رقّم الصفحات' },
  { id: 'watermark', title: 'علامة مائية', description: 'ضيف اسمك أو عبارة زي «نسخة للمراجعة».', action: 'ضيف العلامة المائية' },
  { id: 'compress', title: 'ضغط PDF مصوّر', description: 'قلّل حجم ملفات السكانر والصور.', action: 'اضغط الملف' },
];

const iconPaths = {
  merge: '<path d="M5 3h7v6H5zM12 15h7v6h-7zM8 9v6a3 3 0 0 0 3 3h1M16 4v7m-3-3 3 3 3-3"/>',
  split: '<path d="M9 3h6v6H9zM4 15h5v6H4zM15 15h5v6h-5zM12 9v3m-6 3v-2a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v2"/>',
  organize: '<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><path d="M15 18h6m-3-3 3 3-3 3"/>',
  images: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 17 5-5 4 4 4-6 5 7"/><circle cx="8" cy="9" r="1"/>',
  render: '<rect x="7" y="6" width="14" height="15" rx="2"/><path d="M16 3H5a2 2 0 0 0-2 2v11m4 2 5-5 3 3 2-2 4 4"/>',
  text: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
  number: '<path d="M8 4 5 20M17 4l-3 16M4 9h16M3 15h16"/>',
  watermark: '<path d="m5 17 11-11 3 3L8 20H5v-3ZM14 8l3 3M12 3H6a2 2 0 0 0-2 2v7m16 1v6a2 2 0 0 1-2 2h-6"/>',
  compress: '<path d="M4 4h5v5H4zM15 15h5v5h-5zM4 15h5v5H4zM15 4h5v5h-5zM9 9l2 2m2 2 2 2m-6 0 2-2m2-2 2-2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4m-4 4v2"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
};
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + iconPaths[name] + '</svg>';
}

const byId = id => document.getElementById(id);
const dialog = byId('workspace');
const input = byId('files');
const drop = byId('drop');
const close = byId('close');
const run = byId('run');
const fileList = byId('file-list');
const options = byId('options');
const notice = byId('notice');
const result = byId('result');

let active;
let files = [];
let pages = [];
let pdf;
let viewer;
let busy = false;
let resultUrl;
let pageObserver;
let draggedPage;
let thumbnailQueue = Promise.resolve();

for (const tool of tools) {
  const card = byId('tool-template').content.firstElementChild.cloneNode(true);
  card.querySelector('.tool-icon').dataset.icon = tool.id;
  card.querySelector('.tool-name').textContent = tool.title;
  card.querySelector('.tool-description').textContent = tool.description;
  card.addEventListener('click', () => showTool(tool));
  byId('tool-grid').append(card);
}
for (const element of document.querySelectorAll('[data-icon]')) {
  element.innerHTML = icon(element.dataset.icon);
}

function message(text = '', isError = false) {
  notice.textContent = text;
  notice.hidden = !text;
  notice.classList.toggle('error', isError);
}

function clearResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = undefined;
  result.replaceChildren();
  result.hidden = true;
}

function releaseDocument() {
  pageObserver?.disconnect();
  const previous = viewer;
  viewer = undefined;
  pdf = undefined;
  pages = [];
  if (previous) void previous.destroy().catch(() => {});
}

function showTool(tool) {
  clearResult();
  releaseDocument();
  active = tool;
  files = [];
  input.value = '';
  input.multiple = Boolean(tool.multiple);
  input.accept = tool.images ? '.jpg,.jpeg,.png,image/jpeg,image/png' : '.pdf,application/pdf';
  byId('workspace-title').textContent = tool.title;
  byId('workspace-description').textContent = tool.description;
  byId('pick-label').textContent = tool.images ? 'اختار الصور' : tool.multiple ? 'اختار ملفات PDF' : 'اختار ملف PDF';
  run.textContent = tool.action;
  options.replaceChildren();
  message();
  renderFiles();
  updateButtons();
  dialog.showModal();
  drop.focus();
}

function updateButtons() {
  const minimum = active?.id === 'merge' ? 2 : 1;
  run.disabled = busy || files.length < minimum || (active?.id === 'organize' && !pages.length);
  close.disabled = busy;
  drop.disabled = busy;
  for (const control of dialog.querySelectorAll('[data-mutable]')) {
    control.disabled = busy || control.dataset.unavailable === 'yes';
  }
}

function setBusy(value) {
  busy = value;
  dialog.setAttribute('aria-busy', String(value));
  updateButtons();
}

function button(text, label, action, unavailable = false) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'file-button';
  control.textContent = text;
  control.title = label;
  control.setAttribute('aria-label', label);
  control.dataset.mutable = '';
  control.dataset.unavailable = unavailable ? 'yes' : 'no';
  control.disabled = busy || unavailable;
  control.addEventListener('click', action);
  return control;
}

function move(items, from, to) {
  items.splice(to, 0, items.splice(from, 1)[0]);
}

function renderFiles() {
  fileList.replaceChildren();
  files.forEach((file, index) => {
    const row = document.createElement('li');
    row.className = 'file-row';
    const label = document.createElement('div');
    label.className = 'file-label';
    const name = document.createElement('bdi');
    name.textContent = file.name;
    const size = document.createElement('small');
    size.textContent = file.size >= 1048576
      ? (file.size / 1048576).toLocaleString('ar-EG', { maximumFractionDigits: 1 }) + ' م.ب.'
      : Math.ceil(file.size / 1024).toLocaleString('ar-EG') + ' ك.ب.';
    label.append(name, size);
    row.append(label);
    if (files.length > 1) {
      row.append(
        button('↑', 'قدّم ' + file.name, () => reorderFile(index, -1), index === 0),
        button('↓', 'أخّر ' + file.name, () => reorderFile(index, 1), index === files.length - 1),
      );
    }
    row.append(button('×', 'احذف ' + file.name, () => {
      files.splice(index, 1);
      if (!files.length) {
        releaseDocument();
        options.replaceChildren();
      }
      clearResult();
      message();
      renderFiles();
      updateButtons();
    }));
    fileList.append(row);
  });
}

function reorderFile(index, offset) {
  move(files, index, index + offset);
  clearResult();
  renderFiles();
  const row = fileList.children[index + offset];
  const controls = row.querySelectorAll('button:not(:disabled)');
  controls[0]?.focus();
}

function option(label, control, help) {
  const container = document.createElement('label');
  container.className = 'option';
  control.dataset.mutable = '';
  container.append(label, control);
  if (help) {
    const hint = document.createElement('small');
    hint.textContent = help;
    container.append(hint);
  }
  options.append(container);
}

function selectOption(label, id, choices) {
  const select = document.createElement('select');
  select.id = id;
  for (const [value, labelText] of choices) select.add(new Option(labelText, value));
  option(label, select);
}

function textOption(label, id, value, placeholder, maxLength, direction) {
  const field = document.createElement('input');
  field.type = 'text';
  field.id = id;
  field.value = value;
  field.placeholder = placeholder;
  field.maxLength = maxLength;
  field.dir = direction;
  option(label, field);
  return field;
}

function renderOptions() {
  options.replaceChildren();
  if (active.id === 'split') {
    const range = document.createElement('input');
    range.id = 'range';
    range.type = 'text';
    range.dir = 'ltr';
    range.placeholder = '١-٣، ٥، ٧-٩';
    const count = pdf.getPageCount();
    option('الصفحات المطلوبة (' + count.toLocaleString('ar-EG') + ' صفحة في الملف)', range,
      'اكتب رقم صفحة أو مدى. افصل بين المجموعات بفاصلة. لو سيبتها فاضية، كل صفحة هتتحفظ لوحدها.');
  }
  if (active.id === 'organize') {
    const list = document.createElement('ul');
    list.className = 'page-list';
    list.setAttribute('aria-label', 'ترتيب صفحات الملف');
    options.append(list);
    renderPages();
  }
  if (active.id === 'render') {
    selectOption('صيغة الصور', 'format', [['png', 'PNG'], ['jpeg', 'JPG']]);
    selectOption('الدقة', 'scale', [['1.5', 'عادية'], ['2.5', 'عالية']]);
  }
  if (active.id === 'images') {
    selectOption('مقاس الصفحة', 'page-size', [['natural', 'حسب أبعاد الصورة'], ['a4', 'A4']]);
  }
  if (active.id === 'number') {
    const start = textOption('رقم أول صفحة', 'first-number', '١', '١', 9, 'ltr');
    start.inputMode = 'numeric';
    selectOption('شكل الأرقام', 'number-style', [['arabic', '١، ٢، ٣'], ['latin', '1, 2, 3']]);
    selectOption('مكان الترقيم', 'number-place', [['bottom', 'منتصف أسفل الصفحة'], ['top', 'منتصف أعلى الصفحة']]);
  }
  if (active.id === 'watermark') {
    textOption('نص العلامة المائية', 'watermark-text', '', 'مثال: نسخة للمراجعة', 90, 'auto');
    selectOption('الاتجاه', 'watermark-angle', [['30', 'مائلة'], ['0', 'أفقية']]);
    selectOption('درجة الظهور', 'watermark-opacity', [['0.25', 'خفيفة'], ['0.45', 'متوسطة'], ['0.7', 'واضحة']]);
  }
  if (active.id === 'compress') {
    selectOption('الجودة بعد الضغط', 'compression', [['balanced', 'متوازنة'], ['small', 'أقل حجم'], ['high', 'أعلى جودة']]);
    const explanation = document.createElement('p');
    explanation.className = 'notice';
    explanation.textContent = 'النسخة المضغوطة بتتكوّن من صور للصفحات. النص فيها مش هيبقى قابل للبحث أو التحديد، والروابط مش هتشتغل.';
    options.append(explanation);
  }
}

function renderPages(focus) {
  const list = options.querySelector('.page-list');
  const scroll = list.scrollTop;
  list.replaceChildren();
  pageObserver?.disconnect();
  pageObserver = new IntersectionObserver(entries => {
    for (const entry of entries.filter(item => item.isIntersecting)) {
      pageObserver.unobserve(entry.target);
      const panel = entry.target;
      const page = pages.find(item => item.index === Number(panel.dataset.index));
      const document = viewer;
      if (!page || !document) continue;
      thumbnailQueue = thumbnailQueue.then(async () => {
        if (!panel.isConnected || document !== viewer) return;
        try {
          const canvas = await previewPage(document, page);
          if (panel.isConnected && document === viewer) panel.replaceChildren(canvas);
        } catch {
          if (panel.isConnected) panel.textContent = 'المعاينة غير متاحة';
        }
      });
    }
  }, { root: list });
  pages.forEach((page, index) => {
    const tile = document.createElement('li');
    tile.className = 'page-item';
    tile.dataset.page = page.index;
    tile.draggable = true;
    const panel = document.createElement('div');
    panel.className = 'thumbnail';
    panel.dataset.index = page.index;
    panel.textContent = 'معاينة';
    const label = 'صفحة ' + (page.index + 1).toLocaleString('ar-EG');
    const actions = document.createElement('div');
    actions.className = 'page-actions';
    const controls = [
      button('→', 'قدّم ' + label, () => changePage(index, index - 1, 0), index === 0),
      button('←', 'أخّر ' + label, () => changePage(index, index + 1, 1), index === pages.length - 1),
      button('↻', 'دوّر ' + label, () => {
        page.turn = (page.turn + 90) % 360;
        clearResult();
        renderPages([page.index, 2]);
      }),
      button('×', 'احذف ' + label, () => {
        pages.splice(index, 1);
        clearResult();
        renderPages([pages[Math.min(index, pages.length - 1)].index, 3]);
      }, pages.length === 1),
    ];
    actions.append(...controls);
    tile.append(panel, label, actions);
    tile.addEventListener('dragstart', event => {
      if (busy) return event.preventDefault();
      draggedPage = page.index;
      event.dataTransfer.setData('text/plain', String(page.index));
      event.dataTransfer.effectAllowed = 'move';
    });
    tile.addEventListener('dragover', event => {
      if (draggedPage === undefined || busy) return;
      event.preventDefault();
      tile.classList.add('dragover');
    });
    tile.addEventListener('dragleave', () => tile.classList.remove('dragover'));
    tile.addEventListener('dragend', () => {
      draggedPage = undefined;
      tile.classList.remove('dragover');
    });
    tile.addEventListener('drop', event => {
      if (draggedPage === undefined || busy) return;
      event.preventDefault();
      const from = pages.findIndex(item => item.index === draggedPage);
      draggedPage = undefined;
      if (from >= 0) changePage(from, index);
    });
    list.append(tile);
    pageObserver.observe(panel);
  });
  list.scrollTop = scroll;
  if (focus) {
    const tile = list.querySelector('[data-page="' + focus[0] + '"]');
    const controls = tile?.querySelectorAll('button');
    const preferred = controls?.[focus[1]];
    (preferred && !preferred.disabled ? preferred : tile?.querySelector('button:not(:disabled)'))?.focus();
  }
}

function changePage(from, to, control) {
  const index = pages[from].index;
  move(pages, from, to);
  clearResult();
  renderPages(control === undefined ? undefined : [index, control]);
}

function validFile(file) {
  return file.size > 0 && (active.images
    ? /\.(png|jpe?g)$/i.test(file.name) || /^image\/(png|jpeg)$/.test(file.type)
    : /\.pdf$/i.test(file.name) || file.type === 'application/pdf');
}

async function addFiles(incoming) {
  if (busy || !incoming.length) return;
  const valid = incoming.filter(validFile);
  if (!valid.length) {
    message(active.images ? 'اختار صور بصيغة JPG أو PNG.' : 'اختار ملف PDF صالح.', true);
    return;
  }
  clearResult();
  const skipped = valid.length !== incoming.length || (!active.multiple && valid.length > 1);
  if (active.multiple) {
    files.push(...valid);
  } else {
    releaseDocument();
    files = [valid[0]];
  }
  renderFiles();
  message();
  setBusy(true);
  try {
    if (active.id === 'split' || active.id === 'organize') {
      message('بنقرأ الملف…');
      pdf = await openPdf(files[0]);
    }
    if (active.id === 'organize') {
      viewer = await openPreview(files[0]);
      pages = pdf.getPageIndices().map(index => ({ index, turn: 0 }));
      if (!pages.length) throw new Error('الملف مفيهوش صفحات.');
    }
    renderOptions();
    message(skipped ? 'اتضافت الملفات المناسبة للأداة.' : '');
  } catch (error) {
    releaseDocument();
    files = [];
    options.replaceChildren();
    renderFiles();
    message(error.message, true);
  } finally {
    setBusy(false);
  }
}

input.addEventListener('change', () => {
  void addFiles([...input.files]);
  input.value = '';
});
drop.addEventListener('click', () => input.click());
for (const event of ['dragenter', 'dragover']) {
  drop.addEventListener(event, item => {
    item.preventDefault();
    if (!busy) drop.classList.add('dragover');
  });
}
drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
drop.addEventListener('drop', event => {
  event.preventDefault();
  drop.classList.remove('dragover');
  void addFiles([...event.dataTransfer.files]);
});
close.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
dialog.addEventListener('close', () => {
  releaseDocument();
  clearResult();
  files = [];
  fileList.replaceChildren();
  options.replaceChildren();
});
options.addEventListener('input', clearResult);

run.addEventListener('click', async () => {
  clearResult();
  setBusy(true);
  message('بنجهّز الملف…');
  try {
    const output = await runTool(active.id, {
      files, pdf, pages,
      range: byId('range')?.value,
      format: byId('format')?.value,
      scale: Number(byId('scale')?.value),
      pageSize: byId('page-size')?.value,
      firstNumber: byId('first-number')?.value,
      numberStyle: byId('number-style')?.value,
      numberPlace: byId('number-place')?.value,
      watermark: byId('watermark-text')?.value,
      angle: Number(byId('watermark-angle')?.value),
      opacity: Number(byId('watermark-opacity')?.value),
      compression: byId('compression')?.value,
      report: message,
    });
    resultUrl = URL.createObjectURL(output.blob);
    const detail = document.createElement('span');
    detail.textContent = output.summary ?? 'ملفك جاهز للتنزيل.';
    const download = document.createElement('a');
    download.href = resultUrl;
    download.download = output.name;
    download.textContent = 'نزّل ' + output.name;
    download.dir = 'auto';
    result.append(detail, download);
    result.hidden = false;
    message();
    download.focus();
  } catch (error) {
    message(error.message || 'حصل خطأ أثناء المعالجة. جرّب ملف تاني.', true);
  } finally {
    setBusy(false);
  }
});
