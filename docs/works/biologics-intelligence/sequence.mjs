import {
  $,
  $$,
  t,
  esc,
  fixed,
  pct,
  num,
  seg,
  select,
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
import {
  fasta,
  fastaString,
  describe,
  align,
  histogramSummary,
  repertoire,
  airrKeys,
  templateQuery,
  recoveries,
} from './lib/sequences.mjs';
import { region, range, mean } from './lib/math.mjs';
import { plot, palette } from './plots.mjs';
function modelPanel() {
  const bundle = data('recovery'),
    scores = recoveries(bundle);
  const headers = [
    'PDB',
    'T',
    'n',
    t('全链均值', 'Chain mean'),
    t('CDR3 均值', 'CDR3 mean'),
    t('全链范围', 'Range'),
    t('组成基线', 'Shuffle'),
  ];
  const rows = scores.map((r) => [
    r.pdb,
    r.temp,
    r.n,
    pct(r.mean),
    pct(r.loop),
    pct(r.min) + ' – ' + pct(r.max),
    pct(r.baseline),
  ]);
  const anti = bundle.antifold.map((v) => [
    v.pdb,
    v.n,
    pct(v.native_argmax_recovery),
    v.cdr3_n,
    pct(v.cdr3_argmax_recovery),
  ]);
  $('#main').insertAdjacentHTML(
    'beforeend',
    metrics([
      [t('参考结构', 'Structures'), 4],
      [t('样本总数', 'Samples'), bundle.proteinmpnn.length],
      [t('采样温度', 'Temperatures'), new Set(scores.map((r) => r.temp)).size],
      [t('每个条件', 'Per condition'), scores[0].n],
    ]) +
      panel(
        title(
          t('天然残基恢复率', 'Native residue recovery'),
          row(dot(t('全链', 'Full chain'), palette[0]), dot('CDR3', palette[1])),
          'ProteinMPNN · v_48_020',
        ) +
          chart('rec', 250, t('全链与 CDR3 恢复率', 'Full-chain and CDR3 recovery')) +
          table(headers, rows) +
          notice(
            t(
              '汇总既有 64 个样本。每个条件的 8 次采样不等于 8 个独立结构，组成基线为各氨基酸频率平方和。',
              'Summary of 64 archived draws. Eight samples per condition share a structure. The baseline is the sum of squared amino-acid frequencies.',
            ),
          ),
      ) +
      panel(
        title('AntiFold · 0.4.0', badge(t('逐位点最高分', 'Per-site argmax'), 'violet')) +
          table(['PDB', 'n', t('全链', 'Chain'), 'n CDR3', 'CDR3'], anti) +
          '<p>' +
          t(
            '逐位点最高分与温度采样不是同一个统计量。天然残基恢复率不能说明表达、稳定性或活性。',
            'Argmax and sampled recovery have different meanings. Neither establishes expression, stability or activity.',
          ) +
          '</p>',
      ) +
      source(
        link(
          'https://github.com/YanPAN2003/biomedical-ai-portfolio/blob/0c2c0fa64ba6d29c01beb7f17db88acca15a937a/docs/works/antibody-computational/results.json',
          t('公开归档的逐样本统计', 'Archived per-draw statistics'),
        ),
      ),
  );
  plot('rec', {
    series: ['mean', 'loop'].map((k, i) => ({
      name: k,
      points: scores.map((s, j) => [j + (i ? 0.17 : -0.17), s[k] * 100, j]),
      kind: 'bar',
      scale: 0.3,
      color: palette[i],
    })),
    xlim: [-0.5, 7.5],
    ylim: [0, 100],
    xticks: range(8),
    formatX: (i) => String(i + 1),
    ylabel: '%',
    xlabel: t('对应下表行号', 'Table row'),
    tip: (p, i) => [
      scores[i].pdb + ' · T ' + scores[i].temp,
      t('全链 ', 'Chain ') + pct(scores[i].mean),
      'CDR3 ' + pct(scores[i].loop),
    ],
  });
  updateReport({
    id: 'recovery',
    title: t('逆折叠对照', 'Recovery control'),
    files: ['recovery'],
    params: { condition: 'pdb,temperature' },
    summary: { draws: 64, entries: 4 },
    columns: [
      'pdb',
      'temperature',
      'n',
      'chain_mean',
      'cdr3_mean',
      'chain_min',
      'chain_max',
      'composition_baseline',
    ],
    rows: scores.map((r) => [r.pdb, r.temp, r.n, r.mean, r.loop, r.min, r.max, r.baseline]),
    details: { scores, antifold: bundle.antifold },
    inputs: [
      ['proteinmpnn', Object.keys(bundle.proteinmpnn[0]), bundle.proteinmpnn.map(Object.values)],
    ],
  });
}
export function sequence(s) {
  const lib = data('vhh'),
    keys = Object.keys(lib);
  if (!s.tab) Object.assign(s, { tab: 'seq', win: 9, index: 0, ref: '3K1K' });
  $('#main').innerHTML = heading(
    t('蛋白序列分析', 'Protein sequence analysis'),
    t(
      '查看序列组成、局部疏水性及已发布的抗体工程计算。',
      'Inspect composition, hydropathy and archived antibody engineering benchmarks.',
    ),
    seg(
      'seqtab',
      [
        ['seq', t('序列检查', 'Sequence')],
        ['rec', t('逆折叠复核', 'Recovery')],
      ],
      s.tab,
    ),
  );
  bindSegments('seqtab', (v) => setState(s, { tab: v }));
  if (s.tab === 'rec') {
    modelPanel();
    return;
  }
  const built = keys.map((k) => ({ id: k + ' · ' + lib[k].ab.name, seq: lib[k].ab.seq, pdb: k }));
  const cohort = s.custom || built,
    q = cohort[s.index];
  const x = describe(q.seq, s.win),
    native = q.pdb ? lib[q.pdb].ab : null;
  const aln = align(q.seq, lib[s.ref].ab.seq);
  const ref = lib[s.ref].ab;
  const mapped = new Map(aln.paired);
  const candidate = templateQuery(q.seq, lib, q.pdb);
  const seqHTML = q.seq
    .split('')
    .map((a, i) => {
      const imgt = native?.imgt?.[i],
        tag = imgt ? region(imgt) : '';
      return (
        '<span class="' +
        tag.slice(0, 3) +
        '" data-pos="' +
        i +
        '" title="' +
        a +
        (i + 1) +
        (imgt ? ' · IMGT ' + esc(imgt) : '') +
        '">' +
        a +
        '</span>'
      );
    })
    .join('');
  const header = [
    'i',
    'AA',
    'IMGT',
    t('区域', 'Region'),
    'KD (' + s.win + ')',
    s.ref + ' i',
    s.ref + ' AA',
  ];
  const rows = q.seq
    .split('')
    .map((a, i) => [
      i + 1,
      a,
      native?.imgt[i] || '—',
      region(native?.imgt[i]),
      fixed(x.rolling[i], 3),
      mapped.has(i) ? mapped.get(i) + 1 : '—',
      ref.seq[mapped.get(i)] || '—',
    ]);
  const block = aln.columns.slice(0, 700);
  const compareText = range(Math.ceil(block.length / 54))
    .map((j) => {
      const seg = block.slice(j * 54, j * 54 + 54);
      return (
        'Q    ' +
        seg.map(([k]) => q.seq[k] || '-').join('') +
        '\n     ' +
        seg.map(([a, b]) => (q.seq[a] === ref.seq[b] ? '|' : ' ')).join('') +
        '\n' +
        s.ref +
        ' ' +
        seg.map(([, k]) => ref.seq[k] || '-').join('')
      );
    })
    .join('\n\n');
  const comp = panel(
    title(t('氨基酸组成', 'Composition'), badge('AA · 20')) +
      '<div class="composition">' +
      x.composition
        .sort((a, b) => b.count - a.count)
        .map(
          (c) =>
            '<div><b>' +
            c.aa +
            '</b><span>' +
            c.count +
            '</span><i style="width:' +
            Math.min(100, (c.count / x.n) * 550) +
            '%"></i></div>',
        )
        .join('') +
      '</div>' +
      '<div class="minor">N–X–S/T · X ≠ P <b>' +
      x.sites.length +
      '</b></div><p>' +
      esc(
        x.sites.map(([n, z]) => n + ' ' + z).join('  ·  ') ||
          t('未找到该序列模式', 'No matching motif'),
      ) +
      '</p>' +
      small(
        t(
          '仅检查模式，无法确定是否真正发生糖基化。',
          'A sequon alone does not establish glycosylation.',
        ),
      ),
  );
  $('#main').insertAdjacentHTML(
    'beforeend',
    '<div class="tools">' +
      select(
        'seqID',
        cohort.map((r, i) => [i, r.id]),
        s.index,
        t('序列', 'Sequence'),
        'inline',
      ) +
      row(
        s.custom ? btn('resetQ', t('恢复示例', 'Reset'), 'reset') : '',
        btn('inSeq', t('导入 FASTA', 'Import FASTA'), 'upload', 'primary'),
      ) +
      '</div>' +
      metrics([
        [t('残基数', 'Residues'), q.seq.length],
        [t('平均分子质量', 'Average mass'), fixed(x.avgMass, 2), 'Da'],
        ['GRAVY', fixed(x.gravy, 3)],
        ['ε₂₈₀ · ' + t('还原态', 'reduced'), num(x.epsilon), 'M⁻¹cm⁻¹'],
      ]) +
      split(
        panel(
          title(
            t('滑窗疏水性', 'Local hydropathy'),
            select(
              'win',
              [5, 9, 15, 21].map((k) => [k, k + ' AA']),
              s.win,
              t('窗口', 'Window'),
              'inline',
            ),
          ) +
            chart('gravy', 210, 'Kyte–Doolittle') +
            '<div class="seqwrap" id="seq-track">' +
            seqHTML +
            '</div>' +
            '<div class="row">' +
            (native
              ? dot('CDR', '#d98635') + small(t('IMGT 取自公开编号', 'Archived IMGT labels'))
              : small(
                  t('自定义序列不推断 IMGT 编号', 'No inferred IMGT numbering for local sequences'),
                )) +
            '<b id="focusAA" class="push"></b></div>',
        ),
        comp,
      ) +
      panel(
        title(
          t('全局序列比对', 'Global alignment'),
          select(
            'ref',
            keys.map((k) => [k, k + ' · ' + lib[k].ab.name]),
            s.ref,
            t('参考', 'Reference'),
            'inline',
          ),
        ) +
          row(
            badge(t('一致性 ', 'Identity ') + pct(aln.identity)),
            badge(t('覆盖率 ', 'Coverage ') + pct(aln.coverage), 'violet'),
            small('Needleman–Wunsch · +2 / −1 / −3'),
          ) +
          '<pre class="aligned">' +
          esc(compareText) +
          '</pre>' +
          (aln.columns.length > 700
            ? small(
                t(
                  '预览前 700 列，完整比对见 JSON。',
                  'First 700 columns shown. JSON contains all columns.',
                ),
              )
            : '') +
          notice(
            t(
              '平均质量按无修饰的独立多肽链加一分子水计算。晶体记录只含观察到的残基，缺失片段和共价修饰会影响完整质量。',
              'Mass assumes an unmodified single peptide plus water. Observed crystal residues exclude any missing segments or covalent modifications.',
            ),
          ),
      ) +
      panel(
        title(
          t('稀疏模板估计', 'Sparse template estimate'),
          badge(
            candidate.supported ? candidate.id : t('覆盖不足', 'Insufficient'),
            candidate.supported ? '' : 'amber',
          ),
        ) +
          '<p>' +
          t(
            '从四条公开链剔除相同序列，按全局一致性选择 ' +
              candidate.id +
              '。一致性 ' +
              pct(candidate.identity) +
              '，目标覆盖率 ' +
              pct(candidate.coverage) +
              '。',
            'After removing identical sequences, ' +
              candidate.id +
              ' ranks first at ' +
              pct(candidate.identity) +
              ' identity and ' +
              pct(candidate.coverage) +
              ' coverage.',
          ) +
          '</p>' +
          '<p>' +
          t(
            '一致性至少 50% 且覆盖至少 70% 时，可导出模板对应的 Cα 坐标。未对齐位置不填补，无侧链或结合能力预测。',
            'A template Cα table is available at ≥50% identity and ≥70% coverage. No coordinates are filled in gaps. No side-chain or binding claims.',
          ) +
          '</p>',
      ) +
      source(
        link('https://www.rcsb.org/structure/' + s.ref, 'RCSB PDB · ' + s.ref) +
          ' · ' +
          link('https://web.expasy.org/protparam/protparam-doc.html', 'ProtParam') +
          ' · ' +
          link('https://pubmed.ncbi.nlm.nih.gov/7108955/', 'Kyte & Doolittle'),
      ),
  );
  const curve = x.rolling.map((v, i) => [i + 1, v]);
  const focus = (i) => {
    $$('.seqwrap span.active').forEach((b) => b.classList.remove('active'));
    const b = $('#seq-track [data-pos="' + i + '"]');
    b?.classList.add('active');
    $('#focusAA').textContent = q.seq[i] + (i + 1) + ' · ' + fixed(x.rolling[i], 3);
  };
  const chartObj = plot('gravy', {
    series: [{ points: curve, name: 'KD', color: palette[0] }],
    xlabel: t('残基顺序', 'Residue index'),
    ylabel: 'Kyte–Doolittle',
    base: true,
    tip: (p, i) => q.seq[i] + p[0] + '  ·  ' + fixed(p[1], 3),
    hover: (_, i) => focus(i),
    pick: (_, i) => focus(i),
  });
  on('#seq-track', 'click', (e) => {
    if (e.target.dataset.pos) {
      const i = +e.target.dataset.pos;
      focus(i);
      chartObj.pin(i + 1);
    }
  });
  bind(s, [
    ['seqID', 'index', 'n'],
    ['ref', 'ref'],
    ['win', 'win', 'n'],
  ]);
  click('resetQ', () => setState(s, { custom: null, index: 0, hash: null }));
  click('inSeq', () =>
    importData({
      name: t('蛋白序列', 'Protein sequences'),
      desc: t(
        '支持单条纯序列或多条 FASTA。每条 3–5,000 个标准氨基酸，最多 64 条。',
        'A plain sequence or up to 64 FASTA records, 3–5,000 canonical residues each.',
      ),
      accept: '.txt,.fasta,.faa,.fa',
      keys: '>ID\\nACDE…'.replace('\\n', '\n'),
      parse: fasta,
      example: () => [fastaString(built)],
      after: (custom, hash) => setState(s, { custom, index: 0, hash }),
    }),
  );
  updateReport({
    id: 'sequence',
    title: q.id,
    files: ['vhh'],
    custom: s.hash,
    params: { window: s.win, ref: s.ref, index: s.index },
    columns: header,
    rows: rows.map((r, i) => r.map((v, j) => (j === 4 ? x.rolling[i] : v))),
    summary: {
      n: x.n,
      mass_Da: x.avgMass,
      gravy: x.gravy,
      epsilon: x.epsilon,
      identity: aln.identity,
      coverage: aln.coverage,
    },
    details: {
      sites: x.sites,
      alignment_indices_0: aln.columns,
      template: candidate.supported ? candidate.id : null,
    },
    artifacts: [
      ['selection.fasta', fastaString([q])],
      ...(cohort.length > 1 ? [['batch.fasta', fastaString(cohort)]] : []),
    ],
    inputs: [
      ['sequence', ['id', 'sequence'], [[q.id, q.seq]]],
      ...(candidate.supported
        ? [
            [
              'template-CA',
              ['query_pos', 'template_pos', 'template_pdb', 'x', 'y', 'z'],
              candidate.rows.map((r) => [
                r.i + 1,
                lib[candidate.id].ab.pos[r.j],
                candidate.id,
                ...r.xyz,
              ]),
            ],
          ]
        : []),
    ],
  });
}
export function airr(s) {
  const bundle = data('airr'),
    v = s.custom || bundle.airr,
    q = bundle.raw_qc,
    h = histogramSummary(v.heavy_junction_length_hist),
    d = Object.entries(v.heavy_junction_length_hist)
      .map(([x, y]) => [+x, y])
      .sort((a, b) => a[0] - b[0]);
  const pair = v.pairs.one_H_one_L,
    top = v.v_gene_top;
  const actions = row(
    s.custom ? btn('resetAirr', t('恢复示例', 'Reset'), 'reset') : '',
    btn('inAirr', t('导入 AIRR', 'Import AIRR'), 'upload'),
  );
  const summary = metrics([
    [
      t('注释记录', 'Annotations'),
      num(v.rows),
      null,
      t('有效 ', 'Usable ') + num(v.productive_with_junction),
    ],
    [
      t('一重一轻', '1 heavy + 1 light'),
      num(pair),
      null,
      pct(pair / v.productive_cell_groups) + ' ' + t('有效细胞组', 'of usable groups'),
    ],
    [
      t('重链精确分组', 'Exact IGH groups'),
      num(v.heavy_exact_vj_junction_groups),
      null,
      'V + J + junction AA',
    ],
    ['Shannon H', fixed(v.heavy_exact_group_shannon, 3), 'nat', t('按重链分组', 'IGH groups')],
  ]);
  const bars = top
    .map(
      ([k, v]) =>
        '<div class="barrow"><span>' +
        esc(k) +
        '</span><div class="track"><i style="width:' +
        (100 * v) / top[0][1] +
        '%"></i></div><b>' +
        num(v) +
        '</b></div>',
    )
    .join('');
  const pane = panel(
    title(t('重链接合区长度', 'IGH junction lengths'), badge('n = ' + num(h.n))) +
      chart('heavy', 263, t('接合区频数', 'Junction length counts')) +
      row(
        badge(t('中位 ', 'Median ') + h.median + ' aa'),
        small('P05 – P95  ·  ' + fixed(h.p05, 1) + ' – ' + fixed(h.p95, 1)),
      ) +
      '<div class="loci">' +
      ['IGH', 'IGK', 'IGL']
        .map(
          (k, i) =>
            '<div style="--c:' +
            palette[i] +
            '">' +
            dot(k, palette[i]) +
            '<b>' +
            num(v.locus[k]) +
            '</b></div>',
        )
        .join('') +
      '</div>',
  );
  $('#main').innerHTML =
    heading(
      t('免疫组库复核', 'Repertoire review'),
      s.custom
        ? t('从导入的 AIRR 表重新计算配对与分组。', 'Recomputed from your AIRR annotations.')
        : t(
            '公开配对数据的汇总复核，支持本地 AIRR 注释表重算。',
            'Inspect a public paired summary or recompute from local AIRR annotations.',
          ),
      actions,
    ) +
    summary +
    split(
      pane,
      panel(
        title(t('高频 V 基因', 'Top V genes'), badge(t('全链', 'All loci'), 'violet')) +
          '<div class="bars genes">' +
          bars +
          '</div>',
      ),
    ) +
    notice(
      t(
        '精确分组使用首个 V 与 J 基因名及接合区氨基酸序列。接合区长度不等于 CDR3 长度，分组不代表克隆谱系。',
        'Exact groups use the first V/J gene names and the junction amino acids. Junction and CDR3 lengths differ. These groups are not inferred lineages.',
      ),
    ) +
    (s.custom
      ? panel(
          title(t('未采用的行', 'Excluded rows'), badge(v.issues.length)) +
            '<div id="airrErrors"></div>',
        )
      : split(
          panel(
            title(t('同一批 500 对的注释比较', 'Same 500 pairs, two checks')) +
              table(
                [t('对照', 'Comparison'), t('计数', 'Count')],
                [
                  [
                    t('V 注释改变', 'V calls changed'),
                    bundle.reference_sensitivity.changed.v_call + ' / 1,000',
                  ],
                  [
                    t('首选 V 基因改变', 'Top V gene changed'),
                    bundle.reference_sensitivity.top_v_gene_changed + ' / 1,000',
                  ],
                  [
                    t('接合区 AA 改变', 'Junction AA changed'),
                    bundle.reference_sensitivity.changed.junction_aa + ' / 1,000',
                  ],
                  [t('ANARCII 已编号', 'ANARCII numbered'), bundle.anarcii.success + ' / 1,000'],
                  [
                    t('能编号者 CDR3 一致', 'CDR3 concordance'),
                    bundle.anarcii.cdr3_exact + ' / ' + bundle.anarcii.success,
                  ],
                ],
              ) +
              '<p>' +
              t(
                'OGRDB 2024-10 与 2026-05 的差异是参考敏感性。IgBLAST 与 ANARCII 的一致率不是真值准确率。',
                'OGRDB 2024-10 vs 2026-05 measures sensitivity. IgBLAST / ANARCII agreement is not ground truth.',
              ) +
              '</p>',
          ),
          panel(
            title(
              t('独立 10x 读段质控', 'Separate 10x read QC'),
              badge(t('独立数据', 'Separate source'), 'amber'),
            ) +
              chart('reads', 177, t('逐循环 Q30', 'Q30 per cycle')) +
              row(
                ...q.reads.map((x, i) =>
                  dot('R' + (i + 1) + ' · ' + fixed(x.q30_pct, 2) + '%', palette[i]),
                ),
              ) +
              '<p>' +
              num(q.paired_reads) +
              t(
                ' 对读段。这是独立质控汇总，与 OAS 注释不共享分母。',
                ' pairs in an independent QC run. Do not combine with the OAS denominator.',
              ) +
              '</p>',
          ),
          'even',
        )) +
    source(
      link('https://docs.airr-community.org/', 'AIRR') +
        ' · ' +
        link('https://ogrdb.airr-community.org/', 'OGRDB') +
        ' · ' +
        link('https://doi.org/10.1038/s41586-022-05371-z', 'OAS · Jaffe et al.') +
        ' · ' +
        link('https://doi.org/10.1038/s42003-026-10186-z', 'ANARCII') +
        '<p>' +
        t(
          '内置数据仅含已发布的汇总统计。本项目未下载供者原始读段，也没有重新运行注释模型。',
          'Built-in data are public summaries. No donor reads were retrieved here and annotation models were not rerun.',
        ) +
        '</p>',
    );
  plot('heavy', {
    series: [{ points: d, kind: 'bar', color: palette[0] }],
    xlim: [d[0][0] - 0.75, d.at(-1)[0] + 0.75],
    base: true,
    xlabel: t('接合区长度（aa）', 'Junction length (aa)'),
    ylabel: t('条数', 'Count'),
    tip: (p) => p[0] + ' aa   ·   n = ' + p[1],
  });
  if (!s.custom)
    plot('reads', {
      series: q.reads.map((r, i) => ({
        name: 'R' + (i + 1),
        color: palette[i],
        points: r.cycle_q30_pct.map((y, i) => [i + 1, y]),
      })),
      xlabel: t('循环', 'Cycle'),
      ylabel: 'Q30 (%)',
      tip: (p, i, ser, cands) => [
        t('循环 ', 'Cycle ') + p[0],
        ...cands.filter((o) => o.p[0] === p[0]).map((o) => o.s.name + '  ' + fixed(o.p[1], 2) + '%'),
      ],
    });
  else
    paged(
      'airrErrors',
      [t('行号', 'Line'), t('原因', 'Reason')],
      v.issues.map((r) => [r.row, r.reason.join(' · ')]),
    );
  click('resetAirr', () => setState(s, { custom: null, hash: null }));
  click('inAirr', () =>
    importData({
      name: t('导入配对注释表', 'Import paired annotations'),
      desc: t(
        'TSV 或 CSV，最多 50,000 行。以 cell_id 配对。sequence_id 必须唯一。保留有接合区与 V/J 的功能性 IGH、IGK、IGL。',
        'CSV/TSV, ≤50,000 rows. Pairs by cell_id. Unique sequence_id required. Keep productive IGH/IGK/IGL with a junction and V/J calls.',
      ),
      keys: airrKeys.join('\t'),
      parse: repertoire,
      after: (custom, hash) => setState(s, { custom, hash }),
    }),
  );
  updateReport({
    id: 'airr',
    title: t('重链接合区统计', 'IGH junction summary'),
    files: s.custom ? [] : ['airr'],
    custom: s.hash,
    params: { group: 'first V,J genes + junction AA' },
    summary: {
      rows: v.rows,
      pairs: pair,
      groups: v.heavy_exact_vj_junction_groups,
      shannon: v.heavy_exact_group_shannon,
      ...h,
    },
    columns: ['junction_length_aa', 'IGH_count'],
    rows: d,
    details: { annotations: v },
    inputs: [
      ['v_genes', ['V', 'n'], top],
      ['airr-header', airrKeys, []],
    ],
  });
}
