# AIDD Molecular Intelligence Workbench / 分子智能研发工作台

[Interactive workbench · 中文/English](../../docs/works/aidd/index.html) · [Machine-readable evidence](../../docs/works/aidd/provenance.json)

## Overview / 项目概述

A reproducible computational-drug-discovery engineering portfolio spanning chemical data governance, molecular foundation models, multicriteria evaluation, multi-task learning, molecular language generation, structural informatics, conformer sampling, known-drug docking, measurement-budget replay, and portable model deployment.

以真实公开分子测量与实验晶体结构为基础，构建涵盖化学信息学、分子语言模型、分子图 Transformer、参数高效微调、多任务门控专家集成、生成质量验证、构象采样与已知药物对接、跨来源验证、测量预算决策以及 ONNX/FastAPI 部署的研究工程平台。

## Computed evidence / 实际计算结果

- **9 datasets, 21,248 task-level canonical measurement records, 16,024 distinct molecules across all tasks.** ESOL (1,117), FreeSolv (642), Lipophilicity (4,200), Caco2 (906), AqSolDB (9,982), PPBR (1,614), microsomal clearance (1,102), hepatocyte clearance (1,020), half-life (665). Identical canonical isomeric SMILES aggregate median measurements; salts and stereochemistry are retained.
- **Molecular foundation models:** ChemFMv2-20M (2025 preview, pinned model weights); 640-dimensional frozen representations on all nine tasks. NVIDIA NV-KERMT-70M-v2 (released June 2026) graph Transformer: 48,388,830 encoder parameters, 104 weight entries loaded with no missing trainable weights, 800-dimensional four-view mean-pooling, ESOL/FreeSolv/Caco2 evaluated. Official code's RDKit branch used on CPU; only optional accelerator imports are adapted. Graph and language models are treated as separate encoders rather than silently replacing one with the other.
- **LoRA:** rank 8, alpha 16, q/v projections and regression head, 82,561 trainable parameters (20,363,521 total including adapters/head), 4 epochs; ESOL scaffold MAE 0.811 versus frozen 0.881; FreeSolv 1.683 versus frozen 1.935. Strong Morgan baselines are retained.
- **Multi-task MMoE:** three independent trained expert-gated networks, 24 epochs each. Globally separated scaffold groups, masked incomplete labels, 3 expert blocks and task-specific gates. Comparison to same-partition independent ridge, Morgan ExtraTrees, and fusion ExtraTrees.
- **Generation robustness:** 768 unconditional sampling attempts across three temperatures. Default checkpoint config used mismatched special-token IDs (BOS/EOS 1/2), actual tokenizer BOS/EOS 267/265. Corrected IDs and suppressed unused padded vocabulary indices: 753/768 valid RDKit molecules; valid fractions 99.22%, 99.61%, 95.31%. Uniqueness and reference-set coverage are aggregate measurements; reference-set absence is not pretraining or patent novelty.
- **Structural analysis:** 3HS4 human carbonic anhydrase II, 3 resolved acetazolamide sites. 96 independently embedded & MMFF94s-relaxed conformers compared to all 3 sites; closest symmetry-aware RMSD 0.578, 0.282, 0.456 Å.
- **Known-drug redocking:** 1IEP imatinib–ABL1, independent ETKDGv3 ligand geometry, Meeko 0.9.0, AutoDock Vina 1.2.7, fixed receptor, 3 random seeds, 14 returned docking poses. Top-ranked receptor-frame RMSDs 0.910, 0.872, 0.868 Å. Pose coordinates and scores are actual computation outputs.
- **External validation:** ESOL ↔ AqSolDB overlap of 1,099 exact structures. ESOL→AqSolDB contains 2,880 external compounds with unseen scaffolds after exclusion. Reverse-direction fully scaffold-disjoint subset contains only two records; presented descriptively.
- **Budgeted active learning:** 10 independent repeated initializations; fixed external scaffold-held-out test set; 40 initial labels, 20 labels per acquisition round × 8 rounds. Random, disagreement, disagreement+diversity; observation of similar performance is part of the engineering result.
- **Deployment:** 640-dimensional frozen-embedding ridge head exported to ONNX (opset 17); 103 held-out feature vectors, maximum absolute sklearn vs ONNX prediction difference 2.86e-6. Ten typed FastAPI evidence/ONNX endpoint checks passed.
- **Evidence integrity:** 41 per-task scaffold model metrics recomputed from test records; exact partition counts, conformer and docking records, generation and service checks are recorded in the SHA-256 provenance manifest.

