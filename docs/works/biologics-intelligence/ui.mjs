import { expected, csvString, limit } from './lib/math.mjs';
export const $ = (q, root = document) => root.querySelector(q);
export const $$ = (q, root = document) => [...root.querySelectorAll(q)];
export const app = {
  lang: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh',
  page: 'structure',
  states: {},
  clean: [],
  refresh: () => {},
  assets: new Map(),
  report: null,
};
export const t = (zh, en) => (app.lang === 'zh' ? zh : en);
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  );
export const fixed = (x, n = 2) => (Number.isFinite(x) ? x.toFixed(n) : '—');
export const num = (x, n = 0) =>
  Number.isFinite(x) ? x.toLocaleString('en-US', { maximumFractionDigits: n }) : '—';
export const pct = (x, n = 1) => (Number.isFinite(x) ? fixed(x * 100, n) + '%' : '—');
export const diff = (x, n = 2) => (Number.isFinite(x) ? (x > 0 ? '+' : '') + fixed(x, n) : '—');
export const zz = () => app.lang === 'zh';
const glyphs = {
  structure: 'M5 3l4 4v4l3 3 3-3V7l4-4 M2 6l4 4v3l4 4v5h4v-5l4-4v-3l4-4 M9 7L6 10m9-3 3 3',
  reference: 'M3 12l9-5 9 5-9 5z M3 7l9-5 9 5 M3 17l9 5 9-5',
  sequence: 'M4 3c0 5 3 7 8 9s8 4 8 9M20 3c0 5-3 7-8 9s-8 4-8 9M6 6h12M8 9h8M8 15h8M6 18h12',
  repertoire:
    'M5 4h4v4H5z M15 4h4v4h-4z M2 16h4v4H2z M10 16h4v4h-4z M18 16h4v4h-4z M7 8v4h10V8M4 16v-4h16v4m-8-4v4',
  proteomics: 'M3 20h18M4 15v-3m4 5V7m4 7V3m4 14v-7m4 5v-2',
  sec: 'M2 18h3c2.5 0 1.6-6 4-6s1.5 6 3.5 6C15 18 13 4 16 4s1 14 5.5 14',
  mass: 'M2 20h20M3 16v-3m3 3V7m3 9v-5m3 5V3m3 13V9m3 7v-5m3 5v-2',
  kinetics: 'M3 4v16h18M5 16C6 6 8 6 12 6c1 5 4 8 9 9M5 18c2-7 4-7 7-7 1 4 4 6 9 7',
  stability: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6',
  sources: 'M5 3h14v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v18 M10 8h6m-6 4h4',
  download: 'M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5',
  upload: 'M12 16V4M8 8l4-4 4 4M4 15v5h16v-5',
  close: 'M5 5l14 14M19 5 5 19',
  menu: 'M3 5h18M3 12h18M3 19h18',
  globe: 'M3 12h18M12 3a9 9 0 1 0 .01 0M12 3c-6 5-6 13 0 18 6-5 6-13 0-18',
  lock: 'M6 10h12a1 1 0 0 1 1 1v9H5v-9a1 1 0 0 1 1-1M8 10V7a4 4 0 0 1 8 0v3M12 14v2',
  check: 'M4 12l5 5L20 6',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  chev: 'M6 9l6 6 6-6',
  reset: 'M4 9a8.5 8.5 0 1 1 1 8M4 3v6h6',
  spin: 'M7 10c-3 1-5 2-5 4 0 3 6 5 10 5s10-2 10-5c0-2-2-3-5-4M12 3v12M9 6l3-3 3 3',
  fullscreen: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
  play: 'M7 4v16l13-8z',
  pause: 'M8 5v14M16 5v14',
  info: 'M12 3a9 9 0 1 0 .01 0M12 11v5M12 7v.5',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  lens: 'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
  focus: 'M12 5a7 7 0 1 0 .01 0M12 2v5m0 10v5M2 12h5m10 0h5',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 .01 0',
  bar: 'M3 21V3m0 18h18M7 16h5M7 7h13M7 11h9',
  swap: 'M4 7h16l-4-4M20 17H4l4 4',
  alert: 'M12 3 2 21h20zM12 10v4m0 3v.3',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  link: 'M10 6l1.7-1.7a5 5 0 0 1 7.1 7.1L17 13M7 11l-1.8 1.6a5 5 0 0 0 7.1 7.1L14 18M8 16l8-8',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  list: 'M4 6h.3M8 6h12M4 12h.3M8 12h12M4 18h.3M8 18h12',
};
export function icon(name, size = 18) {
  return (
    '<svg class="icon" aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    glyphs[name] +
    '"/></svg>'
  );
}
export function btn(id, label, glyph, kind = '') {
  return (
    '<button type="button" id="' +
    id +
    '" class="btn ' +
    kind +
    '">' +
    (glyph ? icon(glyph) : '') +
    esc(label) +
    '</button>'
  );
}
export function ib(id, label, glyph) {
  return (
    '<button type="button" class="ib" id="' +
    id +
    '" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '">' +
    icon(glyph) +
    '</button>'
  );
}
export function select(id, items, value, label = '', cls = '') {
  return (
    '<label class="select ' +
    cls +
    '">' +
    (label ? '<span>' + esc(label) + '</span>' : '') +
    '<span class="selectbox"><select id="' +
    id +
    '" aria-label="' +
    esc(label || id) +
    '">' +
    items
      .map(
        ([v, l]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (String(v) === String(value) ? 'selected' : '') +
          '>' +
          esc(l) +
          '</option>',
      )
      .join('') +
    '</select>' +
    icon('chev', 16) +
    '</span></label>'
  );
}
export function seg(id, items, value, label = '') {
  return (
    '<div id="' +
    id +
    '" class="seg" role="group" aria-label="' +
    esc(label || id) +
    '">' +
    items
      .map(
        ([k, l]) =>
          '<button type="button" data-value="' +
          esc(k) +
          '" aria-pressed="' +
          (String(k) === String(value)) +
          '">' +
          esc(l) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
export function rangeField(id, label, value, min, max, step, unit = '', digits = 0) {
  return (
    '<label class="range" for="' +
    id +
    '"><span>' +
    esc(label) +
    '<output>' +
    fixed(value, digits) +
    ' ' +
    esc(unit) +
    '</output></span><input type="range" id="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    value +
    '" data-unit="' +
    esc(unit) +
    '" data-digits="' +
    digits +
    '"></label>'
  );
}
export function numberField(id, label, v, min, max, step = 'any') {
  return (
    '<label class="nf"><span>' +
    esc(label) +
    '</span><input id="' +
    id +
    '" type="number" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    v +
    '" required></label>'
  );
}
export const check = (id, label, on) =>
  '<label class="check"><input id="' +
  id +
  '" type="checkbox" ' +
  (on ? 'checked' : '') +
  '>' +
  esc(label) +
  '</label>';
export const badge = (s, k = '') => '<span class="badge ' + k + '">' + esc(s) + '</span>';
export const small = (s) => '<span class="sub">' + esc(s) + '</span>';
export const dot = (s, c) => '<span class="legend"><i style="--c:' + c + '"></i>' + esc(s) + '</span>';
export const title = (name, tools = '', desc = '') =>
  '<div class="section-title"><div><h2>' +
  esc(name) +
  '</h2>' +
  (desc ? '<p>' + esc(desc) + '</p>' : '') +
  '</div><div class="row">' +
  tools +
  '</div></div>';
export const metric = (label, value, unit = '', note = '') =>
  '<div class="metric"><span>' +
  esc(label) +
  '</span><div><b>' +
  esc(value) +
  '</b>' +
  (unit ? '<em>' + esc(unit) + '</em>' : '') +
  '</div>' +
  (note ? '<small>' + esc(note) + '</small>' : '') +
  '</div>';
export const metrics = (items, cls = '') =>
  '<div class="metrics ' + cls + '">' + items.map((a) => metric(...a)).join('') + '</div>';
export const panel = (content, cls = '') =>
  '<section class="panel ' + cls + '">' + content + '</section>';
export const notice = (s, kind = '') =>
  '<div class="notice ' +
  kind +
  '">' +
  icon(kind === 'warn' ? 'alert' : 'info', 17) +
  '<span>' +
  esc(s) +
  '</span></div>';
export const link = (url, name) =>
  '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(name) + '</a>';
export const source = (body) =>
  '<div class="source">' + icon('link', 16) + '<div>' + body + '</div></div>';
export const heading = (name, desc, controls = '') =>
  '<div class="heading"><div><h1>' +
  esc(name) +
  '</h1><p>' +
  esc(desc) +
  '</p></div><div class="row actions">' +
  controls +
  '</div></div>';
export const split = (left, right, cls = '') =>
  '<div class="split ' + cls + '">' + left + right + '</div>';
export const table = (h, rows, cls = '') =>
  '<div class="table-wrap"><table class="' +
  cls +
  '"><thead><tr>' +
  h.map((x) => '<th>' + esc(x) + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows.map((r) => '<tr>' + r.map((x) => '<td>' + esc(x) + '</td>').join('') + '</tr>').join('') +
  '</tbody></table></div>';
export const bullets = (list) =>
  '<ul class="details">' + list.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>';
export const chart = (id, height, label, cls = '') =>
  '<div id="' +
  id +
  '" role="group" aria-label="' +
  esc(label) +
  '" class="chart ' +
  cls +
  '" style="--height:' +
  height +
  'px"></div>';
export const row = (...a) => '<div class="row">' + a.join('') + '</div>';
export const on = (q, event, fn, root = document) => {
  const el = typeof q === 'string' ? $(q, root) : q;
  if (el) el.addEventListener(event, fn);
  return el;
};
export const click = (id, fn) => on('#' + id, 'click', fn);
export function bindSegments(id, fn) {
  $$('#' + id + ' [data-value]').forEach((el) => on(el, 'click', () => fn(el.dataset.value)));
}
export const setState = (s, next) => {
  Object.assign(s, next);
  app.refresh();
};
export function bind(s, spec) {
  for (const [id, key, type] of spec) {
    const el = $('#' + id);
    if (!el) continue;
    if (el.classList.contains('seg'))
      bindSegments(id, (v) => setState(s, { [key]: type === 'n' ? +v : v }));
    else
      on(el, 'change', () =>
        setState(s, {
          [key]: el.type === 'checkbox' ? el.checked : type === 'n' ? +el.value : el.value,
        }),
      );
  }
}
export function clean(fn) {
  app.clean.push(fn);
}
export const updateReport = (v) => {
  app.report = v;
  $('#export').disabled = !v;
};
export function save(name, content, type = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const saveCsv = (name, head, rows) =>
  save(name, '\ufeff' + csvString(head, rows), 'text/csv;charset=utf-8');
export async function fingerprint(d) {
  const source = typeof d === 'string' ? new TextEncoder().encode(d) : d;
  if (!globalThis.crypto?.subtle) return null;
  const v = await crypto.subtle.digest('SHA-256', source);
  return [...new Uint8Array(v)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function fetchSet(name) {
  if (!app.assets.has(name)) {
    const resp = await fetch('./data/' + name + '.json');
    expected(resp.ok, 'load');
    const bytes = await resp.arrayBuffer(),
      hash = await fingerprint(bytes);
    if (name !== 'manifest') {
      const all = await fetchSet('manifest');
      expected(
        all[name + '.json']?.bytes === bytes.byteLength &&
          (!hash || hash === all[name + '.json'].sha256),
        'digest',
      );
    }
    app.assets.set(name, JSON.parse(new TextDecoder().decode(bytes)));
  }
  return app.assets.get(name);
}
export const data = (k) => app.assets.get(k);
export function modal(name, body, cls = '') {
  const d = $('#dialog');
  if (d.open) d.close();
  d.className = cls;
  d.innerHTML =
    '<div class="modal-title"><h2 id="modal-label">' +
    esc(name) +
    '</h2>' +
    ib('close', t('关闭', 'Close'), 'close') +
    '</div><div class="modal-body">' +
    body +
    '</div>';
  d.showModal();
  click('close', () => d.close());
  return d;
}
export function message(e) {
  const texts = {
    number: ['需要有限的数值，不能有空值或文本', 'Expected a finite number with no blanks'],
    size: ['输入超出支持的大小或行数', 'Unsupported input size or row count'],
    delimiter: ['字段分隔或引号有误', 'Invalid delimiter, quoting or field count'],
    header: ['表头缺失、重复或大小写不匹配', 'Missing, duplicate or incorrectly capitalized headers'],
    id: ['标题为空、重名或过长', 'Missing, duplicate or overlong identifier'],
    aa: [
      '仅支持 20 种标准氨基酸单字母，不接受缺口或终止符',
      'Use the 20 standard amino acids only, without gaps or stop codons',
    ],
    short: ['每条序列至少需要 3 个残基', 'At least 3 residues per sequence required'],
    points: ['有效数据点不足', 'Too few usable points'],
    coverage: [
      '可对应的残基不足。请核对参考条目和链',
      'Insufficient residue coverage. Check the chain and reference',
    ],
    duplicate: ['标识缺失或重复，需先消除歧义', 'Missing or duplicate identifier'],
    pdb: [
      '没有有效的标准蛋白 Cα 坐标或 PDB 列格式有误',
      'No usable protein Cα coordinates or invalid PDB columns',
    ],
    heavy: ['没有可用的 IGH 注释', 'No valid IGH annotation'],
    signal: ['区间内缺少可积分的正信号', 'No usable positive signal in the window'],
    window: ['请检查积分边界或相位时长', 'Check window boundaries or phase durations'],
    order: ['横轴须严格递增，不可重复', 'Axis values must strictly increase without duplicates'],
    range: ['参数或测量值超出支持范围', 'Parameter or measurement out of range'],
    positive: [
      '峰面积须为正数，缺测不能用 0 替代',
      'Areas must be positive. Do not substitute zero for missing values',
    ],
    convergence: [
      '未在限定步数内收敛，请核对相位与量纲',
      'Fit did not converge. Check phase times and units',
    ],
    phase: [
      '每条曲线至少需要 3 个基线点及结合和解离各 6 个可用点',
      'Each trace needs 3 baseline and 6 usable points per kinetic phase',
    ],
    series: ['需要 3 到 32 组独立浓度', 'Provide 3–32 distinct concentrations'],
    classes: ['最多支持 12 个分组', 'Up to 12 groups supported'],
    anchor: [
      '参照组未通过筛选，请放宽 CV 或关闭校正',
      'No retained reference items. Relax CV or turn off centering',
    ],
    digest: [
      '数据校验失败，计算已停止。请检查文件版本',
      'Data integrity check failed. Check the local bundle version',
    ],
    load: [
      '数据读入失败，请通过 HTTP 启动并检查文件',
      'Cannot load data. Serve over HTTP and check the files',
    ],
    input: ['请选择文件或粘贴数据', 'Choose a file or paste data'],
    bad: ['无法完成计算，请检查输入数据和参数', 'Unable to compute. Check the input and parameters'],
  };
  const str = t(...(texts[e?.code] || texts.bad));
  return (e?.line ? t('第 ' + e.line + ' 行 · ', 'Line ' + e.line + ' · ') : '') + str;
}
export function importData({
  name,
  desc,
  keys,
  parse,
  accept,
  fields,
  example,
  limitBytes = 5000000,
  after,
}) {
  fields = fields || [t('输入数据', 'Input')];
  const id = app.page;
  const body =
    '<p>' +
    esc(desc) +
    '</p>' +
    (keys ? '<pre class="schema">' + esc(keys) + '</pre>' : '') +
    fields
      .map(
        (label, i) =>
          '<div class="file-row"><label for="in' +
          i +
          '">' +
          esc(label) +
          '</label><input type="file" id="file' +
          i +
          '" accept="' +
          (accept || '.csv,.tsv,.txt') +
          '"></div><textarea id="in' +
          i +
          '" spellcheck="false" autocapitalize="off" placeholder="' +
          t('粘贴数据或选择本地文件', 'Paste data or select a local file') +
          '"></textarea>',
      )
      .join('') +
    '<div role="alert" id="input-error"></div>' +
    notice(
      t(
        '文件只在当前浏览器内存中计算。请使用可公开或已脱敏的数据。',
        'Files stay in this browser session. Use public or de-identified data.',
      ),
    ) +
    '<div class="row end">' +
    (example ? btn('example', t('载入公开示例', 'Load example'), 'file') : '') +
    btn('compute', t('核验并计算', 'Validate & run'), 'check', 'primary') +
    '</div>';
  const dlg = modal(name, body, 'import');
  const runButton = $('#compute', dlg),
    errorBox = $('#input-error', dlg);
  let pending = 0;
  const inputs = fields.map((_, i) => $('#in' + i));
  for (const [i, area] of inputs.entries()) {
    const el = $('#file' + i);
    on(el, 'change', async () => {
      const f = el.files[0];
      if (!f) return;
      area.value = '';
      $('#input-error', dlg).textContent = '';
      if (f.size > limitBytes) {
        $('#input-error', dlg).textContent = message({ code: 'size' });
        return;
      }
      pending++;
      runButton.disabled = true;
      try {
        const value = await f.text();
        if (el.files[0] === f && area.isConnected) area.value = value;
      } catch {
        errorBox.textContent = message({ code: 'input' });
      } finally {
        pending--;
        runButton.disabled = pending > 0;
      }
    });
  }
  if (example)
    click('example', () => {
      example().forEach((s, i) => {
        $('#file' + i).value = '';
        inputs[i].value = s;
      });
      $('#input-error').textContent = '';
    });
  click('compute', async () => {
    const run = $('#compute', dlg);
    run.disabled = true;
    try {
      const raw = inputs.map((a) => a.value);
      expected(
        raw.every((s) => s.trim()),
        'input',
      );
      expected(
        raw.every((s) => new TextEncoder().encode(s).length <= limitBytes),
        'size',
      );
      const out = await parse(...raw);
      const hashes = await Promise.all(raw.map(fingerprint));
      if (!dlg.open || app.page !== id || !run.isConnected) return;
      dlg.close();
      after(out, hashes);
    } catch (e) {
      if (run.isConnected) {
        $('#input-error', dlg).textContent = message(e);
        run.disabled = false;
      }
    }
  });
}
export function paged(
  id,
  headers,
  rows,
  { size = 8, pick, filter = true, label = '', current = null } = {},
) {
  const box = $('#' + id);
  if (!box) return;
  let all = rows.map((r, i) => ({ r, i })),
    page = 0,
    sort = -1,
    up = true,
    word = '';
  box.innerHTML =
    '<div class="row page-head">' +
    (filter
      ? '<label class="search">' +
        icon('lens', 16) +
        '<input type="search" aria-label="' +
        t('筛选结果', 'Filter') +
        '" placeholder="' +
        esc(label || t('筛选结果', 'Filter rows')) +
        '"></label>'
      : '') +
    '<div class="row pager"></div></div><div class="table-wrap"><table><thead><tr></tr></thead><tbody></tbody></table></div>';
  const th = $('thead tr', box),
    body = $('tbody', box),
    pager = $('.pager', box);
  function paint() {
    const result = word
      ? all.filter((x) => x.r.some((s) => String(s).toLowerCase().includes(word)))
      : [...all];
    if (sort >= 0)
      result.sort((a, b) => {
        const x = a.r[sort],
          y = b.r[sort];
        const a1 = Number(String(x).replace(/[%+,]/g, '')),
          b1 = Number(String(y).replace(/[%+,]/g, ''));
        return (
          (up ? 1 : -1) *
          (Number.isFinite(a1 + b1)
            ? a1 - b1
            : String(x).localeCompare(String(y), undefined, { numeric: true }))
        );
      });
    const pages = Math.max(1, Math.ceil(result.length / size));
    page = limit(page, 0, pages - 1);
    pager.innerHTML =
      '<span>' +
      num(result.length) +
      t(' 项', ' rows') +
      ' · ' +
      (page + 1) +
      ' / ' +
      pages +
      '</span>' +
      ib(id + 'p', t('上一页', 'Previous'), 'prev') +
      ib(id + 'n', t('下一页', 'Next'), 'next');
    const controls = $$('button', pager);
    controls[0].disabled = page === 0;
    controls[1].disabled = page + 1 >= pages;
    on(controls[0], 'click', () => {
      page--;
      paint();
    });
    on(controls[1], 'click', () => {
      page++;
      paint();
    });
    th.innerHTML = headers
      .map(
        (h, j) =>
          '<th aria-sort="' +
          (j === sort ? (up ? 'ascending' : 'descending') : 'none') +
          '"><button>' +
          esc(h) +
          (j === sort ? (up ? ' ▴' : ' ▾') : '') +
          '</button></th>',
      )
      .join('');
    $$('button', th).forEach((el, j) =>
      on(el, 'click', () => {
        up = j === sort ? !up : true;
        sort = j;
        page = 0;
        paint();
      }),
    );
    body.innerHTML =
      result
        .slice(page * size, (page + 1) * size)
        .map(
          ({ r, i }) =>
            '<tr data-i="' +
            i +
            '" ' +
            (pick ? 'tabindex="0" class="pick ' + (current === i ? 'current' : '') + '"' : '') +
            '>' +
            r.map((s) => '<td>' + esc(s) + '</td>').join('') +
            '</tr>',
        )
        .join('') ||
      '<tr><td colspan="' + headers.length + '">' + t('没有匹配项', 'No matching rows') + '</td></tr>';
    if (pick)
      $$('tr[data-i]', body).forEach((el) => {
        const choose = () => {
          current = +el.dataset.i;
          pick(current);
          paint();
        };
        on(el, 'click', choose);
        on(el, 'keydown', (e) => {
          if (e.key === 'Enter') choose();
        });
      });
  }
  on($('input', box), 'input', (e) => {
    word = e.target.value.trim().toLowerCase();
    page = 0;
    paint();
  });
  paint();
}
