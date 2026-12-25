# 潘彦 · 公开技术作品集

[个人网页](https://yanpan2003.github.io/biomedical-ai-portfolio/?lang=zh) · [English portfolio](https://yanpan2003.github.io/biomedical-ai-portfolio/?lang=en) · [全作品索引](https://yanpan2003.github.io/biomedical-ai-portfolio/works/)

**AIDD / ATLAS Drug Discovery Command Center / 智能药物研发指挥中心** — 17 interactive stations, 16 frontier directions, 25 experimental drug-target complexes, 450 independent property estimates, 41 OpenMM trajectory frames, 9 public measurement tasks, 21,248 canonical measurement records, 16,024 unique molecules; ChemFMv2, NVIDIA KERMT v2 (2026), LoRA, task-gated MMoE, generator quality, 3D conformers, known-drug redocking, independent validation, ONNX/FastAPI. [中文 / Chinese](https://yanpan2003.github.io/biomedical-ai-portfolio/works/aidd/atlas-new.html?lang=zh) · [English](https://yanpan2003.github.io/biomedical-ai-portfolio/works/aidd/atlas-new.html?lang=en) · [Reproduction](research/aidd/)

[![AIDD experimental protein–ligand and conformer workbench](docs/works/aidd/flagship-cover.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/aidd/atlas-new.html)


[蛋白结构与构象验证](https://yanpan2003.github.io/biomedical-ai-portfolio/works/#structures) · [影像 AI 与部署](https://yanpan2003.github.io/biomedical-ai-portfolio/works/#imaging) · [生物制品表征](https://yanpan2003.github.io/biomedical-ai-portfolio/works/#biologics) · [数据质控与系统验收](https://yanpan2003.github.io/biomedical-ai-portfolio/works/#quality) · [测量系统与器件工程](https://yanpan2003.github.io/biomedical-ai-portfolio/works/#measurement)

[BBBC039 外部显微迁移 / External microscopy transfer](https://yanpan2003.github.io/biomedical-ai-portfolio/works/microscopy-segmentation/external/) · [复跑协议 / Reproduction protocol](research/microscopy-segmentation/EXTERNAL_PROTOCOL.md)

## 旗舰项目 · 抗体计算研发 / Antibody computational workbench

[![Antibody structure benchmark with 2026 crystal reference](docs/works/antibody-computational/cover.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/antibody-computational/)

**免疫组库解析与结构计算：** 2,176,721 对 NGS reads 质控；独立健康供者配对数据 16,874 条 IgBLAST 注释、8,437 对重轻链；ANARCII 语言模型与双版本 OGRDB 对照；4 组 GFP-VHH 晶体结构、IgFold 预测、64 次 ProteinMPNN 逆折叠。三维结构可旋转、逐残基定位误差。以独立公开队列与晶体结构为计算基准，定量评估注释一致性、局部构象精度和天然残基恢复率。

[交互工作台 / Interactive workbench](https://yanpan2003.github.io/biomedical-ai-portfolio/works/antibody-computational/) · [代码与复跑 / Methods and reproduction](research/antibody-computational/) · [聚合结果 / Aggregate evidence](docs/works/antibody-computational/results.json)

## 精选研发项目

| 01 · 荧光蛋白三维结构的多参考验证 | 02 · 显微影像分割、失效检测与 CPU 部署 | 03 · SEC 稳定性与可比性复核 |
| --- | --- | --- |
| [![预测与实验坐标叠加和逐残基误差](docs/works/protein-validation/reference-evidence.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/protein-validation/) | [![同一合成显微视野的原图与两种分割模型](docs/works/microscopy-segmentation/comparison-preview.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/microscopy-segmentation/#compare) | [![不同积分窗得到的色谱配对变化及自助区间](docs/works/sec-stability/evidence.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/sec-stability/) |
| 14 条晶体链验证对实验参考的敏感性，另做构象的研究级留出验证。 | 用相同标注量比较传统算法、轻量模型与冻结视觉骨干，测量失效复核代价和 ONNX CPU 推理表现。 | 比较固定窗与峰位对齐窗，峰增长组从 −0.645 翻转为 +3.092 个百分点。附批次配对和自助区间。 |
| [三维叠加演示](https://yanpan2003.github.io/biomedical-ai-portfolio/works/protein-validation/#viewer) · [代码与结果](research/protein-multireference/) | [交互对比分割结果](https://yanpan2003.github.io/biomedical-ai-portfolio/works/microscopy-segmentation/#compare) · [训练、复核与 ONNX 验收](research/microscopy-segmentation/) | [交互切换色谱积分](https://yanpan2003.github.io/biomedical-ai-portfolio/works/sec-stability/#integration-demo) · [代码与复跑](research/biologics-analytics/) |

### Pharma data systems

**生物制品分析 / Biologics analytical evidence** · [完整蛋白质谱 / Intact mass](https://yanpan2003.github.io/biomedical-ai-portfolio/works/intact-mass/#mass-demo) · [结合传感曲线 / Sensorgrams](https://yanpan2003.github.io/biomedical-ai-portfolio/works/sensorgram-review/#binding-demo) · [SEC 稳定性 / SEC stability](https://yanpan2003.github.io/biomedical-ai-portfolio/works/sec-stability/) · [岗位依据、代码与复跑 / Role evidence and code](research/biologics-analytics/)

**Clinical Data Quality and Release UAT**. Tested two SQLite releases on the same fictional clinical dataset. Exact defect detection rose from 12/36 to 36/36. The release stayed on hold with a critical query outstanding. All 14 original UAT scenarios passed. An independent synthetic challenge exposed three missed date cases and measured the hardened rule at 10/10 versus 7/10. [English release review](https://yanpan2003.github.io/biomedical-ai-portfolio/works/clinical-data-uat/?lang=en#walkthrough) · [中文放行复核](https://yanpan2003.github.io/biomedical-ai-portfolio/works/clinical-data-uat/?lang=zh#walkthrough) · [Code and reproduction](research/clinical-data-uat/)

[![Rule coverage and the selected record’s correction and release evidence](docs/works/clinical-data-uat/walkthrough-preview.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/clinical-data-uat/#walkthrough)

**Laboratory Assay Batch Review**. Inspect and rotate a 96-well synthetic plate, then compare the held input and verified recheck. Full review held 12/12 affected plates, compared with 6/12 for two raw checks. [English 3D demonstration](https://yanpan2003.github.io/biomedical-ai-portfolio/works/lab-batch-review/?lang=en#demo) · [中文三维孔板](https://yanpan2003.github.io/biomedical-ai-portfolio/works/lab-batch-review/?lang=zh#demo) · [Code and reproduction](research/lab-batch-review/)

[![3D assay plate with a highlighted replicate disagreement and a HOLD decision](docs/works/lab-batch-review/plate-preview.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/lab-batch-review/#demo)

**Measurement System Analysis and Drift Verification**. A crossed Gauge R&R and check-standard study on synthetic data. The 3D replay shows why constant bias can leave R&R unchanged. [English 3D case](https://yanpan2003.github.io/biomedical-ai-portfolio/works/gauge-rr-drift/?lang=en#demo) · [中文三维案例](https://yanpan2003.github.io/biomedical-ai-portfolio/works/gauge-rr-drift/?lang=zh#demo) · [Code and reproduction](research/gauge-rr-drift/)

[![Three-dimensional check-standard drift trace and review decision](docs/works/gauge-rr-drift/measurement-preview.png)](https://yanpan2003.github.io/biomedical-ai-portfolio/works/gauge-rr-drift/#demo)

显微分割、科研质控 Agent、光学缺陷与其他工程案例使用合成数据。蛋白项目复核公开结构。

## 在干净克隆中复跑

以下八项合成案例只需要 **Python 3.10 或以上**。蛋白结构任务的依赖及冻结输入见其专用 README。在仓库根目录执行：

```bash
python -m unittest discover -s tests -v
python mask_alignment.py --out example-output/mask
python -m projects.export pulse --out example-output/pulse
python -m projects.export mems --out example-output/mems
python -m projects.export optics --out example-output/optics
python -m projects.export reliability --out example-output/reliability
python -m projects.export biotables --out example-output/biotables
python -m projects.export assay --out example-output/assay
python -m projects.export group_split --out example-output/group_split
```

影像案例生成两张叠加图和一份 JSON。其余七项各生成一张 SVG 与一份包含输入、参数或可重建规则的 JSON。下方的文件是上述程序生成的样例。使用 `python -m projects.site` 可重建案例页、索引和七项示例。运行 `python -m http.server 8000 --directory docs` 后，可在 [本地网址](http://localhost:8000/) 查看网页。

## 作品与预期输出

| 作品 | 可复跑的检查 | 预期结果 |
| --- | --- | --- |
| **合成影像掩膜空间核验** · [交互核验](https://yanpan2003.github.io/biomedical-ai-portfolio/works/mask/#interactive-mask) · [代码](mask_alignment.py) · [图](docs/example/shifted.svg) · [JSON](docs/example/result.json) | 生成等面积掩膜，按网格原点差投影，逐像素计算交并比。 | 各 364 像素；偏移 12 px 后交并比由 1.000 降至 0.273。 |
| **合成生理信号：采样与事件检出** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/pulse/) · [代码](projects/pulse.py) · [图](docs/works/pulse/figure.svg) · [JSON](docs/works/pulse/result.json) | 生成已知峰位的波形，固定峰值规则，在 ±120 ms 内逐一匹配。 | 12 Hz 完整采样平均时点误差 20.5 ms；加入缺失段后漏检 1 次。 |
| **电容式 MEMS 加速度计建模** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/mems/) · [代码](projects/mems.py) · [图](docs/works/mems/figure.svg) · [JSON](docs/works/mems/result.json) | 差动平行板小信号模型，扫描刚度和间隙，检查单位与缩放。 | 刚度 1 → 16 N/m 时，灵敏度 72.36 → 4.52 fF/g，带宽参考值 260 → 1040 Hz。 |
| **计算光学：角谱传播** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/optics/) · [代码](projects/optics.py) · [图](docs/works/optics/figure.svg) · [JSON](docs/works/optics/result.json) | 自制相位靶，比较全频谱与限频回传。 | 相位 RMSE 约 0 → 0.143 rad。 |
| **器件可靠性：循环漂移与瞬时异常** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/reliability/) · [代码](projects/reliability.py) · [图](docs/works/reliability/figure.svg) · [JSON](docs/works/reliability/result.json) | 在通用合成传感器记录中注入滞后、漂移和尖峰，分开诊断。 | 找到两处尖峰；持续跨阈值的首轮为第 15 循环（零起算）。 |
| **生物数据工程：样本表关联质控** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/biotables/) · [代码](projects/biotables.py) · [图](docs/works/biotables/figure.svg) · [JSON](docs/works/biotables/result.json) | 按主键和批次关联两张合成输入表，保留异常行号及原因。 | 6 条测量，1 条通过，5 条隔离。 |
| **实验数据质控：空白与技术重复** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/assay/) · [代码](projects/assay.py) · [图](docs/works/assay/figure.svg) · [JSON](docs/works/assay/result.json) | 合成空白校正、超量程核验与技术重复一致性检查，按样本聚合。 | A/B 均值由 0.607/0.560 变为 0.446/0.576，组间排序翻转。 |
| **统计验证：重复测量的分组泄漏** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/group_split/) · [代码](projects/group_split.py) · [图](docs/works/group_split/figure.svg) · [JSON](docs/works/group_split/result.json) | 固定模型和测试预算，对比逐行随机拆分与按合成对象留出。 | 对象重叠由 69 降为 0，准确率由 100% 变为 60%。 |
| **合成光学缺陷检测与定位** · [完整报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/optical-defects/) · [代码](research/optical-defects/) | 对照 OpenCV 和轻量 CNN 的固定门槛与漂移重校准。 | 重校准后误报为 10/100 和 9/100，3 px 内定位为 53/100 和 52/100。 |

掩膜案例只支持同间距、轴对齐网格的整数平移，落在图框外的像素仍计入并集。交互页直接读取生成的 JSON 与 SVG。各案例页面说明检测窗口、模型假设、输入范围或其他适用边界。
