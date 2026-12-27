import {
  $,
  t,
  esc,
  fixed,
  pct,
  num,
  diff,
  select,
  rangeField,
  btn,
  ib,
  metric,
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
  bind,
  updateReport,
  data,
  setState,
  importData,
  paged,
  dot,
  message,
} from './ui.mjs';
import {
  readLFQ,
  lfqHeaders,
  quantify,
  peptideSummary,
  review,
  pairedTables,
  regHeaders,
  obsHeaders,
  sensitivity,
  endpoints,
  units,
} from './lib/quant.mjs';
import { mean, csvString, csvTable, range } from './lib/math.mjs';
import { plot, palette } from './plots.mjs';
const parseRows = (headers, rows) => rows.map((r) => headers.map((k) => r[k]));
const builtNames = { HUMAN: ['人', 'Human'], YEAS8: ['酵母', 'Yeast'], ECOLI: ['大肠杆菌', 'E. coli'] };
const className = (k) => (Object.hasOwn(builtNames, k) ? t(...builtNames[k]) : k);
const cn = (k) => className(k);
const mapG = (g, i) => palette[(i + 1) % palette.length];
export function proteomics(s) {
  const defaults = { pool: 'median', maxcv: 50, normal: 'none', focus: 0, anchor: 'HUMAN' };
  if (!s.pool) Object.assign(s, defaults);
  const openPublicImport = () => importData({
      name: t('导入已知比例基准','Import a known-ratio benchmark'),
      keys: lfqHeaders.join(','),
      desc: t('每行一条唯一蛋白组，A 与 B 各三个正值技术重复，期望值按 log₂(A/B) 填写。数据在本机浏览器中计算。','One unique protein group per row, six positive values and a known target log₂(A/B). Local browser processing.'),
      parse: readLFQ,
      after: (custom, hash) => setState(s,{...defaults,custom,hash}),
    });
  if (!s.custom) {
    $('#main').innerHTML = heading(t('蛋白质组定量','Quantitative proteomics'),t('导入实际蛋白组强度与已知混合比，评估技术重复的一致性和误差。','Import actual protein group areas and known ratios to assess repeatability and error.'),btn('loadPublic',''+t('导入强度表','Import areas'),'upload','primary')) +
      panel(title(t('本地数据输入','Local input'))+
        notice(t('LFQbench 数据与其衍生预览受 CC BY-NC-SA 4.0 约束，公开作品集未附带。可通过其原始项目获取允许使用的数据，或导入自有去标识测量值；未导入前不显示结果。','LFQbench data and derived previews are not distributed with this public portfolio. Obtain permitted input at the original source or import your own de-identified measurements; no results are displayed before import.'))+
        '<pre class="schema">'+esc(lfqHeaders.join(','))+'</pre>'+row(btn('loadQ',t('导入数据','Import data'),'upload','primary'),btn('headerCSV',t('下载空模板','Download empty template'),'download'))+
        source(link('https://github.com/IFIproteomics/LFQbench/tree/64d41fffd9f8c60d1479a8c8d7c0cfbc444099cb/ext/data/vignette_examples/hye124','LFQbench upstream, CC BY-NC-SA 4.0')));
    click('loadQ',openPublicImport);click('loadPublic',openPublicImport);click('headerCSV',()=>{ const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csvString(lfqHeaders,[])],{type:'text/csv'}));a.download='proteomics-import-template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000); });updateReport(null);return;
  }
  const input = s.custom,
    q = quantify(input, s),
    rows = q.rows;
  const { summary: g, groups } = q;
  const protName = (id) => id.split('|')[2]?.split('/')[0] || id;
  const colors = new Map(groups.map((v, i) => [v.name, mapG(v, i)]));
  const subset = rows.filter((r) => r.keep);
  const headers = [
    t('蛋白组', 'Protein group'),
    t('组别', 'Group'),
    'CV A %',
    'CV B %',
    'log₂ A/B',
    t('期望', 'Expected'),
    t('误差', 'Error'),
    t('状态', 'Status'),
  ];
  const tableRows = rows.map((x) => [
    x.id,
    x.group,
    fixed(x.ca, 1),
    fixed(x.cb, 1),
    fixed(x.ratio, 3),
    x.ref,
    diff(x.error, 3),
    x.keep ? t('保留', 'Retained') : t('超阈值', 'Flagged'),
  ]);
  const filters = panel(
    title(t('定量设置', 'Quantification'), ib('resetLFQ', t('恢复默认', 'Reset settings'), 'reset')) +
      select(
        'combine',
        [
          ['median', t('重复中位数', 'Median of replicates')],
          ['mean', t('重复均值', 'Mean of replicates')],
        ],
        s.pool,
        t('组内汇总', 'Within sample'),
      ) +
      select(
        'anchor',
        [
          ['-', t('不校正', 'No centering')],
          ...groups.map((x, i) => [i, t('参照 · ', 'Center · ') + cn(x.name)]),
        ],
        s.normal === 'none' ? '-' : groups.findIndex((r) => r.name === s.anchor),
        t('中位偏差校正', 'Median bias correction'),
      ) +
      rangeField('maxcv', t('任一组 CV 上限', 'Max CV in either sample'), s.maxcv, 5, 175, 5, '%') +
      '<div id="params-error" role="alert"></div>' +
      btn('applyQuant', t('应用设置', 'Apply'), 'reset', 'primary wide') +
      '<dl><dt>' +
      t('全部 MAE', 'Unfiltered MAE') +
      '</dt><dd>' +
      fixed(q.full.mae, 3) +
      '</dd><dt>' +
      t('校正量', 'Offset') +
      '</dt><dd>' +
      diff(q.shift, 3) +
      '</dd></dl>' +
      '<p class="caption">' +
      t(
        'CV 使用技术重复的样本标准差。用已知真值校正后，参照组不再是独立验证。',
        'CV uses the sample standard deviation. A group used to center against known ratios is no longer an independent validation.',
      ) +
      '</p>',
    'controls-panel',
  );
  const titleText = t('本地蛋白组强度', 'Local protein intensities');
  $('#main').innerHTML =
    heading(
      t('蛋白质组定量', 'Quantitative proteomics'),
      t(
        '对照已知混合比，检查定量偏差与技术重复的一致性。',
        'Check precision across technical replicates and accuracy against known mixture ratios.',
      ),
      row(
        s.custom ? btn('orig', t('清除输入', 'Clear input'), 'reset') : '',
        btn('loadQ', t('导入强度表', 'Import areas'), 'upload'),
      ),
    ) +
    metrics([
      [t('保留蛋白组', 'Retained'), g.n, '/ ' + rows.length],
      [t('平均绝对误差', 'Mean absolute error'), fixed(g.mae, 3), 'log₂'],
      [t('偏差中位数', 'Median bias'), diff(g.bias, 3), 'log₂'],
      [
        t('绝对误差 ≤ 0.5', 'Absolute error ≤ 0.5'),
        pct(g.within),
        null,
        t('保留组占比', 'of retained groups'),
      ],
    ]) +
    split(
      panel(
        title(titleText, badge('3 + 3 ' + t('技术重复', 'technical replicates'))) +
          row(
            ...groups.map((v, i) => dot(cn(v.name), mapG(v, i))),
            dot(t('超阈值', 'Flagged'), '#aeb8c4'),
          ) +
          chart('ma', 305, t('比值与平均丰度', 'Ratio versus abundance')) +
          small(
            t(
              '点选散点查看原始面积。横线为指定混合比，灰点不计入筛选后统计。',
              'Select a point for areas. Horizontal lines mark expected ratios. Grey points are excluded from filtered metrics.',
            ),
          ),
      ),
      filters,
    ) +
    panel(
      title(t('分组误差', 'Error by group'), badge('A / B', 'violet')) +
        table(
          [
            t('组别', 'Group'),
            'n',
            t('目标 log₂', 'Target log₂'),
            t('中位数', 'Median'),
            t('偏差', 'Bias'),
            'MAE',
            'P10 – P90',
          ],
          groups.map((r) => [
            cn(r.name),
            r.n + ' / ' + r.total,
            r.expected ?? t('多值', 'Varies'),
            fixed(r.med, 3),
            diff(r.bias, 3),
            fixed(r.mae, 3),
            diff(r.p10, 2) + ' – ' + diff(r.p90, 2),
          ]),
        ) +
        (s.custom
          ? ''
          : notice(
              t(
                'A 组按人、酵母、大肠杆菌计为 65% / 30% / 5%，B 组为 65% / 15% / 20%。三次重复用于评估测量精密度，不能视为三名独立受试者。',
                'Human / yeast / E. coli by mass is 65% / 30% / 5% in A and 65% / 15% / 20% in B. The triplicates describe technical precision.',
              ),
            )),
    ) +
    '<div class="split even" id="protein"></div>' +
    panel(
      title(t('逐组复核', 'Review protein groups'), badge(t('可排序', 'Sortable'))) +
        '<div id="proteins"></div>',
    ) +
    source(
      link(
        'https://github.com/IFIproteomics/LFQbench/tree/64d41fffd9f8c60d1479a8c8d7c0cfbc444099cb/ext/data/vignette_examples/hye124',
        'LFQbench · PeakView 64w',
      ) +
        ' · ' +
        link('https://doi.org/10.1038/nbt.3685', 'Navarro et al.') +
        ' · ' +
        link('https://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY-NC-SA 4.0') +
        '<p>' +
        t(
          '上方结果来自本次本地导入的面积表。LFQbench 只提供外部参考，本公开版未附其测量数据；未从原始谱图重新搜库。 ',
          'Results are from the locally imported area table. LFQbench is an external reference only; its measurements are not bundled. Raw spectra were not searched here.',
        ) +
        '</p>',
    );
  const family = groups.map((v, i) => ({
    kind: 'scatter',
    points: subset.filter((x) => x.group === v.name).map((x) => [x.abundance, x.ratio, x.i]),
    color: mapG(v, i),
    r: 3.3,
    alpha: 0.75,
  }));
  family.unshift({
    kind: 'scatter',
    points: rows.filter((x) => !x.keep).map((x) => [x.abundance, x.ratio, x.i]),
    color: '#aeb8c4',
    alpha: 0.65,
  });
  function detail(i, scroll = false) {
    const x = rows[i];
    if (!x) return;
    s.focus = i;
    const peps = peptideSummary(input, i, s.pool, q.shift);
    $('#protein').innerHTML =
      panel(
        title(protName(x.id), badge(cn(x.group))) +
          '<p class="wrap">' +
          esc(x.id) +
          '</p>' +
          chart('sampleArea', 170, t('六次面积', 'Six areas')) +
          row(
            dot('A · CV ' + fixed(x.ca, 1) + '%', palette[0]),
            dot('B · CV ' + fixed(x.cb, 1) + '%', palette[1]),
          ),
      ) +
      panel(
        title(
          t('蛋白组证据', 'Group evidence'),
          badge('log₂ ' + diff(x.ratio, 3), x.keep ? '' : 'amber'),
        ) +
          (peps.length
            ? '<p>' +
              peps.length +
              t(' 条肽前体记录', ' peptide precursors') +
              '</p><div class="pep-list">' +
              table(
                [t('肽段', 'Peptide'), 'z', 'log₂ A/B'],
                peps.map((p) => [p.id, p.z, diff(p.ratio, 3)]),
              ) +
              '</div>'
            : table(
                [t('重复', 'Replicate'), 'A', 'B'],
                [0, 1, 2].map((k) => [k + 1, num(x.a[k], 2), num(x.b[k], 2)]),
              )),
      );
    plot('sampleArea', {
      base: true,
      xlim: [0.5, 6.5],
      xticks: [1, 2, 3, 4, 5, 6],
      formatX: (i) => (i <= 3 ? 'A' + i : 'B' + (i - 3)),
      series: [x.a, x.b].map((v, k) => ({
        kind: 'bar',
        points: v.map((y, j) => [j + 1 + 3 * k, y]),
        color: palette[k],
      })),
      ylabel: t('峰面积', 'Area'),
      left: 65,
      tip: (p) => (p[0] <= 3 ? 'A' + p[0] : 'B' + (p[0] - 3)) + '  ' + num(p[1], 3),
    });
    if (scroll) $('#protein').scrollIntoView({ block: 'center' });
  }
  plot('ma', {
    series: family,
    hlines: groups.filter((v) => v.expected !== null).map((r) => [r.expected, colors.get(r.name)]),
    ylabel: 'log₂ (A / B)',
    xlabel: t('两组 log₂ 丰度的均值', 'Mean log₂ abundance'),
    tip: (p) => [
      protName(rows[p[2]].id),
      'log₂ A/B  ' + diff(p[1], 3),
      t('误差 ', 'Error ') + diff(rows[p[2]].error, 3),
    ],
    pick: (p) => detail(p[2], true),
  });
  detail(s.focus);
  paged('proteins', headers, tableRows, { pick: (i) => detail(i, true), current: s.focus });
  click('applyQuant', () => {
    const index = $('#anchor').value,
      opts = {
        normal: index === '-' ? 'none' : 'anchor',
        anchor: index === '-' ? groups[0].name : groups[+index].name,
        pool: $('#combine').value,
        maxcv: +$('#maxcv').value,
      };
    try {
      quantify(input, opts);
      setState(s, opts);
    } catch (e) {
      $('#params-error').textContent = message(e);
    }
  });
  click('resetLFQ', () => setState(s, defaults));
  click('orig', () => setState(s, { ...defaults, custom: null, hash: null }));
  const features = rows.map((r) => [r.id, r.group, ...r.a, ...r.b, r.ref]);
  click('loadQ', () =>
    importData({
      name: t('导入已知比例基准', 'Import a known-ratio benchmark'),
      keys: lfqHeaders.join(','),
      desc: t(
        '每行一条唯一蛋白组，A 与 B 各三个正值技术重复，期望值按 log₂(A/B) 填写。最多 10,000 行。',
        'One unique group per row, six positive areas and a known target log₂(A/B). Up to 10,000 rows.',
      ),
      parse: readLFQ,
      after: (custom, hash) => setState(s, { ...defaults, custom, hash }),
    }),
  );
  updateReport({
    id: 'lfq',
    title: titleText,
    files: s.custom ? [] : ['lfq'],
    custom: s.hash,
    params: { pool: s.pool, max_cv: s.maxcv, normalization: s.normal, anchor: s.anchor },
    summary: { ...g, shift: q.shift, unfiltered_mae: q.full.mae },
    columns: headers,
    rows: rows.map((x) => [
      x.id,
      x.group,
      x.ca,
      x.cb,
      x.ratio,
      x.ref,
      x.error,
      x.keep ? 'retained' : 'flagged',
    ]),
    details: { groups, rows },
    inputs: [
      ['areas', lfqHeaders, features],
      ...(!s.custom
        ? [
            [
              'peptides',
              ['protein', 'peptide', 'z', 'A1', 'A2', 'A3', 'B1', 'B2', 'B3'],
              input.peptides.map(([i, ...v]) => [rows[i].id, ...v]),
            ],
          ]
        : []),
    ],
  });
}

