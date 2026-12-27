import {
  $,
  t,
  esc,
  fixed,
  notice,
  heading,
  title,
  panel,
  table,
  source,
  link,
  badge,
  split,
  small,
  updateReport,
  data,
  paged,
} from './ui.mjs';
export function sources() {
  const manifest = data('manifest'),
    locked = data('sources'),
    n = Object.keys(locked).length,
    total = Object.entries(locked).filter(([k])=>!k.startsWith('lfq/')).reduce((a, [,b]) => a + b.bytes, 0);
  const commits =
    'https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/0c2c0fa64ba6d29c01beb7f17db88acca15a937a/';
  const records = [
    [
      'VHH · GFP / TGP',
      '3G9A · 3K1K · 7E53 · 9WPI',
      t('晶体 Cα、二级结构', 'Crystal Cα, secondary structure'),
      'wwPDB CC0',
      'https://www.wwpdb.org/about/usage-policies',
    ],
    [
      'IgFold · IMGT',
      'IgFold 1.0.1 · ANARCII 2.0.8',
      t('旧项目的坐标与编号', 'Archived positions & labels'),
      t('作者授权的既有公开证据', 'Author-authorized published evidence'),
      commits + 'research/antibody-computational',
    ],
    [
      'GFP · DsRed',
      '1GFL · 1W7S · 1ZGO · 1G7K',
      t('14 条公开晶体链', '14 crystal chains'),
      'wwPDB CC0',
      commits + 'research/protein-structure-audit/data_provenance.json',
    ],
    [
      'AlphaFold DB',
      'P42212 · Q9U6Y8 · v6',
      t('固定单体预测', 'Frozen monomer predictions'),
      'CC BY 4.0',
      'https://alphafold.ebi.ac.uk/download',
    ],
    [
      'OAS · 10x · OGRDB',
      'IgBLAST · ANARCII',
      t('两个独立来源，仅汇总', 'Two sources, summaries only'),
      t('作者授权的既有公开证据', 'Author-authorized published evidence'),
      commits + 'docs/works/antibody-computational/results.json',
    ],
    [
      'ProteinMPNN · AntiFold',
      'v_48_020 · 0.4.0',
      t('已公开的恢复率汇总', 'Archived recovery statistics'),
      t('作者授权的既有公开证据', 'Author-authorized published evidence'),
      commits + 'research/antibody-computational/report.py',
    ],
    [
      'LFQbench',
      'HYE124 · PeakView 64w',
      t('外部引用；测量及其图像未随本版分发', 'External reference only; measurements & derived graphics not redistributed'),
      'CC BY-NC-SA 4.0',
      'https://github.com/IFIproteomics/LFQbench/tree/64d41fffd9f8c60d1479a8c8d7c0cfbc444099cb',
    ],
    [
      'BioXTAS RAW',
      'BSA_001.hdf5',
      t('散射帧和软件 Rg', 'Scattering frames & Rg'),
      'GPL v3',
      'https://github.com/jbhopkins/bioxtasraw/tree/13b2d501854e9e37706b06ea63c0061a8f3e1876',
    ],
    [
      'UniDec',
      'GroEL · BSA',
      t('开源软件附带谱图', 'Bundled example spectra'),
      'UniDec License',
      './licenses/UniDec.txt',
    ],
    [
      'htrSPRanalysis',
      '0.1.3 · bulkshift_example',
      t('匿名曲线示例', 'Anonymous example traces'),
      'GPL ≥3',
      'https://cran.r-project.org/package=htrSPRanalysis',
    ],
    [
      'Walton et al.',
      'Antibodies 2025 · Table 1',
      t('批次读数汇总', 'Reported assay values'),
      'CC BY 4.0',
      'https://doi.org/10.3390/antib14020031',
    ],
  ];
  const methods = [
    [
      '2026-11-25',
      'AFsample3',
      t(
        '比较参考结构时固定预测与共同位点，分别保留全局和局部证据。',
        'Keep model and common support fixed while comparing global and local evidence.',
      ),
      '10.1038/s42003-026-11284-8',
    ],
    [
      '2026-11-12',
      'Beyond AlphaFold 3',
      t(
        '分开报告全局拟合、框架拟合后的 CDR3，以及独立结合证据。',
        'Separate global fit, framework-aligned CDR3 and experimental binding evidence.',
      ),
      '10.1080/19420862.2026.2760737',
    ],
    [
      '2026-11-06',
      'Rapid peptide mapping',
      t(
        '区分完整质量与肽图。定量结果能下钻至构成该组的肽前体。',
        'Keep intact mass separate from peptide evidence. Inspect precursors underlying a protein group.',
      ),
      '10.1038/s42004-026-02260-8',
    ],
    [
      '2026-11',
      'immunarch 0.11',
      t(
        '保留分组定义、分母与数据来源。只有汇总时避免谱系推断。',
        'Retain grouping definitions and denominators. Aggregates do not support lineage inference.',
      ),
      'https://immunarch.com/dev/NEWS.html',
    ],
    [
      '2026',
      'ANARCII',
      t(
        '标出编号来源和未编号位置，跨工具比较时不丢弃未成功计数。',
        'Expose numbering sources and no-calls in cross-tool comparisons.',
      ),
      '10.1038/s42003-026-10186-z',
    ],
  ];
  const head = [
    t('分析', 'Analysis'),
    t('标识', 'Identifier'),
    t('依据', 'Evidence'),
    t('许可或范围', 'License or scope'),
  ];
  $('#main').innerHTML =
    heading(
      t('证据与方法', 'Evidence & methods'),
      t(
        '从原始数据指纹到计算结果，逐项说明证据范围。',
        'Trace source fingerprints, computations and limits.',
      ),
    ) +
    panel(
      title(t('来源登记', 'Source register'), badge(n + t(' 项锁定来源', ' pinned sources'))) +
        '<div class="table-wrap"><table><thead><tr>' +
        head.map((v) => '<th>' + v + '</th>').join('') +
        '</tr></thead><tbody>' +
        records
          .map(
            ([a, b, c, d, url]) =>
              '<tr><td>' +
              link(url, a) +
              '</td><td>' +
              esc(b) +
              '</td><td>' +
              esc(c) +
              '</td><td>' +
              esc(d) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table></div>' +
        notice(
          t(
            '公开作品集仅展示作者授权的既有证据与可再发布数据。LFQbench 测量和衍生图像未分发。模型存档不是本次推理。',
            'Public portfolio: author-authorized published evidence and redistributable data only. LFQbench measurements and derivative graphics are excluded. Archived predictions were not rerun.',
          ),
          'warn',
        ),
    ) +
    split(
      panel(
        title(t('计算边界', 'Computational scope')) +
          '<p>' +
          t(
            '全部分析在当前浏览器执行，导入数据不发送到服务器。刷新会清空工作状态。导出前请检查是否包含自有数据。',
            'Analysis runs in this tab. Imported data are never uploaded. Reload clears the session. Review exports for local information.',
          ) +
          '</p>' +
          '<p>' +
          t(
            '晶体与预测仅作回顾性复核。结构相似性、天然残基恢复、序列模式和拟合参数不能代替功能实验。',
            'Retrospective structure review only. Similarity, recovery, sequence motifs and fitted parameters cannot substitute for functional experiments.',
          ) +
          '</p>' +
          '<p>' +
          t(
            '没有进行湿实验、生产或临床验证。阈值均为探索性设置。',
            'No wet lab work, production or clinical validation. Thresholds are exploratory.',
          ) +
          '</p>',
      ),
      panel(
        title(t('可复核性', 'Reproducibility')) +
          '<p>' +
          t(
            '启动时只读取本站的紧凑输入。支持 Web Crypto 时，按清单核验读取文件的 SHA-256。',
            'Only local extracts are loaded. When Web Crypto is available, SHA-256 is checked against the bundled manifest.',
          ) +
          '</p>' +
          '<p>' +
          t('可选重建流程读取约 ', 'Optional rebuild uses approximately ') +
          fixed(total / 1e6, 1) +
          ' MB ' +
          t(
            '的许可源文件（不含 LFQbench 外部数据）。公开复算脚本与数据校验文件随附。 ',
            'of authorized sources, excluding external LFQbench data. Public preparation and integrity-check scripts are included.',
          ) +
          '</p>' +
          '<p>' +
          link('./data/manifest.json', t('前端数据清单', 'Extract manifest')) +
          ' · ' +
          link('./data/sources.json', t('原始来源与哈希', 'Source hashes')) + ' · ' + link('./PUBLIC-NOTICE.md',t('公开数据许可','Public data licenses')) +
          '</p>',
      ),
      'even',
    ) +
    panel(
      title(t('近期方法与取舍', 'Method notes'), badge('2026', 'violet')) +
        '<div class="refs">' +
        methods
          .map(
            ([date, k, v, url]) =>
              '<div><small>' +
              date +
              '</small><b>' +
              link(url.startsWith('https') ? url : 'https://doi.org/' + url, k) +
              '</b><span>' +
              esc(v) +
              '</span></div>',
          )
          .join('') +
        '</div>' +
        '<p class="caption">' +
        t(
          '这些来源指导评估问题与展示方式。未植入其权重，也未宣称重新实现论文模型。',
          'These inform evaluation and presentation. No weights are bundled or model reproductions claimed.',
        ) +
        '</p>',
    ) +
    panel(title(t('原始输入指纹', 'Input fingerprints')) + '<div id="hash-table"></div>');
  const h = [t('源文件', 'Source file'), t('字节', 'Bytes'), 'SHA-256'];
  const rows = Object.entries(locked).map(([k, v]) => [k, v.bytes, v.sha256]);
  paged('hash-table', h, rows);
  updateReport({
    id: 'sources',
    title: 'Biologics Intelligence · ' + t('证据清单', 'Evidence'),
    files: ['sources'],
    params: {},
    summary: { source_files: n, bytes: total },
    columns: h,
    rows,
    details: { locked, manifest },
    inputs: [],
  });
}
