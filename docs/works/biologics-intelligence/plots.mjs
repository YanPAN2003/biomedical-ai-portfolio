import { $, on, clean, t, esc, fixed } from './ui.mjs';
import { limit, range } from './lib/math.mjs';
export const palette = [
  '#007e79',
  '#7853c4',
  '#d36138',
  '#2a6fa9',
  '#ae4f92',
  '#86721e',
  '#597b48',
  '#bb3855',
  '#3d62b7',
  '#168b95',
  '#985129',
  '#676c89',
  '#cd6637',
];
const round = (x) => Math.round(x * 10) / 10;
function step(a, b, target) {
  const gap = Math.max(1e-16, (b - a) / target),
    base = 10 ** Math.floor(Math.log10(gap));
  return ([1, 2, 2.5, 5, 10].find((i) => i * base >= gap - 1e-15) || 10) * base;
}
function label(v) {
  if (Math.abs(v) < 1e-12) return '0';
  if (Math.abs(v) >= 1e5 || Math.abs(v) < 0.001) return v.toExponential(1);
  return String(+v.toFixed(4));
}
function nearest(a, x) {
  let l = 0,
    r = a.length;
  while (l < r) {
    let m = (l + r) >> 1;
    if (a[m][0] < x) l = m + 1;
    else r = m;
  }
  return l === 0 ? 0 : l === a.length || x - a[l - 1][0] <= a[l][0] - x ? l - 1 : l;
}
/** Each series uses sorted [x,y,rowKey?] coordinates unless kind is scatter. */
export function plot(id, opts) {
  const el = typeof id === 'string' ? $('#' + id) : id;
  if (!el) return;
  el._destroyPlot?.();
  let data = opts.series.filter((s) => s.points?.length);
  if (!data.length) {
    el.innerHTML = '<div class="empty">' + t('没有有效数据', 'No valid data') + '</div>';
    return;
  }
  let shape,
    hover = false,
    pinned = opts.marker ?? null,
    pointerIndex = 0;
  const clipId = 'plot-' + el.id;
  el.innerHTML =
    '<svg role="img" aria-label="' +
    esc(el.getAttribute('aria-label')) +
    '" tabindex="0" xmlns="http://www.w3.org/2000/svg"></svg><div class="tip" hidden></div>';
  const svg = $('svg', el),
    tip = $('.tip', el);
  const bounds = [Infinity, -Infinity, Infinity, -Infinity];
  for (const s of data)
    for (const [x, y] of s.points) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.max(bounds[1], x);
      bounds[2] = Math.min(bounds[2], y);
      bounds[3] = Math.max(bounds[3], y);
    }
  let [x0, x1] = opts.xlim || bounds.slice(0, 2),
    [y0, y1] = opts.ylim || bounds.slice(2);
  if (!Number.isFinite(x0 + x1 + y0 + y1)) return;
  if (x0 === x1) {
    x0--;
    x1++;
  }
  if (y0 === y1) {
    y0 -= 0.1;
    y1 += 0.1;
  }
  if (opts.base) {
    y0 = Math.min(y0, 0);
    y1 = Math.max(y1, 0);
  }
  if (!opts.ylim) {
    const d = (y1 - y0) * 0.09;
    if (y0 !== 0) y0 -= d;
    y1 += d;
  }
  function render() {
    const w = Math.round(el.clientWidth),
      h = Math.round(el.clientHeight);
    if (!w || !h) return;
    const left = opts.left || 48,
      right = w - 15,
      top = opts.ylabel ? 29 : 16,
      bottom = h - (opts.xlabel ? 49 : 27);
    const X = (x) => left + ((right - left) * (x - x0)) / (x1 - x0),
      Y = (y) => bottom - ((bottom - top) * (y - y0)) / (y1 - y0);
    shape = { X, Y, left, right, top, bottom, w, h };
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('width', w);
    svg.setAttribute('height', h);
    const text = (x, y, s, anchor = 'start', col = '#627589', extra = '') =>
      '<text x="' +
      round(x) +
      '" y="' +
      round(y) +
      '" text-anchor="' +
      anchor +
      '" fill="' +
      col +
      '" font-size="12" ' +
      extra +
      '>' +
      esc(s) +
      '</text>';
    let html =
      '<defs><clipPath id="' +
      clipId +
      '"><rect x="' +
      left +
      '" y="' +
      top +
      '" width="' +
      (right - left) +
      '" height="' +
      (bottom - top) +
      '"/></clipPath></defs><g font-family="Inter, Arial, sans-serif">';
    if (opts.ylabel) html += text(left, 14, opts.ylabel, 'start', '#445569', 'font-weight="600"');
    if (opts.xlabel) html += text((left + right) / 2, h - 5, opts.xlabel, 'middle', '#52667b');
    const sy = step(y0, y1, Math.max(2, (bottom - top) / 37)),
      sx = step(x0, x1, Math.max(2, (right - left) / 63));
    const grid = (x, y, x2, y2, col, dash = '', width = 1) =>
      '<path d="M' +
      round(x) +
      ' ' +
      round(y) +
      'L' +
      round(x2) +
      ' ' +
      round(y2) +
      '" fill="none" stroke="' +
      col +
      '" stroke-width="' +
      width +
      '" ' +
      (dash ? 'stroke-dasharray="' + dash + '"' : '') +
      '/>';
    for (let k = 0; k < 25; k++) {
      const j = Math.ceil(y0 / sy) + k;
      if (j > Math.floor(y1 / sy + 1e-7)) break;
      const y = Y(j * sy);
      html += grid(left, y, right, y, Math.abs(j * sy) < 1e-8 ? '#bbcbd0' : '#e4ebee');
      html += text(left - 10, y + 4, (opts.formatY || label)(j * sy), 'end');
    }
    html += grid(left, bottom, right, bottom, '#c7d3d9');
    const ticks =
      opts.xticks ||
      range(Math.min(36, Math.max(0, Math.floor(x1 / sx + 1e-7) - Math.ceil(x0 / sx) + 1))).map(
        (k) => (Math.ceil(x0 / sx) + k) * sx,
      );
    for (const v of ticks) {
      const x = X(v);
      if (x < left - 1 || x > right + 1) continue;
      html += text(x, bottom + 19, (opts.formatX || label)(v), x > right - 10 ? 'end' : 'middle');
    }
    html += '<g clip-path="url(#' + clipId + ')">';
    for (const [a, b, c, caption] of opts.bands || []) {
      html +=
        '<rect x="' +
        round(X(a)) +
        '" width="' +
        Math.max(0.1, round(X(b) - X(a))) +
        '" y="' +
        top +
        '" height="' +
        (bottom - top) +
        '" fill="' +
        c +
        '" opacity=".095"/>';
      if (caption && X(b) - X(a) > 34) {
        const compact = { Association: 'Assoc.', Dissociation: 'Dissoc.' };
        const label = X(b) - X(a) < 92 ? compact[caption] || caption : caption;
        html += text((X(a) + X(b)) / 2, top + 15, label, 'middle', c, 'font-weight="600"');
      }
    }
    for (const [v, col, cap] of opts.hlines || []) {
      html += grid(left, Y(v), right, Y(v), col, '5 4', 1.25);
      if (cap) html += text(right - 4, Y(v) - 5, cap, 'end', col);
    }
    for (const [v, col, cap] of opts.vlines || []) {
      html += grid(X(v), top, X(v), bottom, col, '4 4');
      if (cap) html += text(X(v) + 4, top + 13, cap, 'start', col);
    }
    data.forEach((s, j) => {
      const c = s.color || palette[j % palette.length],
        pts = s.points;
      html += '<g opacity="' + (s.alpha ?? 1) + '">';
      const type = s.kind || 'line';
      if (type === 'line' || type === 'area') {
        let d = '',
          prev = null;
        for (const [x, y] of pts) {
          if (!Number.isFinite(y)) {
            prev = null;
            continue;
          }
          d += (!prev || (s.gap && x - prev[0] > s.gap) ? 'M' : 'L') + round(X(x)) + ' ' + round(Y(y));
          prev = [x, y];
        }
        if (type === 'area' && d)
          html +=
            '<path d="' +
            d +
            'L' +
            X(pts.at(-1)[0]) +
            ' ' +
            bottom +
            'L' +
            X(pts[0][0]) +
            ' ' +
            bottom +
            'Z" fill="' +
            c +
            '" opacity=".10"/>';
        html +=
          '<path d="' +
          d +
          '" stroke="' +
          c +
          '" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
          (s.width || 2) +
          '" ' +
          (s.dash ? 'stroke-dasharray="' + s.dash + '"' : '') +
          '/>';
      }
      if (type === 'scatter' || s.mark) {
        html += pts
          .filter((p) => Number.isFinite(p[1]))
          .map(
            ([x, y]) =>
              '<circle cx="' +
              round(X(x)) +
              '" cy="' +
              round(Y(y)) +
              '" r="' +
              (s.r || 2.6) +
              '" fill="' +
              c +
              '"/>',
          )
          .join('');
      }
      if (type === 'bar') {
        const width = Math.max(
          0.9,
          Math.min(s.max || 30, ((right - left) / (x1 - x0)) * (s.scale || 0.75)),
        );
        for (const [x, y] of pts)
          html +=
            '<rect x="' +
            round(X(x) - width / 2) +
            '" y="' +
            round(Math.min(Y(y), Y(0))) +
            '" width="' +
            round(width) +
            '" height="' +
            round(Math.abs(Y(y) - Y(0))) +
            '" rx="' +
            Math.min(3, width / 2) +
            '" fill="' +
            c +
            '"/>';
      }
      html += '</g>';
    });
    svg.innerHTML = html + '</g><g class="pin"></g><g class="cursor"></g></g>';
    drawPin();
  }
  function drawPin() {
    if (!shape) return;
    const { X, Y, top, bottom } = shape,
      g = $('.pin', svg);
    if (!g) return;
    g.innerHTML =
      pinned == null || pinned < x0 || pinned > x1
        ? ''
        : '<path d="M' +
          X(pinned) +
          ' ' +
          top +
          'V' +
          bottom +
          '" stroke="#273d52" stroke-width="1.2" stroke-dasharray="3 2"/>';
    if (opts.focusDot && pinned != null) {
      const p = opts.focusDot(pinned);
      if (p)
        g.innerHTML +=
          '<circle cx="' +
          X(p[0]) +
          '" cy="' +
          Y(p[1]) +
          '" r="5.2" fill="#fff" stroke="#172e40" stroke-width="2"/>';
    }
  }
  function query(px, py, pick = false, keyboard = null) {
    if (!shape) return;
    const { X, Y, left, right, top, bottom, w, h } = shape;
    let raw = limit((px - left) / (right - left), 0, 1) * (x1 - x0) + x0;
    let candidates = [];
    for (const [j, s] of data.entries()) {
      if (s.silent) continue;
      const pts = s.points;
      if (s.kind === 'scatter') {
        pts.forEach((p, i) => {
          if (p[0] >= x0 && p[0] <= x1)
            candidates.push({ p, s, j, i, d: (X(p[0]) - px) ** 2 + (Y(p[1]) - py) ** 2 });
        });
      } else {
        const i = keyboard == null ? nearest(pts, raw) : limit(keyboard, 0, pts.length - 1),
          p = pts[i];
        if (p[1] != null)
          candidates.push({ p, s, j, i, d: Math.abs(X(p[0]) - px) + Math.abs(Y(p[1]) - py) * 0.01 });
      }
    }
    if (!candidates.length) return;
    const hit = candidates.reduce((a, b) => (a.d <= b.d ? a : b)),
      { p, i } = hit;
    pointerIndex = i;
    const x = limit(X(p[0]), left, right),
      y = limit(Y(p[1]), top, bottom);
    if (pick && opts.pick) {
      opts.pick(p, i, hit.s, raw);
      return;
    }
    $('.cursor', svg).innerHTML =
      '<path d="M' +
      x +
      ' ' +
      top +
      'V' +
      bottom +
      '" stroke="#637b8c" stroke-dasharray="2 3"/><circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="4" stroke="#fff" fill="' +
      (hit.s.color || palette[hit.j % palette.length]) +
      '" stroke-width="1.6"/>';
    const lines = opts.tip
      ? opts.tip(p, i, hit.s, candidates)
      : [label(p[0]), ...candidates.slice(0, 4).map((o) => o.s.name + '  ' + fixed(o.p[1], 3))];
    tip.textContent = Array.isArray(lines) ? lines.join('\n') : lines;
    tip.hidden = false;
    tip.style.left =
      Math.max(
        0,
        Math.min(
          w - tip.offsetWidth - 1,
          x + tip.offsetWidth + 15 > w ? x - tip.offsetWidth - 12 : x + 12,
        ),
      ) + 'px';
    tip.style.top = limit(y - tip.offsetHeight - 8, 0, Math.max(0, h - tip.offsetHeight)) + 'px';
    opts.hover?.(p, i, hit.s);
  }
  function locate(e, pick) {
    const r = svg.getBoundingClientRect();
    query(e.clientX - r.left, e.clientY - r.top, pick);
  }
  on(svg, 'pointermove', (e) => locate(e, false));
  on(svg, 'click', (e) => locate(e, true));
  const leave = () => {
    tip.hidden = true;
    const g = $('.cursor', svg);
    if (g) g.innerHTML = '';
    opts.leave?.();
  };
  on(svg, 'pointerleave', leave);
  on(svg, 'blur', leave);
  on(svg, 'keydown', (e) => {
    if (!shape || !['ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    const s = data.find((s) => !s.silent);
    if (!s) return;
    pointerIndex = limit(
      pointerIndex + { ArrowLeft: -1, ArrowRight: 1, Enter: 0 }[e.key],
      0,
      s.points.length - 1,
    );
    const p = s.points[pointerIndex];
    query(shape.X(p[0]), shape.Y(p[1]), e.key === 'Enter', pointerIndex);
  });
  const observer = new ResizeObserver(render);
  observer.observe(el);
  render();
  el._destroyPlot = () => observer.disconnect();
  if (!el._registered) clean(()=>el._destroyPlot?.());
  el._registered=true;
  return {
    pin: (x) => {
      pinned = x;
      drawPin();
    },
  };
}
