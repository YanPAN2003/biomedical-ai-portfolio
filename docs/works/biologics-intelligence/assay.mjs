import {
  app,
  $,
  $$,
  t,
  fixed,
  num,
  diff,
  seg,
  select,
  check,
  rangeField,
  btn,
  ib,
  metrics,
  notice,
  heading,
  title,
  panel,
  table,
  row,
  source,
  link,
  badge,
  split,
  chart,
  small,
  click,
  on,
  bind,
  bindSegments,
  updateReport,
  data,
  setState,
  importData,
  dot,
  numberField,
  clean,
  message,
} from './ui.mjs';
import { csvString, range } from './lib/math.mjs';
import { plot, palette } from './plots.mjs';
import {
  massLadder,
  signalFile,
  integrationDefaults,
  secReview,
  guinier,
  sprFile,
  sprEstimate,
  sprInputs,
  holdoutFold,
  summarizeFolds,
} from './lib/assays.mjs';
const c1 = palette[0],
  c2 = palette[1],
  c3 = palette[2];
const dataTools = (custom, label) =>
  row(
    custom ? btn('restore', t('恢复示例', 'Reset'), 'reset') : '',
    btn('importSignal', label, 'upload'),
  );
const nameFor = (s, def) => (s.custom ? t('本地数据', 'Local file') : def);
const resetSignal = (s, more = {}) => setState(s, { custom: null, hash: null, ...more });
const val = (id) => $('#' + id).valueAsNumber;
const warn = (e) => {
  $('#params-error').textContent = message(e);
};
const kfmt = (v) => (v == null ? '—' : v.toExponential(3).replace('e+', 'e'));

