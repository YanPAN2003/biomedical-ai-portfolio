import { sum, mean, quant, expected, number, csvTable, freq } from './math.mjs';
export const lfqHeaders = ['protein', 'class', 'A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'expected_log2'];
export const expectedHYE = { HUMAN: 0, YEAS8: 1, ECOLI: -2 };
const cv = (a) => (100 * Math.sqrt(sum(a.map((x) => (x - mean(a)) ** 2)) / (a.length - 1))) / mean(a);
const positive = (s, i) => {
  const n = number(s, i);
  expected(n > 0, 'positive', i);
  expected(n >= 1e-100, 'range', i);
  return n;
};
export function readLFQ(text) {
  const items = csvTable(text, lfqHeaders, 10000);
  const ids = new Set();
  const proteins = items.map((x, i) => {
    expected(x.protein && x.class && !ids.has(x.protein), 'duplicate', i + 2);
    ids.add(x.protein);
    const ref = number(x.expected_log2, i + 2);
    expected(Math.abs(ref) < 50, 'range', i + 2);
    return [x.protein, x.class, ...lfqHeaders.slice(2, 8).map((h) => positive(x[h], i + 2)), ref];
  });
  expected(new Set(proteins.map((v) => v[1])).size <= 12, 'classes');
  return { proteins, peptides: [], custom: true };
}
export function quantify(
  input,
  { pool = 'median', normal = 'none', maxcv = 50, anchor = 'HUMAN' } = {},
) {
  const measure = pool === 'median' ? quant : mean;
  const raw = input.proteins.map(([id, group, ...z], i) => {
    const a = z.slice(0, 3),
      b = z.slice(3, 6),
      ca = cv(a),
      cb = cv(b);
    const ref = input.custom ? z[6] : expectedHYE[group];
    expected(Number.isFinite(ref), 'class');
    const raw = Math.log2(measure(a)) - Math.log2(measure(b));
    return {
      id,
      i,
      group,
      a,
      b,
      ref,
      ca,
      cb,
      raw,
      abundance: (Math.log2(measure(a)) + Math.log2(measure(b))) / 2,
      keep: Math.max(ca, cb) <= maxcv,
    };
  });
  const anchorRows = raw.filter((r) => r.group === anchor && r.keep);
  const shift = normal === 'anchor' ? quant(anchorRows.map((r) => r.raw - r.ref)) : 0;
  expected(shift !== null, 'anchor');
  const rows = raw.map((r) => ({ ...r, ratio: r.raw - shift, error: r.raw - shift - r.ref }));
  const passing = rows.filter((r) => r.keep);
  const summarize = (r) => {
    const values = r.map((p) => p.error);
    return {
      n: values.length,
      med: quant(r.map((p) => p.ratio)),
      bias: quant(values),
      mae: mean(values.map(Math.abs)),
      p10: quant(values, 0.1),
      p90: quant(values, 0.9),
      within: mean(values.map((v) => +(Math.abs(v) <= 0.5))),
    };
  };
  const groups = [...new Set(rows.map((r) => r.group))].map((key) => {
    const all = rows.filter((r) => r.group === key);
    return {
      name: key,
      total: all.length,
      expected: new Set(all.map((r) => r.ref)).size === 1 ? all[0].ref : null,
      ...summarize(all.filter((r) => r.keep)),
    };
  });
  return { rows, groups, shift, summary: summarize(passing), full: summarize(rows) };
}
export function peptideSummary(input, i, pool, shift) {
  const fn = pool === 'median' ? quant : mean;
  return input.peptides
    .filter((p) => p[0] === i)
    .map(([, id, z, ...v]) => ({
      id,
      z,
      values: v,
      ratio: Math.log2(fn(v.slice(0, 3)) / fn(v.slice(3))) - shift,
    }));
}
export const endpoints = ['RIIa', 'RIIIa', 'FcRn', 'SEC', 'NR_CE', 'R_CE', 'fragments'];
export const units = ['fold', 'fold', 'fold', '%', '%', '%', '%'];
export const regHeaders = ['sample', 'batch', 'condition'];
export const obsHeaders = ['sample', 'assay', 'value', 'unit'];
export function pairedTables(t) {
  const registry = t.data.map(([batch, condition]) => ({
    sample: batch + '-' + condition,
    batch,
    condition,
  }));
  const obs = t.data.flatMap(([, , ...values], i) =>
    values.map((value, k) => ({
      sample: registry[i].sample,
      assay: endpoints[k],
      unit: units[k],
      value: String(value),
    })),
  );
  return { registry, obs };
}
export function review({ registry, obs }) {
  const index = freq(registry.map((r) => r.sample));
  const pairKey = (r) => JSON.stringify([r.batch, r.condition]);
  const pairIndex = freq(registry.map(pairKey));
  const key = (o) => JSON.stringify([o.sample, o.assay]);
  const obsIndex = freq(obs.map(key));
  const errors = [],
    ok = [],
    samples = new Map(),
    bySample = new Map();
  registry.forEach((r, i) => {
    const issue = [];
    if (!r.batch || !r.sample || !['light', 'dark'].includes(r.condition)) issue.push('registration');
    if (index.get(r.sample) > 1) issue.push('duplicateID');
    if (pairIndex.get(pairKey(r)) > 1) issue.push('duplicateCondition');
    if (issue.length) errors.push({ file: 'registry', row: i + 2, sample: r.sample, issue });
    else {
      samples.set(r.sample, r);
      bySample.set(r.sample, new Map());
    }
  });
  obs.forEach((o, i) => {
    const m = samples.get(o.sample),
      k = endpoints.indexOf(o.assay),
      issue = [];
    if (!m) issue.push('unknownSample');
    if (k < 0) issue.push('assay');
    else if (units[k] !== o.unit) issue.push('unit');
    if (obsIndex.get(key(o)) !== 1) issue.push('replicate');
    let v;
    try {
      v = number(o.value);
      if (v < 0 || (o.unit === '%' && v > 100)) issue.push('range');
    } catch {
      issue.push('number');
    }
    if (issue.length) errors.push({ file: 'obs', row: i + 2, sample: o.sample, assay: o.assay, issue });
    else {
      const rec = { ...m, ...o, value: v, row: i + 2 };
      ok.push(rec);
      bySample.get(o.sample).set(o.assay, rec);
    }
  });
  const pairs = [],
    unpaired = [];
  const lots = new Map();
  for (const r of samples.values()) {
    if (!lots.has(r.batch)) lots.set(r.batch, {});
    lots.get(r.batch)[r.condition] = r;
    if (!bySample.get(r.sample).size)
      errors.push({ file: 'registry', sample: r.sample, issue: ['unmeasured'] });
  }
  for (const [batch, r] of lots) {
    const a = bySample.get(r.dark?.sample),
      b = bySample.get(r.light?.sample);
    for (const [k, name] of endpoints.entries()) {
      const left = a?.get(name),
        right = b?.get(name);
      if (!left && !right) continue;
      if (!left || !right) {
        unpaired.push({ batch, name, issue: ['missing'] });
        continue;
      }
      pairs.push({
        batch,
        name,
        unit: units[k],
        dark: left.value,
        light: right.value,
        diff: right.value - left.value,
        darkRow: left.row,
        lightRow: right.row,
        darkId: left.sample,
        lightId: right.sample,
      });
    }
  }
  return { pairs, errors, ok, unpaired };
}
export function sensitivity(pairs, assay) {
  const a = pairs.filter((x) => x.name === assay).map((x) => x.diff);
  return {
    n: a.length,
    median: quant(a),
    mean: mean(a),
    min: a.length ? Math.min(...a) : null,
    max: a.length ? Math.max(...a) : null,
  };
}
