/* Pure routines. All structure arrays are indexed from zero internally. */
export const sum = (a) => a.reduce((s, v) => s + v, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : null);
export const rms = (a) => (a.length ? Math.sqrt(mean(a.map((x) => x * x))) : null);
export const range = (n) => Array.from({ length: n }, (_, i) => i);
export const limit = (v, a, b) => Math.min(b, Math.max(a, v));
export const norm = (v) => Math.hypot(...v);
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const scale = (a, k) => a.map((x) => x * k);
export const unit = (a) => scale(a, 1 / (norm(a) || 1));
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const mv = (m, a) => m.map((r) => dot(r, a));
export const center = (a) => [0, 1, 2].map((i) => mean(a.map((v) => v[i])));
export const freq = (a) => a.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
export const indices = (a, p) => a.map((x, i) => (p(x, i) ? i : -1)).filter((i) => i >= 0);
export function quant(a, p = 0.5) {
  if (!a.length) return null;
  const s = [...a].sort((a, b) => a - b),
    v = (s.length - 1) * p,
    i = Math.floor(v);
  return s[i] + (v - i) * (s[Math.ceil(v)] - s[i]);
}
export function expected(ok, code, line) {
  if (!ok) {
    const e = new Error(code);
    e.code = code;
    e.line = line;
    throw e;
  }
}
export function number(s, line) {
  const v = String(s ?? '').trim();
  expected(
    /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v) && Number.isFinite(+v) && Math.abs(+v) < 1e100,
    'number',
    line,
  );
  return +v;
}
export function csvTable(text, headers, max = 50000) {
  // Preserve empty trailing TSV cells. A missing field is a validation error,
  // not permission to silently shorten or shift a row.
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '')
    .split('\n');
  expected(lines.length >= 2 && lines.length <= max + 1, 'size');
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const split = (line, n) => {
    const a = [];
    let val = '',
      quoted = false,
      closed = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') {
          val += '"';
          i++;
          continue;
        }
        expected(quoted || (!closed && val === ''), 'delimiter', n);
        quoted = !quoted;
        closed = !quoted;
      } else if (!quoted && c === sep) {
        a.push(val.trim());
        val = '';
        closed = false;
      } else {
        expected(!closed || /\s/.test(c), 'delimiter', n);
        val += c;
      }
    }
    expected(!quoted, 'delimiter', n);
    a.push(val.trim());
    return a;
  };
  const columns = split(lines[0], 1);
  expected(
    new Set(columns).size === columns.length &&
      columns.length <= 256 &&
      headers.every((k) => columns.includes(k)),
    'header',
    1,
  );
  return lines.slice(1).map((line, i) => {
    const row = split(line, i + 2);
    expected(row.length === columns.length, 'delimiter', i + 2);
    return Object.fromEntries(columns.map((k, j) => [k, row[j]]));
  });
}
export function csvString(headers, rows) {
  const quote = (v) => {
    if (v == null) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    const s = String(v);
    return '"' + (/^[\s]*[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
  };
  return [headers, ...rows].map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';
}

// Horn's proper-rotation quaternion solution. Jacobi avoids power iteration's
// ambiguity for nearly equal eigenvalues of opposite sign.
function eig4(m) {
  const v = range(4).map((i) => range(4).map((j) => +(i === j)));
  for (let iter = 0; iter < 96; iter++) {
    let a = 0,
      b = 1,
      max = 0;
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++)
        if (Math.abs(m[i][j]) > max) {
          a = i;
          b = j;
          max = Math.abs(m[i][j]);
        }
    if (max < 1e-11) break;
    const angle = 0.5 * Math.atan2(2 * m[a][b], m[b][b] - m[a][a]),
      c = Math.cos(angle),
      s = Math.sin(angle);
    const rot = (r) => {
      let x = r[a],
        y = r[b];
      r[a] = c * x - s * y;
      r[b] = s * x + c * y;
    };
    m.forEach(rot);
    v.forEach(rot);
    for (let k = 0; k < 4; k++) {
      const x = m[a][k],
        y = m[b][k];
      m[a][k] = c * x - s * y;
      m[b][k] = s * x + c * y;
    }
  }
  const k = range(4).reduce((a, b) => (m[a][a] > m[b][b] ? a : b));
  return unit(v.map((r) => r[k]));
}
export function rigid(mob, ref) {
  expected(mob.length === ref.length && ref.length >= 3, 'points');
  const cm = center(mob),
    cr = center(ref);
  const cov = range(3).map((i) =>
    range(3).map((j) => sum(mob.map((x, k) => (x[i] - cm[i]) * (ref[k][j] - cr[j])))),
  );
  const [[a, b, c], [d, e, f], [g, h, i]] = cov;
  const [w, x, y, z] = eig4([
    [a + e + i, f - h, g - c, b - d],
    [f - h, a - e - i, b + d, c + g],
    [g - c, b + d, e - a - i, f + h],
    [b - d, c + g, f + h, i - a - e],
  ]);
  const R = [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
  const t = sub(cr, mv(R, cm));
  return { R, t, apply: (a) => add(mv(R, a), t) };
}
export function lddt(ref, pred, radius = 15) {
  const n = ref.length,
    score = Array(n).fill(0),
    count = Array(n).fill(0);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < i; j++) {
      const d = dist(ref[i], ref[j]);
      if (d >= radius || d === 0) continue;
      const delta = Math.abs(dist(pred[i], pred[j]) - d);
      const v = ((delta < 0.5) + (delta < 1) + (delta < 2) + (delta < 4)) / 4;
      score[i] += v;
      score[j] += v;
      count[i]++;
      count[j]++;
    }
  const local = score.map((v, i) => (count[i] ? v / count[i] : null));
  return { local, count, avg: mean(local.filter(Number.isFinite)) };
}
export function region(imgt) {
  const n = parseInt(imgt, 10);
  if (!(n >= 1 && n <= 128)) return '—';
  return n <= 26
    ? 'FR1'
    : n <= 38
      ? 'CDR1'
      : n <= 55
        ? 'FR2'
        : n <= 65
          ? 'CDR2'
          : n <= 104
            ? 'FR3'
            : n <= 117
              ? 'CDR3'
              : 'FR4';
}
export function compare(ab, mode = 'global', radius = 15) {
  const { pairs, model } = ab;
  const ref = pairs.map(([, j]) => ab.ab.xyz[j]),
    mob = pairs.map(([i]) => model[i]);
  const zones = pairs.map(([, j]) => region(ab.ab.imgt[j]));
  const fw = indices(zones, (z) => z.startsWith('FR')),
    loop = indices(zones, (z) => z === 'CDR3');
  expected(fw.length >= 8, 'coverage');
  const total = rigid(mob, ref),
    frame = rigid(
      fw.map((i) => mob[i]),
      fw.map((i) => ref[i]),
    );
  const error = (tx) => mob.map((p, i) => dist(tx.apply(p), ref[i]));
  const global = error(total),
    framework = error(frame);
  const tx = mode === 'global' ? total : frame,
    err = mode === 'global' ? global : framework,
    local = lddt(ref, mob, radius);
  const rows = pairs.map(([i, j], k) => ({
    i,
    j,
    number: ab.ab.pos[j],
    aa: ab.ab.seq[j],
    imgt: ab.ab.imgt[j],
    region: zones[k],
    err: err[k],
    global: global[k],
    framework: framework[k],
    local: local.local[k],
    neighbors: local.count[k],
  }));
  return {
    rows,
    aligned: model.map(tx.apply),
    transform: { R: tx.R, t: tx.t },
    fw: fw.length,
    loop: loop.length,
    cdr3: rms(loop.map((i) => framework[i])),
    cdr3all: rms(loop.map((i) => global[i])),
    rmsd: rms(global),
    lddt: local.avg,
    p95: quant(err, 0.95),
    selectedRmsd: rms(err),
    median: quant(err),
  };
}

export function multiRef(panel, radius = 15) {
  const chains = panel.refs.map((r) => {
    const tx = rigid(panel.model, r.xyz),
      fitted = panel.model.map(tx.apply);
    const err = fitted.map((p, k) => dist(p, r.xyz[k])),
      local = lddt(r.xyz, panel.model, radius);
    return {
      id: r.pdb,
      chain: r.chain,
      xyz: r.xyz,
      fitted,
      err,
      rmsd: rms(err),
      lddt: local.avg,
      local: local.local,
    };
  });
  const ids = [...new Set(chains.map((x) => x.id))];
  const studies = ids.map((id) => {
    const group = chains.filter((c) => c.id === id);
    return {
      id,
      n: group.length,
      med: quant(group.map((c) => c.rmsd)),
      scores: panel.pos.map((p, i) => quant(group.map((c) => c.err[i]))),
    };
  });
  const rows = panel.pos.map((p, i) => ({
    pos: p,
    aa: panel.seq[i],
    conf: panel.confidence[i],
    a: studies[0].scores[i],
    b: studies[1].scores[i],
    diff: studies[1].scores[i] - studies[0].scores[i],
  }));
  return { studies, chains, rows };
}
export function transitions(rows, cut) {
  const a = rows.filter((r) => r.a >= cut).length,
    b = rows.filter((r) => r.b >= cut).length;
  const changes = rows.filter((r) => r.a >= cut !== r.b >= cut);
  return { a, b, changes, both: (a + b - changes.length) / 2 };
}
