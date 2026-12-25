# ATLAS fixed-reference numerical evidence reasoning

Inspired by OpenAI's [MedChemBench](https://openai.com/index/introducing-medchembench/) distinction between evidence and reasoning. **Not an official benchmark reproduction**. This module extends molecular identity checks with independently recomputed source evidence, not candidate creation.

## Reproduce
From the independent workspace run:
```
node build-evidence.cjs <repo/docs/works/aidd> <aidd-data-directory> <output-directory>
node test-medchem-reason.cjs --browser
```
The builder enforces the previously recorded provenance SHA256 for all nine local raw CSV files; it reads actual RDKit WASM from the existing Atlas repository and asserts exactly the same 41 measured cells as the identity dossiers. Row labels are physical, one-based CSV line numbers (the first line is the header; for hepatocyte the CSV is the existing task-filtered parquet extraction). The source SHA256 pertains to the CSV, not the upstream parquet; provenance.json supplies upstream archive provenance. The output contains only reference-matched rows, not full source datasets. 21,458 raw rows read and validated; 43 matched rows; 41 cells with exact source measurements, 184 cells without exact source rows; two cells have multiple matched records. All 225 cells checked.

## Endpoint metadata and conversion policy
- ESOL: [DeepChem source documentation](https://deepchem.readthedocs.io/en/latest/api_reference/moleculenet.html), [Delaney original](https://pubmed.ncbi.nlm.nih.gov/15154768/); measured log molar solubility column. Decimal-log convention; 10^x mol/L or 1000·10^x mmol/L.
- AqSolDB: [original paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC6687799/), [authors' preprocessing](https://github.com/mcsorkun/AqSolDB/blob/master/preprocess.py). Decimal-log molar solubility. Potential shared upstream source with ESOL; don't combine.
- FreeSolv: [DeepChem dataset](https://deepchem.readthedocs.io/en/latest/api_reference/moleculenet.html), experimental hydration free energy kcal/mol (column expt, not calc), factor 4.184 kJ/kcal. Zero exact fixed-reference observations in this snapshot.
- Lipophilicity: [DeepChem dataset docs](https://deepchem.readthedocs.io/en/latest/api_reference/moleculenet.html), experimental logD at pH 7.4; no transformation.
- PPBR: [TDC ADME](https://tdcommons.ai/single_pred_tasks/adme/), percentage bound; division by 100 gives bound fraction, not unbound fraction.
- Caco2 Wang: [TDC ADME](https://tdcommons.ai/single_pred_tasks/adme/), ATLAS source convention log10(cm/s); the mirrored Y field itself does not establish unit metadata for individual source records. Native scale only.
- Half-life Obach: [TDC ADME](https://tdcommons.ai/single_pred_tasks/adme/), [original human IV PK compilation](https://pubmed.ncbi.nlm.nih.gov/18426954/). ATLAS source convention hours; retain native scale, no alternate conversion.
- Both AZ clearance endpoints: [TDC dataset documentation](https://pytdc.arcell.ai/datasets/adme/Clearance_Hepatocyte_AZ). ATLAS source conventions µL/min/mg and µL/min/10^6 cells; the snapshot Y field lacks raw protein/cell/assay conditions. Never interconvert or pool. TDC page reports differing dataset counts from archived local extraction; this module reports the verified local snapshot rather than claiming a current TDC download count.

The median is a deterministic source-local aggregation of canonical identity rows, not proof of repeated experiments. The two multi-row cases are Erlotinib (7.41, 9.77, median 8.59) and Sildenafil (150, 16.6, median 83.3; ordering irrelevant). No source row has an asserted experimental replicate linkage. Stored model estimates and intervals remain separate from source measurement; intervals are not clipped or validated by this audit. Relative numerical tolerance 0.1% with absolute floor 1e-10, for rounded numerical answers, not biological agreement. Errors explicitly distinguish contradictory numbers from unsupported evidence.

## Verified
23 hand-authored predetermined cases, including wrong source, wrong value, unit mismatch, model substitution, missing evidence and interval inclusion. Real local Windows Edge end-to-end runner: all cases, export JSON, English/Chinese switching, 390px mobile overflow check. No source-level condition inference or official benchmark score.
