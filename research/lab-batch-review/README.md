# Laboratory Assay Batch Review

[Rotate and inspect the 3D plate](https://yanpan2003.github.io/biomedical-ai-portfolio/works/lab-batch-review/#demo)

A reproducible simulation of review decisions for a 96-well optical assay. The interactive report lets reviewers switch between faults and replay the same plate before and after a documented synthetic recheck. Height encodes the recorded signal. Color identifies blanks, reference wells, sample wells and findings. The ID mismatch intentionally leaves the heights unchanged.

## Measured outcome

| Held-out check | Result |
| --- | --- |
| Development / evaluation | 10 / 20 independent synthetic plates |
| Correctly held defective plates | Two-well baseline 6/12. Full review 12/12 |
| Exact fault family | 12/12 |
| Clean plates held | 0/8 |
| Recheck without correction | 12/12 defective plates stayed on HOLD |
| Recheck after the synthetic reference correction | 12/12 passed |

The fixtures include elevated blank, control drift, replicate disagreement and a mismatch between a sample's recorded ID and its planned ID. These numbers describe only the generated fixture. See [the protocol](PROTOCOL.md) for the calibration and validation boundaries.

## Reproduce from a fresh clone

Use Python 3.12 or later, from this directory:

```sh
python -m unittest -v
python benchmark.py --out rerun
python -m pip install -r requirements.txt
python build_page.py --results rerun --out ../../docs/works/lab-batch-review
```

The benchmark and regression tests only use the standard library. Matplotlib is needed to rebuild the report figure. The generator emits a decision table, raw and recheck well readings, the scoring ledger, the correction log and the five plate replays. No laboratory or patient data are used.
