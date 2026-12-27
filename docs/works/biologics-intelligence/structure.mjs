import {
  $,
  $$,
  t,
  esc,
  fixed,
  pct,
  diff,
  seg,
  select,
  rangeField,
  btn,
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
  paged,
  dot,
} from './ui.mjs';
import { compare, lddt, region, rms, transitions, multiRef } from './lib/math.mjs';
import { colors } from './lib/geometry.mjs';
import {
  readPDB,
  caPDB,
  comparePDB,
  templateCase,
  compareMasks,
  templateTrace,
} from './lib/sequences.mjs';
import { plot, palette } from './plots.mjs';
import { stage, showModel } from './viewer.mjs';
const pdbLink = (id) => link('https://www.rcsb.org/structure/' + id, 'PDB ' + id);
const purple = '#7257bb',
  ochre = '#bd681d';
const fmt = (n) => fixed(n, 3);
function downloadPdbData(x) {
  return x.ab.xyz.map((q, j) => [x.ab.pos[j], x.ab.seq[j], x.ab.imgt[j], ...q]);
}
function compSummary(x, r, s) {
  const curve = t('全部匹配位点', 'All matched sites');
  const group = s.mode === 'global' ? curve : t('仅框架区', 'Framework only');
  const v = r.rows.map((k) => k.err),
    high = v.filter((n) => n >= s.cut).length;
  const units = [
    [t('全局 RMSD', 'Global RMSD'), fmt(r.rmsd), 'Å'],
    [t('框架拟合后的 CDR3', 'CDR3 after FR fit'), fmt(r.cdr3), 'Å'],
    ['lDDT-Cα', fmt(r.lddt), ''],
    [t('匹配 Cα', 'Matched Cα'), r.rows.length + ' / ' + x.ab.xyz.length, ''],
  ];
  const blocks = ['CDR1', 'CDR2', 'CDR3', 'FR'].map((k) => {
    const sub = r.rows.filter((e) => e.region.startsWith(k));
    return [k, sub.length, rms(sub.map((e) => e.err))];
  });
  const max = Math.max(0.5, ...blocks.map((b) => b[2] || 0));
  return panel(
    title(
      t('偏差概览', 'Deviation summary'),
      badge(s.mode === 'global' ? t('全局拟合', 'Global fit') : t('框架拟合', 'FR fit')),
    ) +
      metrics(units, 'two') +
      '<div class="minor">' +
      t('区域 RMSD', 'Regional RMSD') +
      small(group) +
      '</div><div class="bars">' +
      blocks
        .map(
          ([key, n, val]) =>
            '<div class="barrow"><span>' +
            key +
            '</span><div class="track"><i style="width:' +
            (100 * (val || 0)) / max +
            '%;background:' +
            (key === 'CDR3' ? ochre : '#7767bb') +
            '"></i></div><b>' +
            fmt(val) +
            '</b></div>',
        )
        .join('') +
      '</div>' +
      '<p class="caption">' +
      t(
        '单位为 Å。主指标固定拟合口径，区域条形图随拟合范围变化。',
        'Units in Å. Summary metrics have fixed definitions. Bars follow the selected alignment.',
      ) +
      '</p>' +
      '<div class="focusbox"><div class="minor">' +
      t('位点偏差 ≥ ', 'Deviation ≥ ') +
      fixed(s.cut, 1) +
      ' Å <b id="flag-count">' +
      high +
      ' / ' +
      v.length +
      '</b></div>' +
      '<div class="thinbar"><i style="width:' +
      (100 * high) / v.length +
      '%"></i></div></div>',
    'summary',
  );
}
function compareMethods(lib, id) {
  const { inputs, ...metrics } = compareMasks(lib, id);
  return { ...metrics, runs: inputs.map((item) => compare(item)) };
}
function methodsTable(lib) {
  return Object.keys(lib).map((id) => {
    const {
      n,
      template,
      identity,
      runs: [a, b],
    } = compareMethods(lib, id);
    return [id, template, pct(identity), n, a.loop, fmt(a.rmsd), fmt(b.rmsd), fmt(a.cdr3), fmt(b.cdr3)];
  });
}
export function structure(s) {
  const library = data('vhh');
  if (!s.id)
    Object.assign(s, {
      id: '3G9A',
      mode: 'global',
      model: 'igfold',
      cut: 2,
      view: 'err',
      pick: null,
      layers: { partner: true, ab: true, model: true, cdr3: true },
    });
  const { id, mode, model } = s;
  const orig = library[id];
  const x = model === 'template' ? templateCase(id, library) : model === 'pdb' ? s.external : orig;
  const r = compare(x, mode),
    y = x.ab,
    a = x.ag;
  const name =
    model === 'template'
      ? t('模板 ', 'Template ') + x.estimate.id
      : model === 'pdb'
        ? t('导入链 ', 'File chain ') + x.external
        : 'IgFold';
  const L = s.layers;
  const sample = Object.values(library).map((v) => [
    v.pdb,
    v.pdb + '  ·  ' + v.ab.name + ' / ' + v.ag.name,
  ]);
  const modelChoices = [
    ['igfold', t('IgFold 存档预测', 'IgFold archive')],
    ['template', t('留一模板投影', 'Template control')],
  ];
  if (s.external) modelChoices.push(['pdb', t('导入的 PDB', 'Imported PDB')]);
  const title3 = id + '   ' + y.name + ' / ' + a.name;
  const scene = stage(title3, 'X-ray  ·  ' + fixed(x.res) + ' Å', [
    ['partner', a.name + ' · ' + a.chain, colors.partner, L.partner],
    ['ab', 'VHH · ' + y.chain, colors.ab, L.ab],
    ['cdr3', 'CDR3', colors.loop, L.cdr3],
    ['model', name, colors.model, L.model],
  ]);
  const markers = [
    ['CDR1', '#7860b8'],
    ['CDR2', '#7860b8'],
    ['CDR3', '#a35818'],
  ].flatMap(([k, c]) => {
    const group = r.rows.filter((v) => v.region === k).map((e) => e.j + 1);
    return group.length ? [[group[0] - 0.5, group.at(-1) + 0.5, c, k]] : [];
  });
  const isErr = s.view === 'err';
  const selector = select('pdb', sample, id, t('晶体条目', 'Crystal entry'), 'compact');
  const tools = row(selector, btn('inputPdb', t('导入模型', 'Import model'), 'upload'));
  const how = mode === 'global' ? t('全局拟合', 'Global fit') : t('框架拟合', 'FR fit');
  const controls =
    '<div class="controls">' +
    select('predictor', modelChoices, model, t('模型', 'Model'), 'inline') +
    seg(
      'alignment',
      [
        ['global', t('整体拟合', 'Global fit')],
        ['frame', t('框架拟合', 'Framework fit')],
      ],
      mode,
    ) +
    (model === 'pdb' && s.support?.length > 1
      ? select(
          'chain',
          s.support.map((c) => [c.external, c.external]),
          x.external,
          t('链', 'Chain'),
          'inline',
        )
      : '') +
    '</div>';
  const sequence =
    '<div class="seqstrip" id="strip" aria-label="' +
    t('抗体残基', 'Antibody residues') +
    '">' +
    y.seq
      .split('')
      .map((aa, j) => {
        const k = r.rows.findIndex((e) => e.j === j);
        return (
          '<button class="aa ' +
          region(y.imgt[j]).slice(0, 3) +
          '" data-index="' +
          k +
          '" title="' +
          esc(aa + ' ' + y.pos[j] + ' · IMGT ' + (y.imgt[j] || '—')) +
          '" ' +
          (k < 0 ? 'disabled' : '') +
          '>' +
          aa +
          '</button>'
        );
      })
      .join('') +
    '</div>';
  const hdr = [
    t('PDB 编号', 'PDB site'),
    'AA',
    'IMGT',
    t('区域', 'Region'),
    t('全局偏差 Å', 'Global Δ Å'),
    t('框架偏差 Å', 'FR Δ Å'),
    'lDDT-Cα',
    t('邻居数', 'Neighbors'),
  ];
  const rows = r.rows.map((d) => [
    d.number,
    d.aa,
    d.imgt || '—',
    d.region,
    fmt(d.global),
    fmt(d.framework),
    fmt(d.local),
    d.neighbors,
  ]);
  const methodHeaders = [
    t('目标', 'Target'),
    t('模板', 'Template'),
    t('一致性', 'Identity'),
    'n',
    'n CDR3',
    'IgFold Å',
    t('模板 Å', 'Template Å'),
    'IgFold CDR3 Å',
    t('模板 CDR3 Å', 'Template CDR3 Å'),
  ];
  const methodRows = methodsTable(library);
  const bench = panel(
    title(
      t('同一位点集上的模型对照', 'Matched-support comparison'),
      badge(t('逐条目留一', 'Leave-one-entry-out'), 'violet'),
    ) +
      '<p>' +
      t(
        '只按输入序列选取其余条目中最相似的一条，转移对应 Cα。双方均有坐标的目标位点才进入下表，每个模型独立叠合。',
        'The nearest sequence among the remaining entries supplies a sparse Cα template. Both models are independently refit on exactly the same target positions.',
      ) +
      '</p>' +
      table(methodHeaders, methodRows) +
      notice(
        t(
          '模板只转移已对应的 Cα。3G9A 与 7E53 存在多个等分比对，所示为固定回溯顺序下的一种。四个案例中有相近序列和同论文条目，无法由此推断模型泛化能力、结合姿态或亲和力。',
          'Only aligned template Cα positions are used. 3G9A and 7E53 have multiple optimal alignments. One deterministic traceback is shown. Four cases include related sequences and a shared study. They cannot establish generalization, docking pose or affinity.',
        ),
      ),
  );
  $('#main').innerHTML =
    heading(
      t('抗体结构验证', 'Antibody structure validation'),
      t(
        '叠合纳米抗体预测与晶体结构，定位互补决定区的偏差。',
        'Compare VHH predictions to crystal structures and inspect local loop errors.',
      ),
      tools,
    ) +
    split(
      '<div class="mol-box">' + scene + controls + '</div>',
      compSummary(x, r, s),
      'primary-split',
    ) +
    (model !== 'igfold'
      ? notice(
          model === 'pdb'
            ? t(
                '仅比较与晶体链全局比对后完全一致的残基，IMGT 编号来自参考链。',
                'Only identical aligned residues enter. IMGT positions belong to the reference.',
              )
            : t(
                '按序列选择模板，保留已映射的对应位点，包含氨基酸不同的位点。此视图显示模板投影。',
                'Template selected by sequence. Mapped sites include substitutions. The view shows transferred Cα positions.',
              ),
        )
      : '') +
    panel(
      title(
        t('逐残基偏差', 'Residue profile'),
        seg(
          'view',
          [
            ['err', t('位置偏差', 'Distance')],
            ['lddt', 'lDDT-Cα'],
          ],
          s.view,
        ),
        t('选取曲线或序列中的残基，追踪其三维位置。', 'Pick a point or residue to locate it in 3D.'),
      ) +
        '<div class="profile">' +
        chart('res-chart', 204, t('残基位置误差', 'Residue error')) +
        '<div class="inspector" id="res-info"></div></div>' +
        sequence +
        '<div class="under">' +
        small(
          t(
            '横轴为已观测链的顺序，IMGT 与 PDB 编号在右侧单列。',
            'X uses observed chain order. IMGT and PDB IDs are shown separately.',
          ),
        ) +
        rangeField('cut', t('标记阈值', 'Flag at'), s.cut, 0.5, 5, 0.25, 'Å', 2) +
        '</div>',
    ) +
    bench +
    panel(title(t('位点明细', 'Site details'), badge(how)) + '<div id="siteTable"></div>') +
    source(
      [
        pdbLink(id),
        link('https://doi.org/' + x.doi, x.doi),
        link(
          'https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/0c2c0fa64ba6d29c01beb7f17db88acca15a937a/research/antibody-computational',
          t('存档来源', 'Archive'),
        ),
      ].join(' · ') +
        '<p>' +
        t(
          '晶体链中显示的荧光蛋白只提供空间背景。IgFold 1.0.1 存档为未精修的孤立 VHH 预测，按已发布的 0.001 Å 坐标重算。',
          'The fluorescence partner supplies crystal context only. IgFold 1.0.1 used isolated, unrefined VHHs. Metrics use archived coordinates rounded to 0.001 Å.',
        ) +
        '</p>',
    );
  const trace = model === 'template' ? templateTrace(x, r.aligned) : { xyz: r.aligned };
  const layers = () => [
    { on: L.partner, chain: a, opts: { color: colors.partner, pickOffset: 10000 } },
    {
      on: L.ab,
      chain: y,
      opts: { colorAt: (i) => (L.cdr3 && region(y.imgt[i]) === 'CDR3' ? colors.loop : colors.ab) },
    },
    {
      on: L.model,
      fit: false,
      chain: { xyz: trace.xyz },
      opts: { tube: true, breaks: trace.breaks, size: 0.25, color: colors.model, pickOffset: 20000 },
    },
  ];
  const take = (layer, i) => r.rows.findIndex((d) => (layer === 2 ? d.i === i : d.j === i));
  const description = (d) => d.aa + ' ' + d.number + '  ·  ' + d.region + '  ·  ' + fmt(d.err) + ' Å';
  let graph, viewer;
  function selectAt(k, focus = true) {
    if (k < 0 || !r.rows[k]) return;
    s.pick = k;
    const d = r.rows[k];
    $('#res-info').innerHTML =
      '<div class="minor"><b>' +
      esc(d.aa + ' ' + d.number) +
      '</b>' +
      badge(d.region, 'violet') +
      '</div><p>IMGT ' +
      esc(d.imgt || '—') +
      '  ·  ' +
      t('链 ', 'Chain ') +
      y.chain +
      '</p>' +
      '<dl><dt>' +
      esc(how) +
      '</dt><dd>' +
      fmt(d.err) +
      ' Å</dd><dt>lDDT-Cα</dt><dd>' +
      fmt(d.local) +
      '</dd><dt>' +
      t('邻居', 'Neighbors') +
      '</dt><dd>' +
      d.neighbors +
      '</dd></dl>';
    $$('.aa.active').forEach((b) => b.classList.remove('active'));
    const b = $('.aa[data-index="' + k + '"]');
    if (b) {
      b.classList.add('active');
      const box = $('#strip');
      if (b.offsetLeft - box.scrollLeft > box.clientWidth - 30 || b.offsetLeft < box.scrollLeft)
        box.scrollLeft = b.offsetLeft - box.clientWidth / 2;
    }
    graph?.pin(d.j + 1);
    if (focus) viewer?.select([y.xyz[d.j], r.aligned[d.i]]);
  }
  viewer = showModel({
    id: title3 + ' · ' + name + ' · ' + how,
    primary: y,
    other: a,
    rotation: { '9WPI': [25, 0], '3G9A': [24, 108], '3K1K': [22, 50], '7E53': [28, 48] }[id],
    layers,
    caption: (k, i) =>
      k === 1
        ? a.name + '   ' + a.seq[i] + a.pos[i]
        : r.rows[take(k, i)]
          ? description(r.rows[take(k, i)])
          : '',
    pick: (k, i) => {
      if (k !== 1) selectAt(take(k, i));
    },
    toggle: (key, on) => {
      if (!on && ['ab', 'model'].includes(key) && !L[key === 'ab' ? 'model' : 'ab']) return false;
      L[key] = on;
      if (key === 'cdr3' && on) {
        L.ab = true;
        $('[data-layer="ab"]').setAttribute('aria-pressed', 'true');
      }
      return true;
    },
  });
  const pts = r.rows.map((d, i) => [d.j + 1, isErr ? d.err : d.local, i]);
  graph = plot('res-chart', {
    series: [{ name: how, points: pts, kind: 'area', color: purple, width: 2, gap: 1.5 }],
    bands: markers,
    base: isErr,
    ylim: isErr ? [0, Math.max(s.cut * 1.15, ...r.rows.map((x) => x.err * 1.2))] : [0, 1.15],
    ylabel: isErr ? 'Δ Cα (Å)' : 'lDDT-Cα',
    xlabel: t('残基顺序', 'Residue index'),
    hlines: isErr ? [[s.cut, ochre]] : [],
    focusDot: (x) => pts.find((p) => p[0] === x),
    tip: (p, i) => [description(r.rows[i]), 'lDDT-Cα   ' + fmt(r.rows[i].local)],
    pick: (_, i) => selectAt(i),
  });
  const worst = r.rows.reduce((best, d, i) => (d.err > r.rows[best].err ? i : best), 0);
  selectAt(s.pick ?? worst, s.pick !== null);
  $$('.aa').forEach((b) => on(b, 'click', () => selectAt(+b.dataset.index)));
  paged('siteTable', hdr, rows, {
    pick: (i) => {
      selectAt(i);
      $('#mol').scrollIntoView({ block: 'center' });
    },
    current: s.pick,
  });
  bind(s, [
    ['alignment', 'mode'],
    ['view', 'view'],
    ['cut', 'cut', 'n'],
  ]);
  on('#pdb', 'change', (e) =>
    setState(s, {
      id: e.target.value,
      model: 'igfold',
      external: null,
      pick: null,
      support: null,
      hash: null,
    }),
  );
  on('#predictor', 'change', (e) => setState(s, { model: e.target.value, pick: null }));
  on('#chain', 'change', (e) =>
    setState(s, { external: s.support.find((d) => d.external === e.target.value), pick: null }),
  );
  click('inputPdb', () =>
    importData({
      name: t('导入预测结构', 'Import a structural model'),
      accept: '.pdb,.ent,.txt',
      desc: t(
        '读取第一模型中的标准氨基酸 Cα。与当前条目 ' +
          id +
          ' 的 VHH 链比对，至少 75% 参考位点需精确匹配。可在导入后选择合格链。示例为已公开存档中可对应的 IgFold Cα。',
        'Reads standard-residue Cα atoms in model 1. At least 75% of the ' +
          id +
          ' VHH positions must match exactly. Choose a qualifying chain after import. The example uses only matching archived IgFold Cα atoms.',
      ),
      keys: 'PDB  ·  ATOM  ·  CA  ·  ≤ 5 MB',
      example: () => [caPDB(orig, true)],
      parse: (raw) => {
        const good = [];
        for (const ch of readPDB(raw)) {
          try {
            good.push(comparePDB(orig, ch));
          } catch (e) {
            if (e.code !== 'coverage') throw e;
          }
        }
        if (!good.length) throw Object.assign(new Error(), { code: 'coverage' });
        return good.sort((a, b) => b.pairs.length - a.pairs.length);
      },
      after: (good, hash) =>
        setState(s, { model: 'pdb', external: good[0], support: good, pick: null, hash }),
    }),
  );
  updateReport({
    id: id + '-' + model,
    title: title3,
    files: ['vhh'],
    custom: model === 'pdb' ? s.hash : null,
    params: {
      reference: id,
      model,
      template: x.estimate?.id ?? null,
      chain: x.external || null,
      alignment: mode,
      threshold_A: s.cut,
      radius_A: 15,
    },
    summary: {
      rmsd_A: r.rmsd,
      cdr3_framework_A: r.cdr3,
      lddt_ca: r.lddt,
      common: r.rows.length,
      framework: r.fw,
      loop: r.loop,
      flagged: r.rows.filter((row) => row.err >= s.cut).length,
    },
    columns: hdr,
    rows: r.rows.map((d) => [
      d.number,
      d.aa,
      d.imgt,
      d.region,
      d.global,
      d.framework,
      d.local,
      d.neighbors,
    ]),
    details: {
      rows: r.rows,
      transform: r.transform,
      aligned_model_Ca: trace.xyz,
      correspondence: '[model index, reference index], both zero-based',
      pairs: x.pairs,
      matched_support: [methodHeaders, ...methodRows],
    },
    artifacts: [
      ['crystal-CA.pdb', caPDB(orig)],
      ['archive-matched-CA.pdb', caPDB(orig, true)],
    ],
    inputs: [
      ['reference-CA', ['author_id', 'AA', 'IMGT', 'x', 'y', 'z'], downloadPdbData(x)],
      [
        'model-CA',
        ['model_index_1', 'reference_index_1', 'author_id', 'x', 'y', 'z'],
        x.pairs.map(([i, j]) => [i + 1, j + 1, x.modelPos?.[i] ?? null, ...x.model[i]]),
      ],
    ],
  });
}