## Modules / 技术模块

| Module | Source |
|---|---|
| Molecular data, representations, random/scaffold holdouts, split conformal | `benchmark.py` |
| Parameter-efficient fine-tuning | `lora.py` |
| 2026 KERMT graph encoder & strict weight validation | `kermt_eval.py` |
| Multi-task masked mixture of experts, three-seed ensemble | `multitask.py`, `multitask_baselines.py` |
| Unconditional generation quality & tokenizer audit | `generation.py` |
| Experimental structure parsing and conformer comparison | `structure.py`, `conformers.py` |
| Known co-crystal pose reproduction | `docking_eval.py` |
| Cross-source overlap exclusion and external evaluation | `external.py` |
| Retrospective measurement-budget experiment | `active_learning.py` |
| ONNX portable head, typed evidence service, tests | `deployment.py`, `service.py`, `test_service.py` |
| Evidence packaging and integrity gates | `assemble.py` |

## Evaluation design / 评估设计

Per-task random and Murcko scaffold splits are built separately (fixed seed 20261225). Scaffold grouping includes a shared acyclic class; train, calibration and test have no common group. Ridge regularization and ensemble settings are predeclared. Nominal 90% intervals use an independent residual calibration set, and measured test coverage is reported. The global multi-task partition is different: a deterministic assignment balances measured label availability across scaffold groups. The project distinguishes experimental measurements, predictions, and model benchmarking at their point of interpretation. Unseen downstream scaffolds do not guarantee absence from foundation-model pretraining corpora.

## Run / 复现

1. Install the pinned dependency versions in `requirements.txt` in an isolated Python environment (verified on Windows Python 3.13, CPU).
2. Run `python fetch_inputs.py` to retrieve fixed inputs and verify their SHA-256 values. Internet connection and Git required; large public checkpoint downloads are approximately 365 MB. Fetching is separated from executing.
3. From this directory, run:
   ```sh
   python benchmark.py
   python lora.py --epochs 4 --datasets ESOL FreeSolv
   python kermt_eval.py --datasets ESOL FreeSolv Caco2
   python multitask.py --epochs 24 --seeds 3
   python multitask_baselines.py
   python generation.py --n 256 --default-config
   python generation.py --n 256
   python structure.py
   python conformers.py
   python docking_eval.py
   python external.py
   python active_learning.py --repeats 10 --rounds 8
   python deployment.py
   python test_service.py
   python assemble.py
   ```
   The original default-config generation baseline is preserved in the public evidence file. For an exact audit of that failure run, set `--default-config` on generation before the corrected run.
4. Run the evidence API locally with `python -m uvicorn service:app --host 127.0.0.1 --port 8000`. The API serves registered held-out points and a verified ONNX property head, with a deterministic similarity/coverage review rule. The public static workbench displays corresponding saved results. The source project and UI are separate from original experimental data.

## Source attribution / 数据与模型来源

