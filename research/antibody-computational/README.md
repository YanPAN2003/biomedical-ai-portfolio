# Antibody computational workbench | 抗体计算研发工作台

[Interactive portfolio](https://yanpan2003.github.io/biomedical-ai-portfolio/works/antibody-computational/) · [Aggregate results](../../docs/works/antibody-computational/results.json)

## Computational methodology / 计算方法与基准

| Layer | Quantitative benchmarks |
|---|---|
| Raw NGS QC | Full paired lane subset, 2,176,721 pairs, zero ID mismatches; Q30 R1 90.9384%, R2 87.7576%. Barcode/UMI character-syntax validation. |
| Repertoire annotation | Independent OAS processed healthy paired source; NCBI IgBLAST 1.22.0 + OGRDB May 2026; 16,874 records, 8,437 exact one-heavy/one-light source groups. |
| Reference sensitivity | Same 500 source pairs, seed 42, October 2024 vs May 2026 reference; 13/1,000 V-call changes, zero junction AA changes. |
| Antibody language model | ANARCII 2.0.8 (2026), 999/1,000 numbered; 999/999 chain and CDR3 AA agreement with IgBLAST, one unassigned sequence; cross-tool concordance benchmark. |
| Structure prediction | IgFold 1.0.1, four-model CPU inference, unrefined, sequence-only GFP-binding VHH. Four public crystal references: 3K1K, 3G9A, 7E53, 9WPI. On 2026 reference 9WPI, 115 shared Cα, 0.7925 Å full-fit RMSD; 1.3886 Å CDR3 RMSD after framework fit. |
| Inverse folding | ProteinMPNN weights v_48_020, isolated crystallographic GFP VHH backbones; 64 samples, two temperatures. Recomputed native-residue recovery, composition-preserving expectation and CDR3 recovery. |
| Specialized inverse folding | AntiFold 0.4.0 per-site inference on the same four isolated backbones; native top-residue recovery 62.7–75.9%, CDR3 28.6–52.0%. Metrics: per-position argmax recovery (AntiFold) and temperature-conditioned sample recovery (ProteinMPNN). |

The evaluation framework integrates two independent public healthy-donor repertoire cohorts and four crystallographic GFP–VHH complexes. For each structural reference, sequence-driven conformations are aligned to experimental coordinates and assessed at both framework and CDR3 scales. Repertoire annotation concordance and native-residue recovery complement the structural metrics. The 2026 9WPI structure provides a temporal benchmark; training-set overlap is a separate evaluation dimension.

## Sources and provenance

- [10x healthy donor B cells](https://www.10xgenomics.com/datasets/human-b-cells-from-a-healthy-donor-1-k-cells-2-standard-6-0-0), lane 1 test subset archived in [crocketa](https://github.com/OncologyHNJ/crocketa/tree/4b92706b835e41190ecbb9f96cdcce7b4e492829). Raw SHA256 checked in prepare_inputs.py.
- OAS paired healthy donor processed sequence example from [igblastr](https://github.com/HyrienLab/igblastr/tree/38138f521cf125c93bb8a8ebfaf446577f4aac81), BCR/1279067_1_Paired_sequences.fasta.gz; source study [Jaffe et al.](https://doi.org/10.1038/s41586-022-05371-z). OGRDB reference files from the same pinned repository. Public deliverables use aggregate repertoire statistics.
- [NCBI IgBLAST](https://www.ncbi.nlm.nih.gov/igblast/), [AIRR](https://docs.airr-community.org/), [OGRDB](https://ogrdb.airr-community.org/).
- [ANARCII 2026](https://www.nature.com/articles/s42003-026-10186-z), [source](https://github.com/oxpig/ANARCII), CPU package version 2.0.8.
- [RCSB PDB 3K1K](https://www.rcsb.org/structure/3K1K), [3G9A](https://www.rcsb.org/structure/3G9A), [7E53](https://www.rcsb.org/structure/7E53), [9WPI](https://www.rcsb.org/structure/9WPI). PDB coordinates only; reference GFP chains selected by nearest interchain Cα distance.
- [IgFold](https://github.com/Graylab/IgFold) 1.0.1; AntiBERTy official weight revision d582006e0c7dc6917d26fa60740a357e8df7b466. Academic noncommercial model license; Weights are obtained from the original model repositories.
- [ProteinMPNN](https://github.com/dauparas/ProteinMPNN/tree/8907e6671bfbfc92303b5f79c4b5e6ce47cdef57) weights v_48_020. [AntiFold](https://github.com/oxpig/AntiFold/tree/9918344067f34a6b026f2634fdba212fc3e6e986), official release weights v1 SHA256 d5c442fa0372c28f4d0026d2f551b6f8ba7e7a127cb6837813a88093ed233e9e. AntiFold PyTorch 2.8.0 CPU and PyG 2.8.1; local data-loader worker count set to 0 due sandbox IPC. Original inference, scoring and numbering settings are retained.
- Model benchmarks used IgFold, ProteinMPNN and AntiFold from their pinned sources.

## Local reproduction

Linux; Python 3.12 (main) and Python 3.13 (AntiFold). CPU inference; use isolated environments; follow model licenses. External source preparation and exact invocation sequence: [run_pipeline.sh](run_pipeline.sh). Frozen aggregate output is separately downloadable; it contains sufficient numerical evidence to inspect tables without installing models. Python main environment executed with numpy 2.5.5, biopython 1.89, matplotlib 3.11.2, torch 2.16.0+cpu, IgFold 1.0.1, AntiBERTy 1.0.0, ANARCII 2.0.8. A separate AntiFold environment uses PyTorch 2.8.0+cpu because modern torch no longer exposes the required TorchScript interface.

`analysis.py`: streaming numerical QC, AIRR checks and model backbone extraction. `prepare_inputs.py`: pinned data preparation, reference set and same-pair sample. `report.py`: paired reference comparison, independent recovery recomputation, alignment, local RMSD, exported plots and public coordinate viewer. `cover.py`: real coordinate-derived hero rendering. The viewer is dependency-free Canvas 3D projection, with interactive coordinate projection.

For private reproduction, place all third-party downloads, raw reads, human sequence records, model weights and unaggregated generated sequences outside the public repository. Only aggregate JSON and coordinates of published GFP model structures are exported.