export function mass(s) {
  if (!s.sample)
    Object.assign(s, { sample: 'groel', cut: 8, ppm: 225, maxZ: 125, full: false, zoom: null });
  const p = s.custom || data(s.sample);
  const titleText = nameFor(s, s.sample === 'groel' ? 'GroEL · FTMS' : 'BSA · UniDec');
  const x = massLadder(p, s),
    d = x.run,
    top = Math.max(...x.peaks.slice(0, 30).map((v) => v.y), 0);
  const area =
    s.full || !x.peaks.length
      ? null
      : s.zoom ||
        (!s.custom && s.sample === 'groel' ? [10900, 12700] : !s.custom ? [3950, 5000] : null);
  const h = [
    'z',
    'm/z',
    t('相对峰强', 'Relative %'),
    t('中性质量 Da', 'Neutral Da'),
    t('相对锚点 ppm', 'vs anchor ppm'),
    t('相对中位数 ppm', 'vs median ppm'),
  ];
  const rows = d.map((v) => [
    v.z,
    fixed(v.mz, 5),
    fixed(v.rel * 100, 2),
    fixed(v.mass, 3),
    diff(v.delta, 2),
    diff(v.residual, 2),
  ]);
  const msg =
    x.mass === null
      ? t(
          '连续电荷不足 3 级，暂不报告质量。请检查谱图、阈值与电荷上界。',
          'Fewer than 3 adjacent charge states. Mass withheld. Check the spectrum, threshold and charge range.',
        )
      : t(
          '以最高峰为锚点，取最长连续电荷序列的中性质量中位数。离散度为未缩放 MAD。',
          'Base-peak anchored. The longest consecutive ladder gives a median neutral mass and unscaled MAD.',
        );
  $('#main').innerHTML =
    heading(
      t('完整质量复核', 'Intact mass review'),
      t(
        '从质荷比反推连续电荷，逐峰核查质量一致性。',
        'Find consecutive charge states and check per-peak mass agreement.',
      ),
      dataTools(s.custom, t('导入质谱', 'Import MS')),
    ) +
    metrics([
      [t('中性质量', 'Neutral mass'), x.mass == null ? '—' : num(x.mass, 1), 'Da'],
      [t('连续电荷', 'Charge run'), d.length > 1 ? d[0].z + '–' + d.at(-1).z : '—', 'z'],
      [t('质量 MAD', 'Mass MAD'), fixed(x.spread, 2), 'Da'],
      [t('局部峰', 'Local maxima'), num(x.peaks.length), null, t('峰高筛选后', 'Height filtered')],
    ]) +
    split(
      '<div class="stack">' +
        panel(
          title(
            titleText,
            !s.custom
              ? seg(
                  'mass-set',
                  [
                    ['groel', 'GroEL'],
                    ['bsa', 'BSA'],
                  ],
                  s.sample,
                )
              : badge('m/z'),
          ) +
            row(
              dot(t('相对峰强', 'Relative intensity'), c1),
              dot(t('连续匹配', 'Ladder'), c3),
              '<div class="push">' + check('whole', t('全谱范围', 'Full range'), s.full) + '</div>',
            ) +
            chart('spectrum', 294, t('质谱曲线', 'Mass spectrum')) +
            '<p class="caption">' +
            t(
              '点选一个峰放大其邻域。全谱显示当前载入的完整区间。',
              'Select a peak to zoom. Full range shows the entire loaded interval.',
            ) +
            '</p>',
        ) +
        panel(
          title(t('逐电荷残差', 'Charge-state residuals')) +
            chart('resid-ms', 163, t('质量残差', 'Mass residuals')),
        ) +
        '</div>',
      panel(
        title(t('电荷指派', 'Charge assignment'), ib('resetMS', t('重置', 'Reset'), 'reset')) +
          rangeField('height', t('最低相对峰高', 'Minimum height'), s.cut, 1, 65, 1, '%') +
          rangeField('ppm', t('锚点容差', 'Anchor tolerance'), s.ppm, 10, 600, 5, 'ppm') +
          rangeField('maxZ', t('电荷上界', 'Max charge'), s.maxZ, 5, 160, 5, 'z') +
          '<dl><dt>' +
          t('次优连续数', 'Runner-up length') +
          '</dt><dd>' +
          x.runner +
          '</dd><dt>' +
          t('锚点电荷', 'Anchor charge') +
          '</dt><dd>' +
          (x.anchor || '—') +
          '</dd></dl>' +
          notice(msg, x.mass === null ? 'warn' : '') +
          '<p class="formula">M = z · (m/z − 1.00727647)</p><p>' +
          t(
            '假设正离子仅由质子加合。邻近糖型、盐加合与同量异构体仍可能混淆。',
            'Assumes positive protonation only. Nearby glycoforms, salts and isobars can confound assignments.',
          ) +
          '</p>',
        'controls-panel',
      ),
    ) +
    panel(
      title(t('峰证据', 'Peak evidence'), badge(d.length + ' ' + t('级', 'states'))) +
        table(h, rows) +
        '<p>' +
        t(
          '按峰高最多检查 300 个局部极大值。不进行同位素解析，也不调用 UniDec 反卷积。',
          'Searches up to 300 local maxima by intensity. No isotope resolution or UniDec deconvolution.',
        ) +
        '</p>',
    ) +
    source(
      link(
        'https://github.com/michaelmarty/UniDec/tree/6ab6d990aec7f319f1129bf580166d66299c0783/unidec/bin/Example%20Data',
        'UniDec Example Data',
      ) +
        ' · ' +
        link('https://doi.org/10.1021/acs.analchem.5b00140', 'Marty et al. 2015') +
        ' · ' +
        link('./licenses/UniDec.txt', t('许可', 'License')) +
        '<p>' +
        t(
          '使用 UniDec 发布的示例数据。GroEL 为 95 次扫描平均导出，BSA 仅保留 m/z 3600–5400。与 SEC-SAXS 独立。使用这些数据发表时请引用 Marty 等。',
          'Using UniDec example data. The GroEL export averages 95 scans. BSA is cropped to m/z 3600–5400 and independent of SEC-SAXS. Please cite Marty et al. for publications.',
        ) +
        '</p>',
    );
  const signal = p.map(([x0, y]) => [x0, (100 * y) / x.height]),
    high = d.map((r) => [r.mz, 100 * r.rel, r.z]);
  const series = [
    { name: 'MS', points: signal, color: c1, width: 1.5, gap: s.custom ? undefined : 25 },
    { kind: 'scatter', points: high, r: 4, color: c3 },
  ];
  plot('spectrum', {
    series,
    xlim: area,
    ylim: [0, 111],
    xlabel: 'm/z',
    ylabel: t('相对强度 %', 'Relative %'),
    hlines: [[s.cut, '#a38d6f']],
    tip: (p) => ['m/z  ' + fixed(p[0], 4), fixed(p[1], 2) + '%' + (p[2] ? '  ·  z = ' + p[2] : '')],
    pick: (p) => {
      const span = (p[0] || 1) * 0.004;
      setState(s, { zoom: [p[0] - span, p[0] + span], full: false });
    },
  });
  plot('resid-ms', {
    series: [{ points: d.map((v) => [v.z, v.residual]), kind: 'bar', color: c2 }],
    base: true,
    xlabel: 'z',
    ylabel: 'ppm',
    xlim: d.length ? [d[0].z - 0.6, d.at(-1).z + 0.6] : undefined,
    xticks: d.length <= 15 ? d.map((v) => v.z) : undefined,
    tip: (p) => 'z ' + p[0] + '   ' + diff(p[1]) + ' ppm',
  });
  bind(s, [
    ['height', 'cut', 'n'],
    ['ppm', 'ppm', 'n'],
    ['maxZ', 'maxZ', 'n'],
  ]);
  bindSegments('mass-set', (v) =>
    setState(s, {
      sample: v,
      full: false,
      zoom: null,
      cut: 8,
      maxZ: 125,
      ppm: v === 'groel' ? 225 : 100,
    }),
  );
  on('#whole', 'change', (e) => setState(s, { full: e.target.checked, zoom: null }));
  click('resetMS', () =>
    setState(s, { cut: 8, ppm: s.sample === 'groel' ? 225 : 100, maxZ: 125, zoom: null, full: false }),
  );
  click('restore', () => resetSignal(s, { zoom: null, full: false }));
  click('importSignal', () =>
    importData({
      name: t('导入质谱', 'Import a mass spectrum'),
      keys: 'mz,intensity',
      desc: t(
        '可用无表头空格或制表符双列 TXT 或 GroEL 示例的八行头格式。正离子质谱，至少 8 点。m/z 严格递增，强度非负，最多 60,000 行。',
        'Also accepts headerless whitespace-separated two-column TXT or the GroEL example’s eight-line header. Positive-ion profile with 8–60,000 rows. Use strictly increasing m/z and nonnegative intensities.',
      ),
      parse: (raw) => signalFile(raw, 'mz', 'intensity'),
      example: () => [csvString(['mz', 'intensity'], data(s.sample))],
      after: (custom, hash) => setState(s, { custom, hash, zoom: null, full: false }),
    }),
  );
  updateReport({
    id: 'intact-ms',
    title: titleText,
    files: s.custom ? [] : [s.sample],
    custom: s.hash,
    params: { cut_pct: s.cut, ppm: s.ppm, max_z: s.maxZ },
    summary: { median_Da: x.mass, MAD_Da: x.spread, consecutive: d.length, peaks: x.peaks.length },
    columns: h,
    rows: d.map((v) => [v.z, v.mz, v.rel * 100, v.mass, v.delta, v.residual]),
    details: { ladder: d },
    inputs: [['profile', ['mz', 'intensity'], p]],
  });
}

