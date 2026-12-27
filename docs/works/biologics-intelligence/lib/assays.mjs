import { range, sum, mean, rms, quant, expected, number, csvTable, limit } from './math.mjs';
export const proton = 1.007276466621;
export function signalFile(text, xName, yName, size = 60000) {
  if(xName==='mz'&&text.trim().startsWith('SPECTRUM - MS')){
    const lines=text.trim().split(/\r?\n/);
    const n=/^Data points:\s*(\d+)$/.exec(lines[6]);
    expected(lines[0]==='SPECTRUM - MS'&&n&&+n[1]===lines.length-8&&/^Mass\s+Intensity$/.test(lines[7]),'points');
    text=lines.slice(8).join('\n');
  }
  if(xName==='mz' && /^[+\d.\-]/.test(text.trim())){
    const lines=text.trim().split(/\r?\n/);
    expected(lines.length<=size,'range');
    text='mz,intensity\n'+lines.map((row,i)=>{
      const cells=row.trim().split(/[ \t]+/);
      expected(cells.length===2&&!/[",]/.test(row),'range',i+1);
      return cells.join(',');
    }).join('\n');
  }
  const records = csvTable(text, [xName, yName], size);
  const data = records.map((r, i) => [number(r[xName], i + 2), number(r[yName], i + 2)]);
  expected(data.length >= 8, 'points');
  let positive = false;
  data.forEach(([x, y], i) => {
    expected(!i || x > data[i - 1][0], 'order', i + 2);
    if (xName === 'mz') expected(x > proton && x < 1e7 && y >= 0, 'range', i + 2);
    if (y > 0) positive = true;
  });
  expected(positive, 'signal');
  return data;
}
export function massLadder(profile, { cut = 8, ppm = 225, maxZ = 125 } = {}) {
  expected(cut > 0 && cut <= 100 && ppm > 0 && ppm <= 2000 && maxZ >= 3 && maxZ <= 200, 'range');
  const height = profile.reduce((m, v) => Math.max(m, v[1]), 0);
  expected(height > 0, 'signal');
  const peaks = [];
  for (let j = 1; j < profile.length - 1; j++) {
    const [mz, y] = profile[j];
    if (y / height >= cut / 100 && y > profile[j - 1][1] && y >= profile[j + 1][1])
      peaks.push({ mz, y, rel: y / height, j });
  }
  peaks.sort((a, b) => b.rel - a.rel);
  const used = peaks.slice(0, 300),
    best = [];
  if (used.length)
    for (let charge = 2; charge <= maxZ; charge++) {
      const proposed = (used[0].mz - proton) * charge;
      const bins = new Map();
      for (const p of used) {
        const z = Math.round(proposed / (p.mz - proton)),
          mass = z * (p.mz - proton),
          delta = 1e6 * (mass / proposed - 1);
        if (z < 1 || z > maxZ || Math.abs(delta) > ppm) continue;
        if (!bins.has(z) || Math.abs(bins.get(z).delta) > Math.abs(delta))
          bins.set(z, { ...p, z, mass, delta });
      }
      let start = charge,
        end = charge;
      while (bins.has(start - 1)) start--;
      while (bins.has(end + 1)) end++;
      const run = range(end - start + 1).map((i) => bins.get(i + start));
      const middle = quant(run.map((p) => p.mass)),
        spread = quant(run.map((p) => Math.abs(p.mass - middle)));
      for (const p of run) p.residual = 1e6 * (p.mass / middle - 1);
      best.push({
        run,
        middle,
        spread,
        start,
        end,
        anchor: charge,
        strength: sum(run.map((p) => p.rel)),
      });
    }
  best.sort(
    (a, b) =>
      b.run.length - a.run.length ||
      b.strength - a.strength ||
      a.spread - b.spread ||
      a.anchor - b.anchor,
  );
  const top = best[0];
  return {
    peaks,
    run: top?.run || [],
    mass: top?.run.length >= 3 ? top.middle : null,
    spread: top?.run.length >= 3 ? top.spread : null,
    anchor: top?.anchor,
    runner: best[1]?.run.length || 0,
    height,
  };
}
export function integrate(data, lo, hi) {
  let area = 0;
  for (let i = 1; i < data.length; i++) {
    const [x0, y0] = data[i - 1],
      [x1, y1] = data[i];
    const l = Math.max(lo, x0),
      h = Math.min(hi, x1);
    if (l < h) area += (h - l) * (y0 + ((y1 - y0) * ((l + h) / 2 - x0)) / (x1 - x0));
  }
  return area;
}
export function integrationDefaults(data, existing) {
  const fallback = {
    start: data[0][0],
    split: data[Math.floor(data.length * 0.35)][0],
    end: data.at(-1)[0],
    clip: true,
    baseline: 'subtracted',
  };
  if (existing) {
    const { start, split, end, baseline, clip } = existing;
    const current = { start, split, end, baseline, clip };
    try {
      secReview(data, current);
      return current;
    } catch (error) {
      if (!['signal', 'window'].includes(error.code)) throw error;
    }
  }
  secReview(data, fallback);
  return fallback;
}
export function secReview(data, { start, split, end, baseline = 'subtracted', clip = true }) {
  expected(start >= data[0][0] && start < split && split < end && end <= data.at(-1)[0], 'window');
  const n = data.length,
    w = Math.max(2, Math.round(0.05 * n));
  const first = quant(data.slice(0, w).map((p) => p[1])),
    last = quant(data.slice(-w).map((p) => p[1]));
  const x0 = mean(data.slice(0, w).map((p) => p[0])),
    x1 = mean(data.slice(-w).map((p) => p[0]));
  const corrected = data.map(([x, y]) => {
    const b = baseline === 'linear' ? first + ((x - x0) / (x1 - x0)) * (last - first) : 0;
    return [x, clip ? Math.max(0, y - b) : y - b];
  });
  const left = integrate(corrected, start, split),
    right = integrate(corrected, split, end);
  const apex = corrected.filter((p) => p[0] >= start && p[0] <= end).sort((a, b) => b[1] - a[1])[0];
  expected(apex && apex[1] > 0 && left + right > 0, 'signal');
  const frac = (x) => (100 * integrate(corrected, start, x)) / (left + right);
  const step = quant(data.slice(1).map((p, i) => p[0] - data[i][0]));
  return {
    left,
    right,
    apex,
    share: frac(split),
    corrected,
    step,
    lower: frac(Math.max(start, split - step)),
    upper: frac(Math.min(end, split + step)),
  };
}
// Unweighted low-q diagnostic only. The source software's 5-frame Rg is
// evaluated separately from this single-frame regression.
export function guinier(q, signal, qmax) {
  const pts = q
    .map((x, i) => [x * x, signal[i] > 0 ? Math.log(signal[i]) : null])
    .filter(([x, y]) => Math.sqrt(x) <= qmax && y !== null);
  if (pts.length < 6) return { pts, valid: false };
  const x = mean(pts.map((p) => p[0])),
    y = mean(pts.map((p) => p[1]));
  const slope = sum(pts.map((p) => (p[0] - x) * (p[1] - y))) / sum(pts.map((p) => (p[0] - x) ** 2));
  const intercept = y - slope * x;
  const ss = sum(pts.map((p) => (p[1] - y) ** 2));
  const r2 = ss ? 1 - sum(pts.map((p) => (p[1] - intercept - slope * p[0]) ** 2)) / ss : null;
  const rg = slope < 0 ? Math.sqrt(-3 * slope) : null;
  const qr = rg === null ? null : rg * Math.sqrt(pts.at(-1)[0]);
  return { pts, rg, qr, r2, slope, intercept, valid: rg !== null && qr <= 1.3 && r2 >= 0.95 };
}

export function sprFile(text) {
  const records = csvTable(text, ['concentration_nM', 'time_s', 'response_RU'], 30000);
  const traces = new Map();
  records.forEach((row, i) => {
    const [c, x, y] = ['concentration_nM', 'time_s', 'response_RU'].map((k) => number(row[k], i + 2));
    expected(c >= 1e-12 && c < 1e9 && Math.abs(x) < 1e7 && Math.abs(y) < 1e10, 'range', i + 2);
    if (!traces.has(c)) traces.set(c, []);
    const group = traces.get(c);
    expected(!group.length || group.at(-1)[0] < x, 'order', i + 2);
    group.push([x, y]);
  });
  expected(traces.size >= 3 && traces.size <= 32, 'series');
  return [...traces].sort((a, b) => a[0] - b[0]).map(([nm, xy]) => ({ nm, xy }));
}
export function sprInputs(series, { start = 120, end = 420, skip = 10 } = {}) {
  expected(
    Number.isFinite(start) && Number.isFinite(end) && start + skip < end - skip && skip >= 0,
    'window',
  );
  return series.map(({ nm, xy }) => {
    const base = xy
      .filter((p) => p[0] < start)
      .slice(-25)
      .map((p) => p[1]);
    const retained = xy.filter(([t]) => t > start + skip && Math.abs(t - end) > skip);
    expected(
      base.length >= 3 &&
        retained.filter((p) => p[0] < end).length >= 6 &&
        retained.filter((p) => p[0] > end).length >= 6,
      'phase',
    );
    const offset = quant(base);
    const data = retained.map(([x, y]) => [x - start, y - offset]);
    const n = data.filter((p) => p[0] < end - start).length;
    return {
      nm,
      offset,
      data,
      total: end - start,
      n,
      xy: xy.map(([x, y]) => [x - start, y - offset]),
      baseSD: rms(base.map((y) => y - offset)),
    };
  });
}
// Separable least squares: optimize log10 rates only. Capacity is nonnegative,
// optional step offsets are unpenalized nuisance terms on association alone.
function components(group, ka, kd) {
  const a = ka * group.nm * 1e-9,
    b = a + kd,
    eq = a / b,
    steady = -eq * Math.expm1(-b * group.total);
  return group.data.map(([t]) =>
    t < group.total ? -eq * Math.expm1(-b * t) : steady * Math.exp(-kd * (t - group.total)),
  );
}
function stats(group, ka, kd, bulk) {
  const { n, data } = group;
  const a = ka * group.nm * 1e-9,
    b = a + kd,
    eq = a / b,
    steady = -eq * Math.expm1(-b * group.total);
  let xx = 0,
    xy = 0,
    yy = 0,
    sx = 0,
    sy = 0;
  for (let i = 0; i < data.length; i++) {
    const t = data[i][0],
      y = data[i][1],
      x = i < n ? -eq * Math.expm1(-b * t) : steady * Math.exp(-kd * (t - group.total));
    xx += x * x;
    xy += x * y;
    yy += y * y;
    if (i < n && bulk) {
      sx += x;
      sy += y;
    }
  }
  return { xx: xx - (sx * sx) / n, xy: xy - (sx * sy) / n, yy: yy - (sy * sy) / n, sx, sy };
}
export function sprEstimate(series, opts = {}) {
  const { bulk = false, local = false, omit = -1 } = opts;
  expected(Number.isInteger(omit) && omit >= -1 && omit < series.length, 'range');
  expected(!(local && omit >= 0), 'holdLocal');
  const groups = sprInputs(series, opts),
    train = groups.filter((_, i) => i !== omit);
  expected(train.length >= 2, 'series');
  const bound = [
    [1, 9],
    [-7, 0],
  ];
  const loss = (u, v, save = false) => {
    const ka = 10 ** u,
      kd = 10 ** v;
    const moments = train.map((g) => stats(g, ka, kd, bulk));
    const shared = Math.max(
      0,
      sum(moments.map((m) => m.xy)) / Math.max(1e-28, sum(moments.map((m) => m.xx))),
    );
    const capacity = (m) => (local ? Math.max(0, m.xy / Math.max(m.xx, 1e-28)) : shared);
    const sse = sum(
      moments.map((m) => {
        const r = capacity(m);
        return m.yy - 2 * r * m.xy + r * r * m.xx;
      }),
    );
    if (!save) return Math.max(0, sse);
    const traces = groups.map((g, i) => {
      const m = stats(g, ka, kd, bulk),
        cap = capacity(m);
      // A held-out trace gets no fitted offset: its baseline only is known.
      const step = bulk && i !== omit ? (m.sy - cap * m.sx) / g.n : 0;
      const pred = components(g, ka, kd).map((x, k) => cap * x + (k < g.n ? step : 0));
      const residual = g.data.map((p, k) => p[1] - pred[k]);
      const dw =
        sum(residual.slice(1).map((x, k) => (x - residual[k]) ** 2)) / sum(residual.map((x) => x * x));
      return {
        ...g,
        held: i === omit,
        cap,
        step,
        pred,
        residual,
        rmse: rms(residual),
        dw: Number.isFinite(dw) ? dw : null,
      };
    });
    const n = sum(train.map((g) => g.data.length)),
      k = 2 + (local ? train.length : 1) + (bulk ? train.length : 0);
    const rmse = Math.sqrt(Math.max(0, sse) / n);
    const low = traces.filter((t) => !t.held && t.cap > 0).length < 2;
    const boundary = u < 1.002 || u > 8.998 || v < -6.998 || v > -0.002;
    const span = (kd / ka) * 1e9 < train[0].nm || (kd / ka) * 1e9 > train.at(-1).nm;
    const structured = quant(traces.filter((t) => !t.held && t.dw !== null).map((t) => t.dw)) < 1;
    return {
      ka,
      kd,
      kdNM: low || boundary ? null : (kd / ka) * 1e9,
      rmse,
      n,
      k,
      aic: rmse > 0 ? 2 * n * Math.log(rmse) + 2 * k : null,
      traces,
      boundary,
      span,
      structured,
      low,
      test: omit >= 0 ? traces[omit].rmse : null,
    };
  };
  let best = Infinity,
    u = 0,
    v = 0;
  function tryFit(a, b) {
    const s = loss(a, b);
    if (s < best) {
      best = s;
      u = a;
      v = b;
    }
  }
  for (let a = 1; a <= 9; a += 0.5) for (let b = -7; b <= 0; b += 0.5) tryFit(a, b);
  let refinements = 0;
  for (let step = 0.25; step > 2e-6; ) {
    expected(++refinements <= 256, 'convergence');
    const a = u,
      b = v;
    for (const i of [-1, 0, 1])
      for (const j of [-1, 0, 1])
        if (i || j) {
          tryFit(limit(a + step * i, ...bound[0]), limit(b + step * j, ...bound[1]));
        }
    if (u === a && v === b) step *= 0.5;
  }
  return loss(u, v, true);
}

/** One independent deletion per concentration. No held-out amplitude or step
 * may enter the fit. Both models share precisely the same retained samples. */
export function holdoutFold(dataset, options, omit) {
  const fits = [false, true].map((bulk) =>
    sprEstimate(dataset, { ...options, omit, local: false, bulk }),
  );
  const record = (fit) => ({
    train: fit.rmse,
    test: fit.test,
    kdNM: fit.kdNM,
    ka: fit.ka,
    kd: fit.kd,
    boundary: fit.boundary,
    low: fit.low,
    structured: fit.structured,
  });
  return {
    index: omit,
    nm: dataset[omit].nm,
    n: fits[0].traces[omit].data.length,
    shared: record(fits[0]),
    step: record(fits[1]),
  };
}
export function summarizeFolds(folds) {
  const total = sum(folds.map((f) => f.n));
  expected(folds.length >= 3 && total > 0, 'series');
  const summarize = (method) => {
    const valid = folds.filter((f) => f[method].kdNM !== null);
    const kds = valid.map((f) => f[method].kdNM);
    return {
      median_RMSE_RU: quant(folds.map((f) => f[method].test)),
      pooled_RMSE_RU: Math.sqrt(sum(folds.map((f) => f.n * f[method].test ** 2)) / total),
      valid: kds.length,
      median_KD_nM: quant(kds),
      KD_min_nM: kds.length ? Math.min(...kds) : null,
      KD_max_nM: kds.length ? Math.max(...kds) : null,
    };
  };
  return { n: total, folds: folds.length, shared: summarize('shared'), step: summarize('step') };
}
