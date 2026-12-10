# Measurement System Analysis and Drift Verification

[English 3D case study](https://yanpan2003.github.io/biomedical-ai-portfolio/works/gauge-rr-drift/#demo) · [中文三维案例](https://yanpan2003.github.io/biomedical-ai-portfolio/works/gauge-rr-drift/?lang=zh#demo)

## Measured results

- **Crossed Gauge R&R:** 12 parts, 3 operators, 3 repeats and 108 synthetic readings. Gauge R&R was 10.29% of study variation and 1.06% of total variance. Adding +0.160 mm to every reading gives the same variance breakdown.
- **Drift replay:** the offset started at check 21. Three consecutive points beyond the same frozen limit raised an alarm at check 23. Mean error fell from +0.161 mm to approximately zero after a separately estimated correction. The recovered window still had one isolated excursion in 20 checks.
- **Paired monitor evaluation:** in 120 no-drift runs, single-point alerts fired 87 times and the sustained rule never alarmed. The sustained rule detected all 120 strong shifts (median delay two checks) and all 120 mild shifts (median delay four checks). The single-point rule alarmed before the injected shift in 40/120 runs, so those runs did not qualify as successful detections.

The default cover shows three simulated check-standard traces on one common error scale. The Gauge R&R view switches to three operator lanes and shows repeated readings against the known part reference. View controls, point labels, findings and report text switch between English and Chinese. The values are simulated and the thresholds are specific to the documented synthetic experiment. [Protocol and methodological references](PROTOCOL.md).

## Reproduce from a clean clone

Use Python 3.12 and run from this directory.

```sh
python -m pip install -r requirements.txt
python -m unittest -v
python benchmark.py --out rerun
python build_page.py --results rerun --out ../../docs/works/gauge-rr-drift
```

Expected output: three CSV tables, deterministic metric and replay JSON, a comparison figure and a bilingual page. The tests check the crossed variance calculation, an additive bias, threshold run-length behavior, independent recalibration, and output reproducibility.