export function sec(s) {
  if (s.start == null)
    Object.assign(s, {
      start: 110,
      split: 170,
      end: 260,
      baseline: 'subtracted',
      clip: true,
      frame: 190,
      qmax: 0.044,
    });
  const sample = data('sec'),
    p = s.custom || sample.data,
    rows = p.map(([x, y]) => [x, y]),
    r = secReview(rows, s);
  const g = !s.custom ? guinier(sample.q, sample.iq[s.frame], s.qmax) : null;
  const titleText = nameFor(s, 'BSA · SEC-SAXS');
  const frameLabel = t('帧号', 'Frame');
  const options = panel(
    title(
      t('积分窗口', 'Integration windows'),
      ib('resetSEC', t('重置窗口', 'Reset window'), 'reset'),
    ) +
      '<div class="fields three">' +
      [
        numberField('start', t('起点', 'Start'), s.start, p[0][0], p.at(-1)[0]),
        numberField('split', t('分界', 'Split'), s.split, p[0][0], p.at(-1)[0]),
        numberField('end', t('终点', 'End'), s.end, p[0][0], p.at(-1)[0]),
      ].join('') +
      '</div>' +
      select(
        'baseline',
        [
          ['subtracted', t('使用输入值', 'As loaded')],
          ['linear', t('首尾 5% 中位数连线', 'Edge medians · 5%')],
        ],
        s.baseline,
        t('基线', 'Baseline'),
      ) +
      check('clip', t('积分前截断负值', 'Clip negatives before integration'), s.clip) +
      '<div id="params-error" role="alert"></div>' +
      btn('apply', t('重算面积', 'Reintegrate'), 'reset', 'primary wide') +
      '<dl><dt>' +
      t('前段面积', 'Early area') +
      '</dt><dd>' +
      num(r.left, 3) +
      '</dd><dt>' +
      t('后段面积', 'Late area') +
      '</dt><dd>' +
      num(r.right, 3) +
      '</dd></dl>' +
      notice(
        t(
          '梯形积分在线性插值的边界截断。分界移动一个采样间距后，前段占比范围见上方。',
          'Trapezoids are clipped at interpolated limits. Sensitivity moves the split by one median sampling interval.',
        ),
      ),
    'controls-panel',
  );
  $('#main').innerHTML =
    heading(
      t('色谱与散射', 'Chromatography & SAXS'),
      t(
        '检查窗口选择如何影响前段信号，并对照峰内构象尺度。',
        'Check integration sensitivity and changes in molecular size across elution.',
      ),
      dataTools(s.custom, t('导入曲线', 'Import trace')),
    ) +
    metrics([
      [t('主峰位置', 'Apex'), num(r.apex[0], 3), s.custom ? 'x' : t('帧', 'frame')],
      [t('前段面积占比', 'Early area'), fixed(r.share, 2), '%'],
      [t('分界敏感性', 'Split sensitivity'), fixed(r.lower, 1) + '–' + fixed(r.upper, 1), '%'],
      [t('总面积', 'Total area'), num(r.left + r.right, 2), s.custom ? 'a.u.·x' : 'a.u.·frame'],
    ]) +
    split(
      panel(
        title(titleText, badge(s.custom ? t('本地数据', 'Local file') : t('324 帧', '324 frames'))) +
          row(dot(t('输入', 'Input'), c1), dot(t('积分曲线', 'Integrated trace'), c2)) +
          chart('chrom', 292, t('洗脱曲线', 'Elution profile')) +
          (s.custom
            ? small(t('点选曲线可更新积分分界。', 'Click a point to move the split.'))
            : notice(
                t(
                  '这里是缓冲液扣除后的积分散射强度。前段信号比例不代表聚集体质量分数，也不能代替 SEC-UV 纯度。',
                  'This is integrated scattering after buffer subtraction. The early signal fraction is neither an aggregate mass fraction nor SEC-UV purity.',
                ),
                'warn',
              )),
      ),
      options,
    ) +
    (!s.custom
      ? split(
          panel(
            title(t('分帧回转半径', 'Radius of gyration'), badge('Rg · Å')) +
              chart('rg', 212, 'Rg across frames') +
              rangeField('frame', t('当前帧', 'Frame'), s.frame, 0, 323, 1) +
              small(
                t(
                  '点选洗脱曲线、Rg 曲线或拖动帧号。源软件按 5 帧窗口计算，缺失值留空。',
                  'Pick either curve or move the slider. Source estimates use five frames. Missing values remain blank.',
                ),
              ),
          ),
          panel(
            title(
              t('Guinier 单帧复核', 'Single-frame Guinier'),
              badge(
                g.valid ? t('满足检查项', 'Checks met') : t('暂缓解释', 'Review fit'),
                g.valid ? '' : 'amber',
              ),
            ) +
              chart('guin', 155, 'ln I versus q squared') +
              rangeField('qmax', t('q 上限', 'q maximum'), s.qmax, 0.02, 0.06, 0.001, 'Å⁻¹', 3) +
              '<dl><dt>Rg · ' +
              t('单帧 / 源窗口', 'single / source') +
              '</dt><dd>' +
              fixed(g.rg) +
              ' / ' +
              fixed(p[s.frame][2]) +
              ' Å</dd><dt>qₘₐₓ Rg · R²</dt><dd>' +
              fixed(g.qr) +
              ' · ' +
              fixed(g.r2, 3) +
              '</dd></dl>' +
              '<p class="caption">' +
              t(
                '对正强度作未加权回归。要求 ≥6 点、负斜率、qₘₐₓ Rg ≤1.3 且 R² ≥0.95，仅作检查。',
                'Unweighted fit to positive intensities. Screening only. ≥6 points, negative slope, qₘₐₓ Rg ≤1.3 and R² ≥0.95.',
              ) +
              '</p>',
          ),
          'even',
        )
      : '') +
    source(
      link(
        'https://github.com/jbhopkins/bioxtasraw/blob/13b2d501854e9e37706b06ea63c0061a8f3e1876/Tests/data/BSA_001.hdf5',
        'BioXTAS RAW · BSA_001.hdf5',
      ) +
        ' · ' +
        link('./licenses/GPL-3.0.txt', 'GPL v3') +
        '<p>' +
        t(
          '源文件帧号 324 个，时间值 323 个。保留原帧索引，不插补采集时间。原样品窗口为 188–206。',
          '324 frame IDs but only 323 time values. Frame numbers are preserved with no imputed times. Original sample selection is 188–206.',
        ) +
        '</p>',
    );
  const at = (p, i) => {
    if (!s.custom) setState(s, { frame: i });
    else if (p[0] > s.start && p[0] < s.end) setState(s, { split: p[0] });
  };
  plot('chrom', {
    series: [
      { points: rows, name: 'I', color: c1, kind: 'area', width: 2.4 },
      { points: r.corrected, name: 'I*', color: c2, dash: '5 4', width: 1.4 },
    ],
    bands: [
      [s.start, s.split, c3],
      [s.split, s.end, c1],
    ],
    vlines: [
      [s.start, c3],
      [s.split, c3],
      [s.end, c1],
    ],
    marker: s.custom ? null : s.frame,
    base: true,
    xlabel: s.custom ? 'x' : frameLabel,
    ylabel: 'I (a.u.)',
    pick: at,
    tip: (q, i) => [
      s.custom ? 'x ' + q[0] : frameLabel + ' ' + i,
      'I   ' + fixed(p[i][1], 4),
      'I* ' + fixed(r.corrected[i][1], 4),
    ],
  });
  if (g) {
    plot('rg', {
      series: [{ points: p.map((v) => [v[0], v[2]]), color: c1 }],
      marker: s.frame,
      xlim: [0, 323],
      xlabel: frameLabel,
      ylabel: 'Rg (Å)',
      pick: at,
      tip: (v, i) => [frameLabel + ' ' + i, 'Rg  ' + fixed(v[1]) + ' ± ' + fixed(p[i][3]) + ' Å'],
    });
    const pts = g.pts.map(([x, y]) => [x * 1000, y]);
    const fit =
      pts.length >= 6 ? [pts[0], pts.at(-1)].map(([x]) => [x, g.intercept + (g.slope * x) / 1000]) : [];
    plot('guin', {
      series: [
        { points: pts, kind: 'scatter', color: c1, r: 2.3 },
        { points: fit, color: c3, silent: true },
      ],
      ylabel: 'ln I',
      xlabel: 'q² (10⁻³ Å⁻²)',
      tip: (p) => ['q² × 10³  ' + fixed(p[0], 4), 'ln I   ' + fixed(p[1], 4)],
    });
    bind(s, [
      ['frame', 'frame', 'n'],
      ['qmax', 'qmax', 'n'],
    ]);
  }
  const customDefaults = (a) => integrationDefaults(a);
  const defaults = {
    start: 110,
    split: 170,
    end: 260,
    baseline: 'subtracted',
    clip: true,
    frame: 190,
    qmax: 0.044,
  };
  click('resetSEC', () => setState(s, s.custom ? customDefaults(p) : defaults));
  click('apply', () => {
    try {
      const draft = {
        start: val('start'),
        split: val('split'),
        end: val('end'),
        baseline: $('#baseline').value,
        clip: $('#clip').checked,
      };
      secReview(rows, draft);
      setState(s, draft);
    } catch (e) {
      warn(e);
    }
  });
  click('restore', () => resetSignal(s, defaults));
  click('importSignal', () =>
    importData({
      name: t('导入色谱曲线', 'Import chromatography data'),
      keys: 'x,intensity',
      desc: t(
        '请输入统一的时间、体积或帧号，横坐标严格递增。可用时沿用当前积分范围，否则恢复全范围，分界设在第 35% 采样点。不换算单位。',
        'Use a consistent time, volume or frame axis in increasing order. Reuse valid windows or fall back to the entire trace split at 35% of samples. No unit conversion.',
      ),
      parse: (raw) => {
        const custom = signalFile(raw, 'x', 'intensity');
        return { custom, params: integrationDefaults(custom, s) };
      },
      example: () => [
        csvString(
          ['x', 'intensity'],
          sample.data.map((p) => p.slice(0, 2)),
        ),
      ],
      after: ({ custom, params }, hash) => setState(s, { ...params, custom, hash }),
    }),
  );
  updateReport({
    id: 'sec',
    title: titleText,
    files: s.custom ? [] : ['sec'],
    custom: s.hash,
    params: {
      start: s.start,
      split: s.split,
      end: s.end,
      baseline: s.baseline,
      clip: s.clip,
      frame: s.custom ? null : s.frame,
      qmax: s.custom ? null : s.qmax,
    },
    summary: {
      early_pct: r.share,
      left_area: r.left,
      right_area: r.right,
      apex: r.apex[0],
      sensitivity: [r.lower, r.upper],
      Rg_A: g?.rg,
      guinier_valid: g?.valid,
    },
    columns: ['x', 'input', 'corrected', ...(s.custom ? [] : ['Rg_A', 'Rg_sigma_A'])],
    rows: p.map((v, i) => [v[0], v[1], r.corrected[i][1], ...v.slice(2)]),
    details: { guinier: g },
    inputs: [
      ['profile', ['x', 'intensity'], rows],
      ...(g
        ? [['frame-' + s.frame, ['q', 'I'], sample.q.map((q, i) => [q, sample.iq[s.frame][i]])]]
        : []),
    ],
  });
}

