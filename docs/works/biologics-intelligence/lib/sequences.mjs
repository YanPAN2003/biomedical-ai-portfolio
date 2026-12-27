import { mean, quant, freq, range, expected, number, csvTable } from './math.mjs';
const alphabet = 'ACDEFGHIKLMNPQRSTVWY';
// Average free amino-acid molar masses (IUPAC values as tabulated in
// Biopython 1.86 Bio.Data.IUPACData). Remove H2O for each peptide bond.
const water = 18.0153;
const mass = [
  89.0932, 121.1582, 133.1027, 147.1293, 165.1891, 75.0666, 155.1546, 131.1729, 146.1876, 131.1729,
  149.2113, 132.1179, 115.1305, 146.1445, 174.201, 105.0926, 119.1192, 117.1463, 204.2252, 181.1885,
].map((m) => m - water);
const hydro = [
  1.8, 2.5, -3.5, -3.5, 2.8, -0.4, -3.2, 4.5, -3.9, 3.8, 1.9, -3.5, -1.6, -3.5, -4.5, -0.8, -0.7, 4.2,
  -0.9, -1.3,
];
const aa3 = 'ALA CYS ASP GLU PHE GLY HIS ILE LYS LEU MET ASN PRO GLN ARG SER THR VAL TRP TYR'.split(
  ' ',
);
export function fasta(text) {
  let results = [],
    entry;
  for (const [i, row] of text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .entries()) {
    const s = row.trim();
    if (!s) continue;
    if (s.startsWith('>')) {
      const id = s.slice(1).trim();
      expected(id.length && id.length <= 180 && !results.some((x) => x.id === id), 'id', i + 1);
      entry = { id, seq: '' };
      results.push(entry);
    } else {
      if (!entry) {
        entry = { id: 'Query', seq: '' };
        results.push(entry);
      }
      const a = s.toUpperCase().replace(/\s/g, '');
      expected(/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(a), 'aa', i + 1);
      entry.seq += a;
    }
    expected(results.length <= 64 && entry.seq.length <= 5000, 'size', i + 1);
  }
  expected(results.length && results.every((x) => x.seq.length >= 3), 'short');
  return results;
}
export function describe(seq, win = 9) {
  const counts = freq([...seq]),
    profile = [...seq].map((aa) => hydro[alphabet.indexOf(aa)]);
  const rolling = profile.map((_, i) =>
    mean(profile.slice(Math.max(i - (win >> 1), 0), i + 1 + (win >> 1))),
  );
  const composition = [...alphabet].map((aa, i) => ({
    aa,
    count: counts.get(aa) || 0,
    hydro: hydro[i],
  }));
  const sites = [...seq.matchAll(/(?=(N[^P][ST]))/g)].map((m) => [m.index + 1, m[1]]);
  return {
    n: seq.length,
    avgMass: composition.reduce((m, r, i) => m + r.count * mass[i], water),
    gravy: mean(profile),
    sites,
    composition,
    rolling,
    epsilon: (counts.get('W') || 0) * 5500 + (counts.get('Y') || 0) * 1490,
  };
}
// Needleman–Wunsch with a linear gap score. Deterministic tie policy for UI mapping.
// No inference of IMGT labels for previously unseen sequences.
export function align(a, b) {
  expected(a.length > 0 && b.length > 0 && a.length * b.length <= 6000000, 'size');
  const w = b.length + 1,
    dir = new Uint8Array((a.length + 1) * w);
  let old = Int32Array.from(range(w), (i) => -3 * i),
    cur = new Int32Array(w);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = -3 * i;
    for (let j = 1; j < w; j++) {
      const diag = old[j - 1] + (a[i - 1] === b[j - 1] ? 2 : -1),
        up = old[j] - 3,
        left = cur[j - 1] - 3;
      const val = Math.max(diag, up, left);
      cur[j] = val;
      dir[i * w + j] = val === diag ? 0 : val === up ? 1 : 2;
    }
    [old, cur] = [cur, old];
  }
  const columns = [];
  let i = a.length,
    j = b.length;
  while (i || j) {
    let d = !j ? 1 : !i ? 2 : dir[i * w + j];
    columns.push([d === 2 ? null : --i, d === 1 ? null : --j]);
  }
  columns.reverse();
  const paired = columns.filter(([x, y]) => x !== null && y !== null);
  const same = paired.filter(([x, y]) => a[x] === b[y]);
  return {
    columns,
    paired,
    same,
    identity: same.length / columns.length,
    coverage: paired.length / a.length,
  };
}
export function readPDB(text) {
  const table = new Map();
  for (const [i, line] of text.replace(/\r\n?/g, '\n').split('\n').entries()) {
    if (line.startsWith('ENDMDL')) break;
    if (!line.startsWith('ATOM  ') || line.slice(12, 16).trim() !== 'CA') continue;
    const key = line[21]?.trim() || '_',
      pos = line.slice(22, 27).trim();
    const aa = alphabet[aa3.indexOf(line.slice(17, 20))];
    expected(aa && /^-?\d+[A-Z]?$/.test(pos), 'pdb', i + 1);
    const xyz = [30, 38, 46].map((k) => number(line.slice(k, k + 8), i + 1));
    expected(
      xyz.every((n) => Math.abs(n) < 1e5),
      'number',
      i + 1,
    );
    if (!table.has(key)) table.set(key, new Map());
    const group = table.get(key),
      alt = line[16];
    const occ = line.slice(54, 60).trim() ? number(line.slice(54, 60), i + 1) : 1;
    expected(occ >= 0 && occ <= 1, 'range', i + 1);
    const prev = group.get(pos);
    const variants = prev?.variants || new Set();
    expected(!variants.has(alt) && (!prev || prev.aa === aa), 'duplicate', i + 1);
    variants.add(alt);
    if (!prev || occ > prev.occ) group.set(pos, { xyz, aa, pos, occ, variants });
    expected(group.size <= 5000 && table.size <= 100, 'size', i + 1);
  }
  const chains = [...table]
    .map(([chain, items]) => {
      const r = [...items.values()];
      return {
        chain,
        seq: r.map((k) => k.aa).join(''),
        xyz: r.map((k) => k.xyz),
        pos: r.map((k) => k.pos),
      };
    })
    .filter((x) => x.xyz.length >= 8);
  expected(chains.length, 'pdb');
  return chains;
}
// PDB-format interchange for the published exact-match Cα atoms only.
// Do not infer the identity of flanking or otherwise unmapped residues.
export function caPDB(reference, model = false) {
  const { ab, pairs, pdb } = reference;
  const atoms = model ? pairs.map(([i, j]) => [j, reference.model[i]]) : ab.xyz.map((p, j) => [j, p]);
  const label = model ? 'ARCHIVED IGFOLD, MATCHED POSITIONS ONLY' : 'CRYSTAL REFERENCE';
  const lines = [
    'REMARK   1 ' + pdb + ' ' + label,
    'REMARK   2 CA ONLY. REFERENCE CHAIN AND AUTHOR NUMBERS. NO OTHER ATOMS.',
  ];
  for (const [k, [j, p]] of atoms.entries()) {
    const [, num, ins] = ab.pos[j].match(/^(-?\d+)([A-Z]?)$/);
    const code = aa3[alphabet.indexOf(ab.seq[j])];
    expected(code && num.length <= 4 && p.every((x) => x.toFixed(3).length <= 8), 'pdb');
    lines.push(
      'ATOM  ' +
        String(k + 1).padStart(5) +
        '  CA  ' +
        code +
        ' ' +
        ab.chain +
        num.padStart(4) +
        ins.padEnd(1) +
        '   ' +
        p.map((x) => x.toFixed(3).padStart(8)).join('') +
        '  1.00  0.00           C  ',
    );
  }
  return lines.join('\n') + '\nTER\nEND\n';
}
export function fastaString(records) {
  return records.map((r) => '>' + r.id + '\n' + r.seq.match(/.{1,70}/g).join('\n') + '\n').join('');
}
export function comparePDB(reference, chain) {
  const m = align(reference.ab.seq, chain.seq);
  expected(m.same.length >= reference.ab.seq.length * 0.75, 'coverage');
  return {
    ...reference,
    model: chain.xyz,
    pairs: m.same.map(([a, b]) => [b, a]),
    external: chain.chain,
    modelPos: chain.pos,
    modelSeq: chain.seq,
  };
}
// A deliberately sparse template-only control. No invented loop coordinates,
// no side-chain generation, no use of the query crystal's geometry for selection.
export function templateQuery(query, library, exclude) {
  const ranking = Object.entries(library)
    .map(([id, v]) => ({ id, v, m: align(query, v.ab.seq) }))
    .filter((x) => x.id !== exclude && x.v.ab.seq !== query)
    .sort((a, b) => b.m.identity - a.m.identity || a.id.localeCompare(b.id));
  expected(ranking.length, 'coverage');
  const { id, v, m } = ranking[0];
  const rows = m.paired.map(([i, j]) => ({
    i,
    j,
    aa: query[i],
    templateAA: v.ab.seq[j],
    xyz: v.ab.xyz[j],
  }));
  return {
    id,
    rows,
    coverage: m.coverage,
    identity: m.identity,
    supported: m.identity >= 0.5 && m.coverage >= 0.7,
  };
}
export function templateCase(id, library) {
  const src = library[id],
    estimate = templateQuery(src.ab.seq, library, id);
  expected(estimate.supported, 'coverage');
  return {
    ...src,
    model: library[estimate.id].ab.xyz,
    pairs: estimate.rows.map((r) => [r.j, r.i]),
    estimate,
  };
}
// Restrict a comparison to the exact same reference indices for each method.
export function compareMasks(lib, id) {
  const a = lib[id],
    b = templateCase(id, lib),
    valid = new Set(b.pairs.map((r) => r[1]));
  const common = new Set(a.pairs.map((r) => r[1]).filter((i) => valid.has(i)));
  return {
    template: b.estimate.id,
    n: common.size,
    coverage: b.estimate.coverage,
    identity: b.estimate.identity,
    inputs: [a, b].map((item) => ({ ...item, pairs: item.pairs.filter((r) => common.has(r[1])) })),
  };
}
export function templateTrace(input, aligned) {
  const keep = new Set(input.pairs.map(([i]) => i)),
    boundaries = new Set();
  for (let k = 1; k < input.pairs.length; k++) {
    const [i, j] = input.pairs[k],
      prior = input.pairs[k - 1];
    if (j - prior[1] !== 1 || i - prior[0] !== 1) boundaries.add(i);
  }
  return { xyz: aligned.map((p, i) => (keep.has(i) ? p : null)), breaks: boundaries };
}
export const airrKeys = [
  'sequence_id',
  'cell_id',
  'locus',
  'productive',
  'v_call',
  'j_call',
  'junction_aa',
];
export function repertoire(text) {
  const records = csvTable(text, airrKeys, 50000),
    seen = new Set(),
    cells = new Map(),
    usable = [],
    issues = [];
  for (const [i, r] of records.entries()) {
    const reason = [];
    if (!r.sequence_id || !r.cell_id || seen.has(r.sequence_id)) reason.push('key');
    if (!['IGH', 'IGL', 'IGK'].includes(r.locus)) reason.push('locus');
    if (!/^(T|true|1)$/i.test(r.productive)) reason.push('productive');
    if (
      !r.v_call.split(',')[0].split('*')[0].trim() ||
      !r.j_call.split(',')[0].split('*')[0].trim() ||
      !/^[ACDEFGHIKLMNPQRSTVWY]+$/i.test(r.junction_aa)
    )
      reason.push('annotation');
    seen.add(r.sequence_id);
    if (reason.length) {
      issues.push({ row: i + 2, reason });
      continue;
    }
    if (!cells.has(r.cell_id)) cells.set(r.cell_id, []);
    cells.get(r.cell_id).push(r.locus);
    usable.push(r);
  }
  // Duplicate identifiers invalidate the file, including the earlier occurrence.
  expected(
    !issues.some((x) => x.reason.includes('key')),
    'duplicate',
    issues.find((x) => x.reason.includes('key'))?.row,
  );
  const heavy = usable.filter((x) => x.locus === 'IGH');
  expected(heavy.length, 'heavy');
  const top = (x) => x.split(',')[0].split('*')[0].trim();
  const groups = freq(
    heavy.map((x) => JSON.stringify([top(x.v_call), top(x.j_call), x.junction_aa.toUpperCase()])),
  );
  const locus = freq(usable.map((x) => x.locus)),
    pairs = [...cells.values()].filter(
      (a) => a.length === 2 && a.filter((v) => v === 'IGH').length === 1,
    ).length;
  return {
    rows: records.length,
    productive_with_junction: usable.length,
    issues,
    locus: Object.fromEntries(['IGH', 'IGK', 'IGL'].map((k) => [k, locus.get(k) || 0])),
    pairs: { one_H_one_L: pairs },
    productive_cell_groups: cells.size,
    heavy_exact_vj_junction_groups: groups.size,
    heavy_exact_group_shannon: [...groups.values()].reduce(
      (s, n) => s - (n / heavy.length) * Math.log(n / heavy.length),
      0,
    ),
    heavy_junction_length_hist: Object.fromEntries(freq(heavy.map((x) => x.junction_aa.length))),
    v_gene_top: [...freq(usable.map((x) => top(x.v_call)))].sort((a, b) => b[1] - a[1]).slice(0, 12),
  };
}
export function histogramSummary(hist) {
  const values = Object.entries(hist).flatMap(([x, n]) => Array(n).fill(+x));
  return {
    n: values.length,
    avg: mean(values),
    median: quant(values),
    p05: quant(values, 0.05),
    p95: quant(values, 0.95),
  };
}
export function recoveries(all) {
  const keys = [...new Set(all.proteinmpnn.map((r) => r.pdb))],
    temps = [...new Set(all.proteinmpnn.map((r) => r.temp))];
  return keys.flatMap((pdb) =>
    temps.map((temp) => {
      const rows = all.proteinmpnn.filter((r) => r.pdb === pdb && r.temp === temp);
      const anti = all.antifold.find((r) => r.pdb === pdb);
      return {
        pdb,
        temp,
        n: rows.length,
        mean: mean(rows.map((r) => r.recovery)),
        loop: mean(rows.map((r) => r.cdr3_recovery)),
        baseline: rows[0].shuffle_expected,
        min: Math.min(...rows.map((r) => r.recovery)),
        max: Math.max(...rows.map((r) => r.recovery)),
        top: anti.native_argmax_recovery,
        topLoop: anti.cdr3_argmax_recovery,
      };
    }),
  );
}