function assay(k) {
  const dict = {
    RIIa: 'FcγRIIa 131R',
    RIIIa: 'FcγRIIIa 158V',
    FcRn: 'FcRn',
    SEC: t('SEC 总聚集体', 'SEC aggregates'),
    NR_CE: t('非还原 CE-SDS 聚集体', 'NR CE-SDS aggregates'),
    R_CE: t('还原 CE-SDS 聚集体', 'R CE-SDS aggregates'),
    fragments: t('还原 CE-SDS 片段', 'R CE-SDS fragments'),
  };
  return dict[k] || k;
}
function issueName(k) {
  const m = {
    registration: ['登记字段无效', 'Invalid registry'],
    duplicateID: ['重复标识', 'Duplicate ID'],
    duplicateCondition: ['批内重复条件', 'Duplicate condition'],
    unknownSample: ['登记无匹配', 'Unknown sample'],
    assay: ['未知检测项', 'Unknown assay'],
    unit: ['单位错误', 'Unit mismatch'],
    range: ['数值越界', 'Range'],
    number: ['读数无效', 'Invalid reading'],
    replicate: ['测量键重复', 'Duplicate measurement'],
    unmeasured: ['无有效读数', 'No valid result'],
    missing: ['缺少配对', 'Unpaired'],
  };
  return t(...m[k]);
}
export function stability(s) {
  if (!s.endpoint) s.endpoint = 'SEC';
  const original = pairedTables(data('stability')),
    dataset = s.custom || original;
  const r = review(dataset),
    state = s.endpoint,
    chosen = r.pairs.filter((x) => x.name === state);
  const summary = sensitivity(r.pairs, state),
    unit = units[endpoints.indexOf(state)],
    delta = unit === '%' ? t('百分点', 'pp') : t('倍数差', 'Δ fold');
  const h = [
    t('批次', 'Batch'),
    t('检测项', 'Assay'),
    t('单位', 'Unit'),
    t('避光', 'Dark'),
    t('光照', 'Light'),
    t('差值', 'Delta'),
    t('测量行', 'Rows'),
  ];
  const out = r.pairs.map((x) => [
    x.batch,
    x.name,
    x.unit,
    x.dark,
    x.light,
    diff(x.diff, 2),
    x.darkRow + ' / ' + x.lightRow,
  ]);
  const issues = [
    ...r.errors.map((x) => [
      x.file,
      x.row || '—',
      x.sample,
      x.assay || '—',
      x.issue.map(issueName).join(' · '),
    ]),
    ...r.unpaired.map((x) => [t('配对', 'Pair'), '—', x.batch, x.name, issueName('missing')]),
  ];
  const endpointOptions = endpoints.map((k) => [k, assay(k)]);
  const clean = !issues.length;
  const max = Math.max(1, ...chosen.flatMap((x) => [x.dark, x.light]));
  const panelBody =
    '<div id="pairs" class="pairbox">' +
    chosen
      .map((g) => {
        return (
          '<div class="pairgroup"><div class="minor"><b>' +
          t('批次 ', 'Batch ') +
          esc(g.batch) +
          '</b>' +
          badge(diff(g.diff, 2) + ' ' + delta, g.diff > 0 ? 'amber' : '') +
          '</div>' +
          [
            [t('避光', 'Dark'), g.dark, palette[1]],
            [t('光照', 'Light'), g.light, palette[0]],
          ]
            .map(
              ([k, v, c]) =>
                '<div class="barrow"><span>' +
                k +
                '</span><div class="track"><i style="width:' +
                (100 * v) / max +
                '%;background:' +
                c +
                '"></i></div><b>' +
                fixed(v, 2) +
                '</b></div>',
            )
            .join('') +
          '<p class="caption">' +
          t('来源行 ', 'Source rows ') +
          g.darkRow +
          ' / ' +
          g.lightRow +
          ' · ' +
          esc(g.darkId) +
          ' / ' +
          esc(g.lightId) +
          '</p></div>'
        );
      })
      .join('') +
    (chosen.length ? '' : t('当前检测项无完整配对。', 'No complete pairs for this endpoint.')) +
    '</div>';
  const registry = parseRows(regHeaders, dataset.registry),
    results = parseRows(obsHeaders, dataset.obs);
  $('#main').innerHTML =
    heading(
      t('批次与稳定性', 'Batch & stability'),
      t(
        '从样本登记核对到逐项配对差值，隔离无法追溯的读数。',
        'Trace paired differences back to the registry. Isolate unresolved measurements.',
      ),
      row(
        s.custom ? btn('defaultBatch', t('恢复示例', 'Reset'), 'reset') : '',
        btn('batchImport', t('导入两张表', 'Import tables'), 'upload'),
      ),
    ) +
    metrics([
      [t('样本登记', 'Registered'), registry.length],
      [t('可关联读数', 'Linked'), r.ok.length, '/ ' + results.length],
      [t('有效配对', 'Complete pairs'), r.pairs.length],
      [
        t('核查问题', 'Issues'),
        issues.length,
        null,
        clean ? t('键与单位通过', 'Keys & units checked') : t('请复核来源行', 'Review rows'),
      ],
    ]) +
    split(
      panel(
        title(
          t('批内光照差值', 'Within-batch light effects'),
          select('endpoint', endpointOptions, state, t('检测项', 'Endpoint'), 'compact'),
        ) +
          row(
            dot(t('避光对照', 'Dark'), palette[1]),
            dot(t('光照', 'Light'), palette[0]),
            small(t('读数单位 ', 'Unit ') + unit),
          ) +
          panelBody,
      ),
      panel(
        title(t('差值解释', 'Interpreting the difference'), badge('n = ' + summary.n)) +
          metric(t('光照减避光 · 中位数', 'Median light − dark'), diff(summary.median), delta) +
          '<dl><dt>' +
          t('最小差值', 'Minimum') +
          '</dt><dd>' +
          diff(summary.min) +
          '</dd><dt>' +
          t('最大差值', 'Maximum') +
          '</dt><dd>' +
          diff(summary.max) +
          '</dd></dl>' +
          notice(
            s.custom
              ? t(
                  '同批次、同检测项严格配对。输入表须每批每条件一个样本，单位不自动转换。',
                  'Strict pairs by batch and assay. One sample per condition per batch. No implicit unit conversion.',
                )
              : t(
                  'A、B 两批制剂浓度不同。逐批描述，无法分离浓度与批次效应，不能外推货架期或据此放行。',
                  'A and B differ in formulation concentration. Batch and concentration are confounded. These observations cannot establish shelf life or authorize release.',
                ),
            'warn',
          ) +
          '<p>' +
          t(
            'SPR 数据为相对参照样的结合倍数，非动力学常数。',
            'SPR readouts are relative binding values, not kinetic constants.',
          ) +
          '</p>',
      ),
    ) +
    panel(
      title(
        t('追溯检查', 'Traceability checks'),
        badge(
          clean ? t('无键或单位错误', 'No key or unit issues') : t('需要复核', 'Review required'),
          clean ? '' : 'amber',
        ),
      ) +
        (clean
          ? notice(
              t(
                '逐行检查样本唯一性、批次条件、检测项、数值与单位。校验通过只表示可用于本次配对。',
                'Checked uniqueness, condition, assay, units and finite values. Passing supports this comparison only.',
              ),
            )
          : '<div id="issues"></div>'),
    ) +
    panel(title(t('配对证据表', 'Paired evidence')) + '<div id="stTable"></div>') +
    source(
      link(
        'https://doi.org/10.3390/antib14020031',
        'Walton et al. · Antibodies 2025, 14, 31 · Table 1',
      ) +
        ' · ' +
        link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0') +
        '<p>' +
        t(
          '内置 4 个条件、7 项读数来自公开论文表 1。样本键按表格标签规范化，排除独立标准品。行号对应可下载的整理表。',
          'The four bundled conditions and seven assays are from Table 1. Sample keys normalize the labels. The separate reference is excluded. Row numbers address the downloadable extracts.',
        ) +
        '</p>',
    );
  bind(s, [['endpoint', 'endpoint']]);
  paged('stTable', h, out, { size: 14 });
  if (issues.length)
    paged(
      'issues',
      [
        t('文件', 'File'),
        t('行', 'Row'),
        t('样本或批', 'Sample / batch'),
        t('检测', 'Assay'),
        t('问题', 'Issue'),
      ],
      issues,
    );
  click('defaultBatch', () => setState(s, { custom: null, hash: null, endpoint: 'SEC' }));
  click('batchImport', () =>
    importData({
      name: t('导入登记与测量表', 'Registry and results'),
      fields: [t('样本登记', 'Sample registry'), t('测量结果', 'Measurements')],
      desc: t(
        '条件仅用 dark / light。请使用以下检测项与单位。任何重复键相关的记录都会被隔离。',
        'Use dark / light conditions, exact assay codes and units below. All members of duplicate keys are quarantined.',
      ),
      keys:
        regHeaders.join(',') +
        '\n' +
        obsHeaders.join(',') +
        '\n\nfold   RIIa, RIIIa, FcRn\n%      SEC, NR_CE, R_CE, fragments',
      example: () => [
        csvString(regHeaders, parseRows(regHeaders, original.registry)),
        csvString(obsHeaders, parseRows(obsHeaders, original.obs)),
      ],
      parse: (a, b) => ({
        registry: csvTable(a, regHeaders, 1000),
        obs: csvTable(b, obsHeaders, 7000),
      }),
      after: (custom, hash) => {
        const m = review(custom);
        setState(s, {
          custom,
          hash,
          endpoint: m.pairs.find((g) => g.name === 'SEC')?.name || m.pairs[0]?.name || 'SEC',
        });
      },
    }),
  );
  updateReport({
    id: 'stability',
    title: assay(state),
    files: s.custom ? [] : ['stability'],
    custom: s.hash,
    params: { endpoint: state, contrast: 'light minus dark' },
    summary: { ...summary, unit: delta, issues: issues.length },
    columns: h,
    rows: r.pairs.map((x) => [
      x.batch,
      x.name,
      x.unit,
      x.dark,
      x.light,
      x.diff,
      x.darkRow + ' / ' + x.lightRow,
    ]),
    details: r,
    inputs: [
      ['registry', regHeaders, registry],
      ['measurements', obsHeaders, results],
      ['issues', ['file', 'row', 'key', 'test', 'finding'], issues],
    ],
  });
}
