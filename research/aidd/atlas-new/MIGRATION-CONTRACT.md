
# ATLAS new exploration and research architecture — prototype / migration contract

Approved design direction: combine object-first navigation inspired by NASA Eyes with the concise scientific work interface of Chemistry42; own ATLAS identity and scientific terminology. No official brand/logo reuse. No old UI/iframe/DOM relocation. Old public release `d7c2090a3fd81e6019dc0018bcb4b9d9d0bceb3f` remains an immutable archive, not modified by this prototype.

## Implemented prototype

- `atlas-new.html` is a separate new entry (not a publicly deployed page yet).
- `atlas-new-core.js`: centralized research state, selected experimental reference, language, task/pose/visual configuration, lazy source data loader, local project evidence adapter. Actual 25 entries from atlas.json. Existing workspace data schema/bridge preserved. No old command/UI rendering import.
- `atlas-new-viewer.js`: same pinned official 3Dmol.js 2.5.5 local engine; deposited PDB SHA256 and Cα verification; observed ligand and recorded pose atom coordinates verified to 0.0002 Å rendering precision. Research protein pocket residue selection uses atom distances to recorded ligand, no inferred binding. VDW surface is computed from real selected residues. 2D diagram uses supplied RDKit graph, not a synthetic molecule. Source coordinate materials and calculations preserved.
- `atlas-new-ui.js` + CSS: custom scene navigation, featured references, actual category & same-gene schematic, selected object Related/Info/Toolbox/View, animated GO TO + real WebGL, explicit transition to white task-specific research workbench. 14 recorded 1IEP poses, real metrics/configuration/physical audit, results selection, actual toggles/2D, project save/export, selected state on return.
- Current prototype intentionally completes one task, known-reference 1IEP docking review. Other references' actual structures are explorable; their full scientific tasks are not falsely claimed as migrated.

## Migration adapter contract

All subsequent task views must be implemented as fresh semantic workspace layouts with actual task-specific visual content, no source DOM copying. Scientific workflow functions may be extracted from existing JS business logic (e.g. ingestion core, workflow-core, workbook-audit-core, medchem-reason-core, workspace-bridge). Each adapter exposes `load({pdb, task, parameters})`, `getEvidence()`, `getCapabilities()`, `export()`, and explicit local project capture, if supported. A shared route state contains selected PDB, locale, work task, current result model/assay/config and source receipt. Browser-only/local computations receive local data without uploading; external source calls remain explicit. Scene-only navigation is not computational evidence. Unsupported capabilities labeled; no virtual live status, no invented protein fold/measurements.

## Coverage map for later approved migration

| Existing behavior / entry | Existing source & actual execution | New task visualization & required actions |
| --- | --- | --- |
| Command / targets | atlas.json, target_evidence.json, structure-publications.json, deposited PDB | object-first reference overview, human target associations and source record, metadata/contacts, explicit GO TO, reference project capture |
| Library / compare | atlas.json, compare-data.json, target/library CSV, reference_dossiers.json | searchable selections, chemical diagram and actual ECFP similarities, measured/predicted assay plot, multi-reference queue, export and workspace evidence |
| Models / profile | results.json, multitask.json, kermt.json, lora.json, reference_dossiers.json | selected assay/split/model, actual measured-predicted plot and error/coverage metrics, model quality gate, uncertainty interval, exact source values, no simulated inference |
| Generate | generation.json + generation-default-config.json | recorded token audit, before/after validity, recorded configuration and output evidence; no claim of newly generated structures |
| Structure (docking/conf/MD) | docking.json, conformers.json, scene.json, posebusters-audit.json, md_trajectory.json | currently 1IEP complete task prototype; migrate conformer modes and actual MD Cα trajectory controls, record distinction and source hashes |
| Learn | active_learning.json, external.json | measured fixed-budget replay/strategy curve, source transfer results, actual budget selection; source evidence not fake active experiments |
| Frontier / deploy / evidence | release-verification.json, deployment.json, service-tests.json, all original scientific result/source data | linked implemented versus reference directions, task audit/actual verified deployment, technical evidence explorer, machine-readable downloads |
| Ingest / ingest audit | ingest.js, ingest-audit-core.js and real supplied files; official PDB/UniProt/PubChem links | explicit public-data or local file import, true structure/record view, field mapping, duplicates/defects, source SHA and original bytes; preserve current limits and no upload |
| Function-structures | function-structures.json, PAE data, AlphaFold/public reference, pae-explorer.js | structure/family search, true confidence/PAE map, pair query and export; distinguish predicted structures from observed |
| Live inference | existing browser RDKit WASM and actual stored models, live-inference.js, source model JSONs | actual SMILES parsing, local property prediction, batch duplicate/error checks, JSON/CSV and project output; no unverified model substitution |
| Knowledge | graph-data.json, real graph associations | actual connected entities/edges, entity dossier, evidence link, search, project capture |
| Model qualification / cofold / CYP / TDI | paired-model-qualification.json, cofold-replay.json, cyp-blind-evaluation.json, tdi-audit.json | actual evidence forest/replay, selected fixture/assay/group, correlation/uncertainty checks, result diagnostics, exports; no new biochemical efficacy claim |
| Identity / medchem reasoning | identity-evidence.json and core, medchem-reason-core/data/fixtures | exact molecular identity gate, real measured value source/units and distinctions, controlled reasoning/evidence export |
| Mechanism / modality | mechanism-labels.json, modality-data.json, graph evidence | actual evidence chain and modality-specific verified evidence, boundary and source; no invented action mechanisms |
| Virtual cell | virtual-cell.json, virtual-cell-transfer.json, observed/holdout CSV and MD5 provenance | true pseudobulk trajectory and matrix, actual measured holdout / transfer evidence, selected lineage/assay, export |
| Workflow / workspace / workbook audit | workflow-core.js, workspace-bridge.js, workbook-audit-core.js, release verification | new task queue and deterministic strict identity/source/hash checks, real local project selection/export, capture, audit package verification, import and review; retain exact schema and source integrity |

Integration gate: every adapter must test actual controls/export and source data on desktop/mobile in both languages, preserve legacy deep linking during migration, distinguish completed/recorded vs linked reference, and maintain exact manifest fingerprint. No publication or homepage switching until owner verifies prototype direction and later full migration.
`nFinal preference: default light-grey research controls and normal plot backgrounds with neutral-black real molecular scenes, black explorer, optional research-only theme. Final acceptance: 28 actual registered tasks and dedicated docking, 1440/390 navigation, 25 exact PDB/CA/ligand structure checks, true saved-workbook path and explicit coordinate fallback. Previous official root and independent Eyes preview remain unchanged.
