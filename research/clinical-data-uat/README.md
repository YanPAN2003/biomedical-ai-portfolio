# Clinical Data Quality and Release UAT

[Interactive release review (English)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/clinical-data-uat/?lang=en#walkthrough) · [放行复核演示](https://yanpan2003.github.io/biomedical-ai-portfolio/works/clinical-data-uat/?lang=zh#walkthrough)

The release review links six edit rules to all 36 recorded queries, with field-level correction evidence and links into the audit log. The release replay compares initial checks, partial correction and full recheck. The separate challenge compares 10 exact expected findings across 10 synthetic scenarios. Release 2 detects 7. The hardened visit-date rule detects all 10 with zero unexpected queries in that challenge.

This simulated study shows how to validate a system release against incomplete visits, duplicate records, incorrect laboratory units, missing values, out-of-window visits and inactive site master data. It uses generated records only. The prototype is an exercise in clinical data quality and user acceptance testing.

## Measured result

| Check | Result |
| --- | --- |
| Held-out cohort | 120 fictional participants, 360 visit rows and 240 laboratory rows |
| Exact injected-defect detection | Baseline 12/36. Candidate 36/36 |
| Clean control | 0 false alerts |
| Release before correction | HOLD |
| Release with one critical issue deliberately left open | HOLD |
| Full correction and recheck | PASS, with 36 closed queries and 108 audit events |
| UAT matrix | 14/14 scenarios passed |
| Read-only model triage | 39/54 critical classifications across three seeds, 8 false priorities and 2 unsupported IDs |

`PROTOCOL.md` describes what is measured. The scoring ledger is supplied to the evaluator. The SQLite checks use only the study records. Both releases receive identical held-out inputs. Each correction is guarded by the expected previous row, independently rechecked and recorded in the event log. The candidate release gate uses rules, and the model has read-only access to synthetic evidence.

## Reproduce from a clean clone

Use Python 3.12 or later. Run from `research/clinical-data-uat`.

```sh
python -m unittest -v
python benchmark.py --out rerun
python stress.py --out rerun/stress.json
python -m pip install -r requirements.txt
python build_page.py --results rerun --out ../../docs/works/clinical-data-uat
```

The core benchmark and tests use the standard library. The figure generator uses the pinned Matplotlib version. Outputs are `results.json`, the synthetic fixture and correction ledger, an acceptance matrix in `uat.csv`, a query register and a hash-linked `audit.jsonl`. The narrow cohort and known injection mechanism limit generalization. The hash chain is a reproducibility control. Its integrity claim requires a trusted reference hash and it does not represent a certified audit system.

### Optional local model replay

Start Ollama locally, then run:

```sh
ollama pull qwen3.5:2b-q4_K_M
python triage.py --queries rerun/queries.json --out rerun/triage.json
python build_page.py --results rerun --out ../../docs/works/clinical-data-uat
```

The model digest, runtime, seeds, selected evidence IDs and observed times are recorded in `triage.json`. The inference endpoint is local. Model timings and outputs can vary across builds and devices. See [Ollama's local model page](https://ollama.com/library/qwen3.5) for the checkpoint family.