- [MoleculeNet / DeepChem](https://github.com/deepchem/deepchem), [TDC ADME](https://tdcommons.ai/single_pred_tasks/adme/): public curated measured chemical endpoints. The source snapshot for each table, mirror revision and checksum are in `provenance.json`.
- [ChemFM](https://github.com/TheLuoFengLab/ChemFM), [ChemFMv2-20M checkpoint](https://huggingface.co/ChemFM/ChemFMv2-20M), fixed revision c4010709f9626a823fca15820f6798e6ce8ad61d.
- [NVIDIA KERMT v2 model](https://huggingface.co/nvidia/NV-KERMT-70M-v2), [KERMT code](https://github.com/NVIDIA-BioNeMo/KERMT), tag v2.0.0, commit e402473376ace30fa0092dad0578a88bf7f67287. Source code Apache-2.0, model weights governed by their respective license.
- [RCSB PDB 3HS4](https://www.rcsb.org/structure/3HS4), [RCSB PDB 1IEP](https://www.rcsb.org/structure/1IEP), [RDKit](https://www.rdkit.org/), [Meeko](https://meeko.readthedocs.io/en/develop/tutorial1.html), [AutoDock Vina](https://github.com/ccsb-scripps/AutoDock-Vina).
- Public portfolio stores code, aggregate metrics, structure coordinates drawn from identified PDB references, and derived evidence. Input datasets, pretrained weights, generated sequences, local feature arrays and binary model artifacts are retrieved or regenerated, not bundled.

Controlled experimental measurements remain the validation reference. Dataset sources and their individual license terms apply.


Browser QA was performed with desktop (1440 px) and mobile (390 px) widths, Chinese/English language switching, the three structural sites, model/split switching, test-point review routing, fourteen docking poses, and homepage/catalog navigation. Install Playwright separately, start a local static server at the repository docs directory, and run node test_web.cjs and node test_navigation.cjs (set PORTFOLIO_BASE_URL and BROWSER_CHANNEL as needed).


## ATLAS 2.0: interactive research environment

The standalone bilingual command center organizes 10 workstations and 16 research directions. Six reference drug–target complexes use experimental RCSB PDB coordinates and CCD ligand graphs, with Open Targets human-target association records. The reference dossiers contain 108 model estimates and 19 exact canonical-SMILES observations across nine assays; reference scaffold groups are excluded from model fitting, calibration and testing. A separate short 2 ps OpenMM 8.6.1 trajectory of human ubiquitin (PDB 1UBQ) provides 41 C-alpha frames, RMSD, radius of gyration and energies. See target_atlas.py, target_evidence.py, reference_dossiers.py and md_trajectory.py and the published atlas-provenance.json.

Interface references: Mol* Viewer, Schrödinger Maestro, ADMET-AI and NVIDIA BioNeMo. The frontier map links computed modules, related portfolio work and primary technology references.


### ATLAS 2.1 · Expanded therapeutic reference library and data exchange

25 experimentally resolved drug-target complexes (21 distinct human target identifiers; representative nonhuman structures preserved with original species), six therapeutic categories, 450 model estimates and 41 exact observed property matches. All reference scaffold groups are excluded from training, calibration and testing. The data integration lab accepts RCSB identifiers/URLs, official PubChem CID and UniProt entry URLs, and local PDB/V2000 MOL/SDF/CSV/TSV/JSON. Local inputs remain client-side. Export the reference library, property dossiers, associations and provenance as CSV/JSON; the source PDB and CCD records are linked from each case.


### ATLAS 2.2 · Multi-case evidence review

Local persistent research queue, assay-level comparison of the 25 reference complexes across both models, paired observed-vs-estimated review, calibrated interval and held-out metrics, and CSV / JSON export. Each structure opens directly in the official Mol* Viewer via its documented PDB query parameter; up to four known reference structures can be opened together. See https://molstar.org/viewer-docs/query-parameters/.


### Structure publication provenance

25 archived PDB records were SHA256-verified against the exact coordinate records used for the ATLAS cases. Their EXPDTA and JRNL fields supplied experimental method, PDB title, citation, 25 PubMed identifiers and 24 DOI links. One cryo-EM complex is distinguished from X-ray structures. Data: structure-publications.json / CSV; parser: structure_publications.py.


### ATLAS 2.3 · Protein function–structure evidence lab

Seven reviewed proteins with six curated, benign reference functions: fluorescent reporters, bioluminescence, oxygen storage and transport, serum albumin molecular transport, and ferritin iron storage. Function matching retrieves curated UniProt annotations and existing AlphaFold DB models, not new sequence design. Experimental chains are confirmed by PDB DBREF primary/secondary UniProt accession. Global exact-residue sequence alignment and rigid C-alpha Kabsch superposition yield independently calculated matched-residue RMSD, pLDDT and fixed-alignment threshold review. AlphaFold DB model files are credited to EMBL-EBI and Google DeepMind (CC BY 4.0); RCSB PDB experimental structures and UniProt records are linked in the workspace. Sources: https://alphafold.ebi.ac.uk/ and https://www.uniprot.org/.


### ATLAS 2.4 · Live molecular property inference

RDKit.js 2026.9.3 WebAssembly (BSD-3-Clause; npm SHA512 receipt) computes 10 descriptors directly from browser SMILES input. The standardized ridge model uses public ESOL records: 622 train, 392 calibration, 103 scaffold-disjoint test, MAE 0.930 log mol/L, nominal 90% half-width 1.615, observed test coverage 88.35%. Browser validation reruns all test features against Python fit outputs. The separate 640-dimensional ChemFMv2 head reuses the exact fused coefficients from the existing ONNX implementation, with 103 independent examples and numerical parity within 1e-4. New input is evaluated client-side without upload; the embedding path requires compatible precomputed features. No biological activity or therapeutic efficacy claim.


### Nine live property heads

The exact same pinned RDKit.js runtime computes ten descriptors for 16,024 unique public molecules and 21,248 canonical measured records across nine tasks. Each ridge head is fitted separately on scaffold-disjoint training sets, calibrated with separate scaffold groups, and evaluated against held-out measurements. The live application computes all nine outputs from a new SMILES and displays source units, calibrated nominal intervals, held-out coverage, and flags predictions outside obvious valid ranges. No clipping hides weak extrapolation; no activity or efficacy predictions.


### Batch data workflow

Client-side CSV or JSON intake supports up to 50 submitted molecular records, canonicalizes with the pinned RDKit engine, identifies invalid inputs and duplicate structures, runs all nine property heads without upload, and exports every source row including exceptions, model estimates, calibrated bounds, units and flag counts.


### Reference-excluded live validation

A second live model cohort excludes every one of the 25 declared therapeutic-reference scaffold groups before allocating independent whole-scaffold training/calibration/test partitions. All 25 reference descriptor vectors were recomputed using the identical browser RDKit engine. Exact canonical-SMILES linkage recovered 41 measured reference-assay labels. The user can switch between original scaffold holdout and reference-excluded cohorts; matching known reference input displays exact observations distinctly from estimates.


## Full local ChemFM encoder

The public site runs RDKit property heads and the standalone ChemFM embedding head in-browser. To run a complete raw-SMILES ChemFMv2 encoder locally, install the listed requirements, run python fetch_chemfm_local.py to retrieve the exact pinned public model snapshot, then run python live_chemfm_service.py. Open http://127.0.0.1:18733 for a bilingual local console. The service binds only to loopback, returns actual 640-dimensional embeddings and predicts aqueous solubility with the same validated ONNX ridge head. The published live-chemfm-test.json records actual CPU inference on ethanol, aspirin and acetaminophen, plus invalid-input rejection. No cloud service or private file upload is required.


### Full nine ChemFM property heads

The nine frozen ChemFMv2 ridge heads were fit independently with every declared therapeutic reference scaffold excluded. Numeric fused-coefficient parity was checked on 3,739 full independent held-out rows, with 108 deterministic test feature vectors packaged for in-browser replay. The full local encoder console computes the 640-D vector once and applies all nine reference-excluded heads. The original ONNX ESOL head remains separate and explicitly labeled.


### Independent physical validity audit

PoseBusters 0.6.5 standard redock configuration was applied to all 14 previously computed imatinib docking poses and the experimental reference. All 14 passed the 27 designated non-RMSD checks; 5 passed every one of the 28 checks including the experimental RMSD criterion. The original experimental reference passed 28/28. Non-designated full-report diagnostic booleans are not counted as validity checks. CSV and JSON are available in the structure station.


### Evidence knowledge graph

The cross-source graph contains 25 experimental record nodes, 21 human target nodes, 78 unique disease entities and 105 Open Targets disease-association edges. The 25 experimental mappings preserve structure species separately from human annotation organism. Focus-driven multi-hop inspection, provider links, original DOI/PMID and local JSON subgraph export are implemented; the graph includes only the five recorded associations per target, not the complete Open Targets database nor proof of causality or indication.


### Paired independent model qualification

The RDKit and ChemFM reference-excluded heads were evaluated on identical 3,739 held-out rows across nine separate endpoints. The paired loss difference is ChemFM absolute error minus RDKit absolute error. A 2,000-replicate whole-scaffold cluster bootstrap estimates the interval for each endpoint, rather than treating correlated analogue measurements as independent. The results show lower ChemFM error for lipophilicity, lower RDKit error for PPBR and half-life, and unresolved direction for six tasks under these exploratory intervals. Coverage and interval widths are separately reported. Importantly, no post-hoc training, threshold tuning, or model selection was performed on the held-out results.


### Research evidence workbook

Live predictions, batches, experimental structure audits, curated protein structure comparisons, target evidence graphs and model qualification results can be captured as structured evidence records in a named browser-local project. The workbook supports private notes, import, JSON and Markdown export, and explicit local-only storage. No evidence is transmitted or uploaded when saving.