function validationView(folds) {
  const h = t('逐浓度留出验证', 'Leave one concentration out');
  const intro = t(
    '逐次删除一条完整曲线，用其余浓度重拟合两种共享容量模型。留出曲线只参与基线校正与误差计算，阶跃固定为零。使用当前生效的相位与排除带。',
    'Each fold excludes an entire concentration. Refit both shared-capacity models on the remaining curves. Only baseline correction and scoring use the held-out curve, with zero step. Uses the applied phases and mask.',
  );
  if (!folds)
    return panel(
      title(h, btn('foldRun', t('运行全部留出', 'Run all folds'), 'play', 'primary')) +
        '<p>' +
        intro +
        '</p><div id="foldProgress" role="status" hidden></div>',
    );
  const { shared, step, folds: n, n: total } = summarizeFolds(folds);
  const modelRows = [shared, step].map((g, i) => [
    i ? t('共享容量 + 阶跃', 'Shared + step') : t('共享容量', 'Shared Rmax'),
    fixed(g.pooled_RMSE_RU, 3),
    fixed(g.median_RMSE_RU, 3),
    fixed(g.KD_min_nM, 3) + ' – ' + fixed(g.KD_max_nM, 3),
    g.valid + ' / ' + n,
  ]);
  return panel(
    title(h, badge(n + t(' 折 · ', ' folds · ') + total + t(' 点', ' observations'))) +
      row(dot(t('共享容量', 'Shared Rmax'), c1), dot(t('共享容量 + 阶跃', 'Shared + step'), c2)) +
      chart('foldChart', 214, t('逐浓度留出误差', 'Out-of-fold error')) +
      table(
        [
          t('模型', 'Model'),
          t('合并 RMSE · RU', 'Pooled RMSE · RU'),
          t('各折中位数 · RU', 'Median · RU'),
          t('各折 KD 范围 · nM', 'Fold KD range · nM'),
          t('有效 KD', 'Valid KD'),
        ],
        modelRows,
      ) +
      '<p>' +
      intro +
      '</p>' +
      notice(
        t(
          '点选图中浓度可回到对应留出曲线。合并误差按各折有效点数加权。KD 范围反映单组浓度的影响，不能用作置信区间。',
          'Pick a concentration to inspect its held-out trace. Pooled error weights by valid point count. The KD range measures sensitivity to a single deletion and is not a confidence interval.',
        ),
      ),
  );
}
function validationActions(s, dataset, options, folds) {
  if (folds) {
    const series = ['shared', 'step'].map((key, i) => ({
      name: i ? t('含阶跃', 'Step') : t('共享容量', 'Shared'),
      points: folds.map((f) => [Math.log10(f.nm), f[key].test, f.index]),
      mark: true,
      color: i ? c2 : c1,
    }));
    plot('foldChart', {
      series,
      base: true,
      xlabel: t('留出浓度 nM · 对数轴', 'Held out nM · log scale'),
      ylabel: 'RMSE (RU)',
      formatX: (v) => Number((10 ** v).toPrecision(3)) + '',
      tip: (p, i, v) => [v.name + ' · ' + folds[p[2]].nm + ' nM', fixed(p[1], 3) + ' RU'],
      pick: (p, i, v) => {
        setState(s, { omit: p[2], focus: p[2], choice: v === series[0] ? 0 : 1 });
        $('#sensor')?.scrollIntoView({ block: 'center' });
      },
    });
    return;
  }
  const run = $('#foldRun'),
    info = $('#foldProgress');
  let worker,release;
  function stopWorker(){worker?.terminate();worker=null;release?.(null);release=null}
  let running = false,
    cancelled = false;
  clean(() => {
    cancelled = true;stopWorker();
  });
  on(run, 'click', async () => {
    if (running) {
      cancelled = true;stopWorker();
      return;
    }
    const label = run.innerHTML,
      rows = [];
    cancelled = false;
    running = true;
    info.hidden = false;
    run.textContent = t('停止', 'Stop');
    try {
      if(window.Worker)try{
        const result=await new Promise((resolve,reject)=>{
          release=resolve;
          worker=new Worker(new URL('./fold.mjs',import.meta.url),{type:'module'});
          worker.onmessage=({data})=>{if(data.rows)resolve(data.rows);else info.textContent=t('正在重拟合 ','Refitting ')+data.i+' / '+dataset.length};
          worker.onerror=reject;worker.postMessage({dataset,options});
        });
        if(result)rows.push(...result);
      }catch{/* Local main-thread fallback if workers are unavailable. */}finally{stopWorker()}
      if(cancelled){info.hidden=true;return}
      for (let i = rows.length; i < dataset.length; i++) {
        info.textContent = t('正在重拟合 ', 'Refitting ') + (i + 1) + ' / ' + dataset.length;
        // Yield to paint and cancellation even when the local input is large.
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (cancelled || !run.isConnected) {
          info.hidden = true;
          return;
        }
        rows.push(holdoutFold(dataset, options, i));
      }
      if (run.isConnected) setState(s, { folds: rows });
    } catch (e) {
      info.textContent = message(e);
    } finally {
      running = false;
      if (run.isConnected) run.innerHTML = label;
    }
  });
}
function exportFolds(folds) {
  if (!folds) return [];
  return [
    [
      'holdouts',
      ['held_nM', 'n', 'shared_RMSE_RU', 'step_RMSE_RU', 'shared_KD_nM', 'step_KD_nM'],
      folds.map((f) => [f.nm, f.n, f.shared.test, f.step.test, f.shared.kdNM, f.step.kdNM]),
    ],
  ];
}
export function kinetics(s) {
  const defaults = { start: 120, end: 420, skip: 10, choice: 0, omit: -1, focus: -1 };
  if (s.start == null) Object.assign(s, defaults);
  const dataset = s.custom || data('spr');
  const variants = [
    { label: t('共享容量', 'Shared Rmax'), local: false, bulk: false },
    { label: t('共享容量 + 阶跃', 'Shared + step'), local: false, bulk: true },
    { label: t('独立容量', 'Local Rmax'), local: true, bulk: false },
    { label: t('独立容量 + 阶跃', 'Local + step'), local: true, bulk: true },
  ];
  const options = { start: s.start, end: s.end, skip: s.skip, omit: s.omit };
  const foldKey = JSON.stringify([s.start, s.end, s.skip]);
  if (s.foldKey !== foldKey || s.cacheData !== dataset) {
    s.foldKey = foldKey;
    s.folds = null;
  }
  const key = JSON.stringify(options);
  if (s.cacheKey !== key || s.cacheData !== dataset) {
    s.cache = variants.map((v) =>
      s.omit >= 0 && v.local ? null : sprEstimate(dataset, { ...options, ...v }),
    );
    s.cacheKey = key;
    s.cacheData = dataset;
  }
  const variantsOut = s.cache,
    r = variantsOut[s.choice],
    chosen = variants[s.choice];
  const titleText = nameFor(s, 'htrSPRanalysis · A1');
  const concentrations = dataset.map((v, i) => [i, num(v.nm, 5) + ' nM']);
  const omitChoices = [[-1, t('全部用于拟合', 'Fit all')], ...concentrations];
  const mainTraces = r.traces.map((g, i) => ({
    ...g,
    k: i,
    col: g.held ? '#c84c2e' : palette[i % palette.length],
  }));
  const h = [
    t('浓度 nM', 'nM'),
    t('用途', 'Role'),
    'Rmax (RU)',
    t('阶跃 RU', 'Step RU'),
    'RMSE (RU)',
    'DW',
    'n',
  ];
  const rows = mainTraces.map((g) => [
    g.nm,
    g.held ? t('留出', 'Hold out') : t('训练', 'Fit'),
    fixed(g.cap, 3),
    fixed(g.step, 3),
    fixed(g.rmse, 3),
    fixed(g.dw, 3),
    g.data.length,
  ]);
  const warnings = [];
  if (r.low || r.boundary)
    warnings.push(
      t(
        '容量不足或解落在搜索边界，暂不报告 KD。',
        'Insufficient capacity or a boundary optimum. KD withheld.',
      ),
    );
  if (r.structured)
    warnings.push(
      t(
        '残差有连续偏移，单一位点假设可能不充分。',
        'Residuals show serial structure. A single-site model may be inadequate.',
      ),
    );
  if (r.span)
    warnings.push(
      t('KD 超出参与拟合的浓度范围。', 'KD lies outside the range of fitted concentrations.'),
    );
  const fields = panel(
    title(t('拟合条件', 'Fit settings'), ib('resetSPR', t('重置条件', 'Reset settings'), 'reset')) +
      select(
        'kinModel',
        variants.map((v, i) => [i, v.label]).filter(([i]) => s.omit < 0 || i < 2),
        s.choice,
        t('响应模型', 'Response model'),
      ) +
      select('omit', omitChoices, s.omit, t('留出一组浓度', 'Held-out concentration')) +
      '<div class="fields three">' +
      numberField('sprStart', t('结合起点 s', 'Start s'), s.start, -1e7, 1e7) +
      numberField('sprEnd', t('解离起点 s', 'Switch s'), s.end, -1e7, 1e7) +
      numberField('skip', t('排除带 s', 'Mask s'), s.skip, 0, 1e7) +
      '</div>' +
      '<div id="params-error" role="alert"></div>' +
      btn('fit', t('重新拟合', 'Recompute'), 'reset', 'primary wide') +
      '<dl><dt>' +
      t('训练采样点', 'Fit points') +
      '</dt><dd>' +
      num(r.n) +
      '</dd><dt>' +
      t('自由参数', 'Fit parameters') +
      '</dt><dd>' +
      r.k +
      '</dd>' +
      (s.omit >= 0
        ? '<dt>' + t('留出 RMSE', 'Held-out RMSE') + '</dt><dd>' + fixed(r.test, 3) + ' RU</dd>'
        : '') +
      '</dl>' +
      notice(
        warnings.join(' ') ||
          t('仅为模型估计，请复核残差与浓度覆盖。', 'A model estimate. Check residuals and coverage.'),
        warnings.length ? 'warn' : '',
      ) +
      '<p class="caption">' +
      t(
        '留出时只用共享容量且不拟合该组阶跃，避免使用留出响应估算未知振幅。',
        'Held-out curves use shared capacity with zero step. Their amplitudes never enter fitting.',
      ) +
      '</p>',
    'controls-panel',
  );
  const models = variantsOut
    .map((v, i) =>
      v
        ? [
            variants[i].label,
            v.k,
            fixed(v.rmse, 3),
            fixed(v.kdNM, 3),
            fixed(v.aic, 1),
            fixed(v.test, 3),
          ]
        : null,
    )
    .filter(Boolean);
  const keys = ['concentration_nM', 'time_s', 'response_RU'];
  const inputs = dataset.flatMap((g) => g.xy.map((v) => [g.nm, ...v]));
  $('#main').innerHTML =
    heading(
      t('结合动力学', 'Binding kinetics'),
      t(
        '比较一对一模型的响应容量与体相信号假设，检查残差与留出误差。',
        'Compare 1:1 response models, inspect residuals and hold out an entire concentration.',
      ),
      dataTools(s.custom, t('导入传感曲线', 'Import SPR')),
    ) +
    metrics([
      [t('表观 KD', 'Apparent KD'), fixed(r.kdNM, 3), 'nM'],
      ['kₐ', kfmt(r.ka), 'M⁻¹ s⁻¹'],
      ['kᵈ', kfmt(r.kd), 's⁻¹'],
      ['RMSE', fixed(r.rmse, 3), 'RU'],
    ]) +
    split(
      panel(
        title(
          titleText,
          select(
            'selConc',
            [[-1, t('全部浓度', 'All traces')], ...concentrations],
            s.focus,
            t('显示', 'Show'),
            'inline',
          ),
        ) +
          row(
            small(t('实线 · 原曲线扣基线', 'Solid · baseline corrected')),
            small(t('虚线 · 1:1 拟合', 'Dashed · 1:1 model')),
            s.omit >= 0 ? badge(t('含留出', 'Holdout'), 'amber') : '',
          ) +
          chart('sensor', 261, 'SPR sensorgrams') +
          chart('residual', 154, t('残差', 'Residuals')) +
          '<div class="concs">' +
          mainTraces
            .map(
              (g) =>
                '<button data-trace="' +
                g.k +
                '" aria-pressed="' +
                (s.focus === g.k) +
                '">' +
                dot(num(g.nm, 4), g.col) +
                (g.held ? ' *' : '') +
                '</button>',
            )
            .join('') +
          small('nM') +
          '</div>',
      ),
      fields,
    ) +
    panel(
      title(t('模型敏感性', 'Model sensitivity'), badge(t('相同采样点', 'Same observations'))) +
        table(
          [t('假设', 'Model'), 'k', 'RMSE (RU)', 'KD (nM)', 'AIC', t('留出 RU', 'Test RU')],
          models,
        ) +
        '<p>' +
        t(
          'AIC 忽略共同常数，按独立同方差残差的近似计算。有自相关时只作描述。结合阶段可加常数阶跃，解离阶段没有该项。',
          'AIC drops common constants and assumes independent equal-variance errors. Autocorrelation limits interpretation. An optional step acts during association only.',
        ) +
        '</p>',
    ) +
    validationView(s.folds) +
    panel(
      title(t('每条曲线的诊断', 'Trace diagnostics'), badge(chosen.label, 'violet')) +
        table(h, rows) +
        '<p>' +
        t(
          '时间从结合起点算起。每条曲线减去最近至多 25 个基线点的中位数。DW 根据保留的残差计算，训练曲线中位数小于 1 时提示连续偏移。',
          'Time is relative to association. Subtract each trace’s median of up to 25 prior points. A median Durbin–Watson statistic below 1 flags persistent residuals across training traces.',
        ) +
        '</p>',
    ) +
    source(
      link('https://cran.r-project.org/package=htrSPRanalysis', 'htrSPRanalysis 0.1.3') +
        ' · ' +
        link(
          'https://github.com/cran/htrSPRanalysis/tree/220aa4b6ef2876d6984425939af61b2ae8469ed9/inst/extdata',
          'bulkshift_example',
        ) +
        ' · ' +
        link('./licenses/GPL-3.0.txt', 'GPL ≥3') +
        '<p>' +
        t(
          '内置曲线来自匿名软件示例 Antigen001 / Antibody001。使用样本表所列的前 600 s。缺乏原始仪器与样本身份凭证，不把所得数值报告为特定分子的亲和力。',
          'Bundled anonymous Antigen001 / Antibody001 example, first 600 s per sample sheet. Instrument provenance and identities are unverified. Values do not establish a specific molecule’s affinity.',
        ) +
        '</p>',
    );
  const duration = s.end - s.start,
    topT = Math.max(...dataset.map((g) => g.xy.at(-1)[0] - s.start));
  const bands = [
    [0, duration, c1, t('结合', 'Association')],
    [duration, topT, c2, t('解离', 'Dissociation')],
  ];
  const optionsChart = {
    vlines: [
      [0, '#88a7a4'],
      [duration, '#896fbc'],
    ],
    xlim: [Math.min(...dataset.map((g) => g.xy[0][0] - s.start)), topT],
  };
  function redraw(){
  const selected = mainTraces.filter((v) => s.focus < 0 || v.k === s.focus);
  const raw = selected.map((g) => ({
    points: g.xy,
    name: g.nm + ' nM',
    color: g.col,
    width: selected.length > 1 ? 1.15 : 1.6,
    alpha: g.held || selected.length === 1 ? 1 : 0.76,
  }));
  const fitSeries = selected.flatMap((g) =>
    [false, true].map((phase) => ({
      name: g.nm + ' nM',
      points: g.data.map(([x], i) => [x, g.pred[i]]).filter((p) => p[0] >= duration === phase),
      color: selected.length === 1 ? '#1f2637' : g.col,
      dash: '5 3',
      width: 2,
      silent: true,
    })),
  );
  plot('sensor', {
    ...optionsChart,
    series: raw.concat(fitSeries),
    pick: (point,i,series)=>{const k=mainTraces.findIndex(g=>g.nm+' nM'===series.name);selectTrace(s.focus===k?-1:k);$('#sensor svg')?.focus({preventScroll:true})},
    bands,
    ylabel: t('响应 RU', 'Response RU'),
    tip: (p, i, v) => [v.name, fixed(p[0], 1) + ' s  ·  ' + fixed(p[1], 2) + ' RU'],
  });
  plot('residual', {
    ...optionsChart,
    series: selected.map((g) => ({
      points: g.data.map(([x], i) => [x, g.residual[i]]),
      name: g.nm + ' nM',
      color: g.col,
      gap: Math.max(2 * s.skip, 0) + 1,
      width: 1.25,
    })),
    ylabel: t('残差 RU', 'Residual RU'),
    xlabel: t('相对时间（s）', 'Relative time (s)'),
    base: true,
    tip: (p, i, v) => [v.name, fixed(p[0], 1) + ' s  ·  ' + diff(p[1], 2) + ' RU'],
  });
  }
  function selectTrace(k){
    s.focus=k; if(app.report)app.report.params.display_nM=mainTraces[k]?.nm??null;$('#selConc').value=String(k);
    $$('[data-trace]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.trace===k)));
    redraw();
    $('#live').textContent=k<0?t('全部浓度','All traces'):mainTraces[k].nm+' nM'
  }
  redraw();
  validationActions(s, dataset, options, s.folds);
  on('#selConc','change',e=>selectTrace(+e.target.value));
  $$('[data-trace]').forEach((el) =>
    on(el, 'click', () => {
      const k = +el.dataset.trace;
      selectTrace(s.focus === k ? -1 : k);
    }),
  );
  click('fit', () => {
    try {
      const omit = +$('#omit').value,
        choice = +$('#kinModel').value;
      const obj = {
        start: val('sprStart'),
        end: val('sprEnd'),
        skip: val('skip'),
        omit,
        choice: omit >= 0 ? choice % 2 : choice,
      };
      sprInputs(dataset, obj);
      setState(s, obj);
    } catch (e) {
      warn(e);
    }
  });
  click('resetSPR', () => setState(s, s.custom ? s.original : defaults));
  click('restore', () => resetSignal(s, defaults));
  click('importSignal', () =>
    importData({
      name: t('导入 SPR 曲线', 'Import SPR data'),
      keys: keys.join(','),
      desc: t(
        '长表格式。先填写采集时间中的结合与解离起点，再导入文件。每组需至少 3 个基线点和每阶段 6 个有效点，3 至 32 组浓度，≤30,000 行。',
        'Long format. Set association, dissociation and mask in the panel before import. Use 3–32 concentrations, ≥3 baseline and ≥6 valid points per phase, ≤30,000 rows.',
      ),
      example: () => [
        csvString(
          keys,
          data('spr').flatMap((g) => g.xy.map((v) => [g.nm, ...v])),
        ),
      ],
      parse: (txt) => {
        const custom = sprFile(txt),
          original = { ...defaults, start: val('sprStart'), end: val('sprEnd'), skip: val('skip') };
        sprInputs(custom, original);
        return { custom, original };
      },
      after: ({ custom, original }, hash) => setState(s, { ...original, custom, original, hash }),
    }),
  );
  updateReport({
    id: 'spr',
    title: titleText,
    files: s.custom ? [] : ['spr'],
    custom: s.hash,
    params: {
      ...options,
      local: chosen.local,
      bulk: chosen.bulk,
      display_nM: mainTraces[s.focus]?.nm ?? null,
      holdout_nM: dataset[s.omit]?.nm ?? null,
    },
    summary: { KD_nM: r.kdNM, ka: r.ka, kd: r.kd, RMSE: r.rmse, held_RMSE: r.test, warnings },
    columns: h,
    rows: mainTraces.map((g) => [
      g.nm,
      g.held ? 'test' : 'train',
      g.cap,
      g.step,
      g.rmse,
      g.dw,
      g.data.length,
    ]),
    details: {
      all_folds: s.folds ? { summary: summarizeFolds(s.folds), folds: s.folds } : null,
      sensitivity: models,
      diagnostics: r.traces.map(({ nm, cap, step, held, rmse, dw }) => ({
        nm,
        cap,
        step,
        held,
        rmse,
        dw,
      })),
    },
    inputs: [
      ['sensorgrams', keys, inputs],
      ...exportFolds(s.folds),
      [
        'fit',
        ['nM', 'relative_s', 'corrected_RU', 'predicted_RU', 'residual_RU', 'held_out'],
        r.traces.flatMap((g) =>
          g.data.map(([x, y], i) => [g.nm, x, y, g.pred[i], g.residual[i], g.held]),
        ),
      ],
    ],
  });
}
