# ATLAS reference dossier workflow

This is a deterministic browser-side workflow across existing workstations. It executes real reads, byte fingerprint checks, source lineage validation, strict identity joins, and evidence reconciliation over the fixed 25 reference structures. It does not run model inference, create new compounds, infer new clinical indications, or call external agents.

## Task gate sequence
1. Read release-verification.json; use Web Crypto SHA-256 over the exact downloaded resource bytes of the nine listed files. A resource must have a published fingerprint and a matching hash, valid UTF-8 and parseable JSON. Failure gates dependent steps and disables workbook handoff.
2. Cross-check PDB, chemical component ID, canonical identity, recorded InChIKey and original PDB/SDF archive digests across the atlas, identity catalogue and provenance catalogue. Check the digest references in derived catalogues. Two archived structure-publication references originated with Windows CRLF bytes; the released Git bytes are verified first, and the historical CRLF representation is independently rehashed and shown explicitly. No source mismatch is silently accepted.
3. For every assay, require exact assay name, unit, observed value and archived prediction interval to match the identity evidence snapshot whenever an exact measured reference exists. Unmatched observations remain missing, never replaced by predictions. Calculate absolute error against each available measured reference only.
4. Verify the same source dataset hash and assay unit before associating independent model qualification cohort statistics. RDKit qualification head and archived Morgan ExtraTrees dossier are not conflated.
5. Join archived publication and human target records to compact graph by exact PDB/gene and compare all compact retained fields to standalone source records. Validate finite experimental atom coordinates. Human association evidence is reported separately from experimental organism and regulatory label.
6. Verify SPL set ID identity against independent DailyMed receipt; the two unmatched bounded queries remain missing. The workflow can still complete with evidence coverage gaps, but not with failed or blocked integrity gates.

All-reference sweep: 25 references x 9 dossier assays = 225 assay rows, 41 exact measurements, 184 unmatched measurements, 23 label matches, 2 unresolved bounded label queries. A full sweep tests actual joins; no ranking or potency recommendation is performed. The exported receipt carries all resource digests, lineage checks, stage states, sources, units and archived records.

## Evidence handoff
The reference-dossier-workflow item can be captured in the local research workbook. Existing AtlasWorkbookAudit.build and verify create and self-check an evidence package with ten required asset dependencies, including workflow-core.js. This detects consistency and supports handoff, rather than proving authorship. A modified source response is rejected by the upstream SHA gate, blocks dependent steps and prevents workbook capture.

## Reproduce
Serve the published docs/works/aidd directory over localhost or HTTPS so browser Web Crypto is available. With Playwright and Edge installed, set the optional PLAYWRIGHT_MODULE and ATLAS_BASE_URL, then execute node test-workflow.cjs. This checks all 25 references, all live resource joins, missing data behavior, export verifiability and deliberately modified source response handling, with bilingual/mobile regression. No terminal Python models or remote APIs are invoked by the workflow.
