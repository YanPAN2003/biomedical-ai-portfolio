# BBBC039 external-domain check / BBBC039 外部域核查

## Scope / 范围

Evaluate the previously trained synthetic-domain Tiny U-Net and DINOv2 head, plus the existing frozen OpenCV baseline settings, on all 50 official BBBC039v1 test fields. This is an exploratory external transfer check with the preprocessing and analysis choices written before the run. Do not optimize model weights, thresholds, preprocessing or tile size against the test masks. The task is binary foreground segmentation. Reference-object coverage describes support for individual labels and cannot establish instance separation.

Use the official images, masks and metadata archives from [BBBC039v1, Caicedo et al., Broad Bioimage Benchmark Collection](https://bbbc.broadinstitute.org/BBBC039), released under CC0. The dataset consists of cultured U2OS fluorescence microscopy fields. Exact ZIP, checkpoint and encoder file hashes are recorded in the published report.

使用全部 50 个官方测试视野，对照原合成训练的权重和原有 OpenCV 参数，测试掩膜不用于调整任何设置。独立数据是培养细胞的荧光图像。本次为冻结流程的外部迁移核查，评估的是二值前景而非实例分割。

## Locked analysis choices before execution / 本轮运行前确定的分析

- Use per-field 1st and 99.8th percentiles for input normalization. Score on the original grid. The same image values, tile positions and reconstruction weight field are shared by the three pipelines.
- Primary tile size is 192 px, with 320 px as a sensitivity check. Both are downsampled to 64 px. Use a 75% stride and add the far-edge tile. Blend tile probabilities or OpenCV binary votes using a strictly positive Hann-product taper before thresholding.
- Decode distinct reference objects by connected components within each nonzero red-channel value in the original PNG. The field is the unit for mean Dice and paired differences. Report the number of fields below the 0.70 descriptive threshold and the number of reference nuclei with at least half their area covered.
- Resample complete source-plate clusters with replacement in 5000 bootstrap replicates, retaining matched fields and cluster sizes. Report percentile intervals for model contrasts. These are conditional descriptions of this sample, not estimates over unseen instruments or repeated training.
- Show the primary-scale field with lowest DINOv2 Dice, and the field with the largest relative DINOv2 loss versus OpenCV. Selection rules are fixed and examples are explicitly failure-focused.
- Reanalyze the existing 72 paired synthetic shift fields for DINOv2 versus Tiny U-Net. Bootstrap pairs at field level and retain per-field small-object denominators when computing pooled coverage differences. This contrast is a retrospective read of existing synthetic results and is separate from the external run.

## Reproduction / 复跑

Run from this directory with the environment used for the existing shift benchmark.

```sh
python external_benchmark.py --data /path/to/BBBC039-archives --models external-models --checkpoint /path/to/pinned-dinov2 --out rerun/external
python build_external_page.py --source rerun/external --synthetic ../../docs/works/microscopy-segmentation/combined_holdout.csv --out ../../docs/works/microscopy-segmentation/external
```

The data directory contains the three original Broad ZIPs. The exact frozen synthetic checkpoint payloads and their configuration are provided under `external-models/`. The encoder is the pinned Apache-2.0 DINOv2-S/14 snapshot already documented in the [main project README](README.md).