export function reference(s) {
  if (!s.key)
    Object.assign(s, { key: 'GFP', chain: 0, cut: 1, radius: 15, marker: null, visible: [true, true] });
  const lib = data('references'),
    p = lib[s.key],
    r = multiRef(p, s.radius),
    [first, second] = r.studies,
    c = r.chains[s.chain];
  const { a, b, changes, both } = transitions(r.rows, s.cut);
  const hdr = [
    t('位置', 'Position'),
    'AA',
    'pLDDT',
    first.id + ' Å',
    second.id + ' Å',
    'Δ Å',
    c.id + '/' + c.chain + ' Å',
    'lDDT-Cα',
    t('变化', 'Change'),
  ];
  const entries = r.rows.map((v, k) => [
    v.pos,
    v.aa,
    fixed(v.conf),
    fmt(v.a),
    fmt(v.b),
    diff(v.diff, 3),
    fmt(c.err[k]),
    fmt(c.local[k]),
    +changes.includes(v),
  ]);
  const scene = stage(s.key + ' · ' + c.id + ' / ' + c.chain, 'AlphaFold DB · ' + p.id, [
    ['0', t('晶体 Cα', 'Crystal Cα'), colors.partner, s.visible[0]],
    ['1', 'AFDB v6', colors.model, s.visible[1]],
  ]);
  const summary = panel(
    title(t('参考依赖性', 'Reference sensitivity'), badge(t('按研究分组', 'By study'))) +
      metrics(
        [
          [t('标记改变', 'Status changes'), changes.length, '/ ' + p.pos.length],
          [t('共同超阈值', 'Flagged in both'), both],
          [first.id + ' ' + t('超阈值', 'flags'), a],
          [second.id + ' ' + t('超阈值', 'flags'), b],
        ],
        'two',
      ) +
      rangeField('refcut', t('位置偏差阈值', 'Distance threshold'), s.cut, 0.25, 2.5, 0.05, 'Å', 2) +
      '<div class="taglist">' +
      (changes.map((v) => '<button data-spot="' + v.pos + '">' + v.aa + v.pos + '</button>').join('') ||
        small(t('两研究标记相同', 'No discordant flags'))) +
      '</div>' +
      '<div id="focus-ref" class="ref-focus"></div>',
    'summary',
  );
  $('#main').innerHTML =
    heading(
      t('多参考结构复核', 'Multiple-reference audit'),
      t(
        '固定同一份预测，检验更换实验参考会改变哪些判断。',
        'Hold the prediction fixed. See which residue calls depend on the reference.',
      ),
      seg(
        'protein',
        [
          ['GFP', 'GFP'],
          ['DsRed', 'DsRed'],
        ],
        s.key,
      ),
    ) +
    split(
      '<div class="mol-box">' +
        scene +
        '<div class="controls">' +
        select(
          'which',
          r.chains.map((v, i) => [i, v.id + '  /  ' + v.chain]),
          s.chain,
          t('实验链', 'Crystal'),
          'inline',
        ) +
        select(
          'radius',
          [
            [10, '10 Å'],
            [15, '15 Å'],
          ],
          s.radius,
          t('lDDT 邻域', 'lDDT radius'),
          'inline',
        ) +
        '</div></div>',
      summary,
      'primary-split',
    ) +
    panel(
      title(
        t('每项研究的位点中位偏差', 'Site medians by study'),
        row(dot(first.id, palette[0]), dot(second.id, palette[1])),
        t(
          '每条晶体链先独立拟合。同一研究内逐位点取中位数。',
          'Each chain is fitted independently. Medians are taken per position within a study.',
        ),
      ) +
        chart('refsPlot', 240, t('按研究分组的误差', 'Study errors')) +
        notice(
          t(
            '共同覆盖 ' +
              p.pos.length +
              ' / ' +
              p.total +
              ' 个位置。' +
              r.chains.length +
              ' 条晶体链只来自两项研究，不能按独立实验计数。',
            'Shared support is ' +
              p.pos.length +
              ' of ' +
              p.total +
              ' sites. The ' +
              r.chains.length +
              ' chains come from only two studies.',
          ),
        ),
    ) +
    split(
      panel(
        title(t('链级拟合', 'Chain-level fits')) +
          table(
            ['PDB', t('链', 'Chain'), 'RMSD Å', 'lDDT-Cα'],
            r.chains.map((k) => [k.id, k.chain, fmt(k.rmsd), fmt(k.lddt)]),
          ),
      ),
      panel(
        title(t('阈值敏感性', 'Threshold sensitivity')) +
          table(
            ['Å', first.id, second.id, t('标记改变', 'Changed')],
            [0.5, 0.75, 1, 1.25, 1.5, 2].map((cut) => {
              const d = transitions(r.rows, cut);
              return [fixed(cut), d.a, d.b, d.changes.length];
            }),
          ),
      ),
      'even',
    ) +
    panel(title(t('位置与置信度', 'Sites and confidence')) + '<div id="rr"></div>') +
    source(
      [
        pdbLink(first.id),
        pdbLink(second.id),
        link('https://alphafold.ebi.ac.uk/entry/' + p.id, 'AlphaFold DB · ' + p.id),
      ].join(' · ') +
        '<p>' +
        t(
          '使用公开预测快照与 Cα 晶体坐标。pLDDT 是模型置信度，lDDT-Cα 是在指定邻域内按晶体计算的局部得分。',
          'Public prediction snapshots with crystal Cα coordinates. pLDDT is model confidence. lDDT-Cα measures local agreement against the selected reference.',
        ) +
        '</p>',
    );
  let graph, view;
  const set = (k, mark = true) => {
    const v = r.rows[k];
    if (!v) return;
    s.marker = k;
    $('#focus-ref').innerHTML =
      '<div class="minor"><b>' +
      v.aa +
      v.pos +
      '</b><span>pLDDT ' +
      fixed(v.conf) +
      '</span></div><dl><dt>' +
      first.id +
      '</dt><dd>' +
      fmt(v.a) +
      ' Å</dd><dt>' +
      second.id +
      '</dt><dd>' +
      fmt(v.b) +
      ' Å</dd><dt>Δ</dt><dd>' +
      diff(v.diff, 3) +
      ' Å</dd></dl>';
    graph?.pin(v.pos);
    if (mark) view?.select([c.xyz[k], c.fitted[k]]);
  };
  const layers = () =>
    [c.xyz, c.fitted].map((xyz, i) => ({
      chain: { xyz },
      on: s.visible[i],
      opts: {
        pickOffset: i * 10000,
        tube: true,
        size: i ? 0.31 : 0.47,
        color: i ? colors.model : colors.partner,
      },
    }));
  view = showModel({
    id: s.key + ' ' + c.id + ' ' + c.chain + ' · AFDB',
    primary: { xyz: c.xyz },
    mode: 'ref',
    layers,
    pick: (_, i) => set(i),
    caption: (_, i) => p.seq[i] + p.pos[i] + ' · ' + fmt(c.err[i]) + ' Å',
    toggle: (k, on) => {
      if (!on && !s.visible[1 - k]) return false;
      s.visible[+k] = on;
      return true;
    },
  });
  graph = plot('refsPlot', {
    series: r.studies.map((v, i) => ({
      name: v.id,
      color: palette[i],
      points: v.scores.map((z, k) => [p.pos[k], z]),
      gap: 1.1,
    })),
    hlines: [[s.cut, ochre]],
    bands: changes.map((v) => [v.pos - 0.5, v.pos + 0.5, '#d17225']),
    base: true,
    ylabel: 'Δ Cα (Å)',
    xlabel: 'UniProt · ' + p.id,
    pick: (_, i) => set(i),
    tip: (_, i) => [
      p.seq[i] + p.pos[i],
      first.id + '  ' + fmt(r.rows[i].a) + ' Å',
      second.id + '  ' + fmt(r.rows[i].b) + ' Å',
    ],
  });
  set(s.marker ?? (changes.length ? r.rows.indexOf(changes[0]) : 0), s.marker !== null);
  $$('[data-spot]').forEach((el) => on(el, 'click', () => set(p.pos.indexOf(+el.dataset.spot))));
  paged('rr', hdr, entries, {
    pick: (k) => {
      set(k);
      $('#mol').scrollIntoView({ block: 'center' });
    },
  });
  bind(s, [
    ['which', 'chain', 'n'],
    ['radius', 'radius', 'n'],
    ['refcut', 'cut', 'n'],
  ]);
  bindSegments('protein', (k) => setState(s, { key: k, marker: null, chain: 0 }));
  updateReport({
    id: p.id,
    title: s.key + ' · ' + first.id + ' / ' + second.id,
    files: ['references'],
    params: { prediction: p.id, chain: c.chain, pdb: c.id, cutoff_A: s.cut, radius_A: s.radius },
    summary: { n: p.pos.length, total: p.total, changes: changes.length, both, A: a, B: b },
    columns: hdr,
    rows: r.rows.map((v, k) => [
      v.pos,
      v.aa,
      v.conf,
      v.a,
      v.b,
      v.diff,
      c.err[k],
      c.local[k],
      +changes.includes(v),
    ]),
    details: {
      studies: r.studies,
      rows: r.rows,
      chains: r.chains.map(({ id, chain, err, rmsd, lddt, local }) => ({
        id,
        chain,
        err,
        rmsd,
        lddt,
        local,
      })),
    },
    inputs: [
      [
        'coordinates',
        ['id', 'chain', 'pos', 'AA', 'x', 'y', 'z'],
        [{ id: p.id, chain: 'AF', xyz: p.model }, ...r.chains].flatMap((x) =>
          x.xyz.map((q, i) => [x.id, x.chain, p.pos[i], p.seq[i], ...q]),
        ),
      ],
    ],
  });
}
