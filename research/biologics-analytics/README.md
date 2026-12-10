# Biologics analytical evidence / 生物制品分析证据

[完整蛋白质谱](https://yanpan2003.github.io/biomedical-ai-portfolio/works/intact-mass/#mass-demo) · [结合传感曲线](https://yanpan2003.github.io/biomedical-ai-portfolio/works/sensorgram-review/#binding-demo) · [SEC 稳定性](https://yanpan2003.github.io/biomedical-ai-portfolio/works/sec-stability/) · [岗位依据 / Role evidence](ROLE-EVIDENCE.md)

Three independently generated, fictional signal studies. Each page has a bilingual interactive reader and a standalone scientific figure. The code reports what was measured in these simulations. There are no biological sequences, instrument runs or product dossiers in the inputs.

三个独立生成的合成信号研究。每页提供中英双语交互判读和可单独阅读的科学图。结果为代码运行测得，输入只含虚构信号。

| Case / 案例 | Contrast / 对照 | Reproduced outcome / 复跑结果 |
| --- | --- | --- |
| Intact mass / 完整质量 | Before and after lock-mass calibration / 校准前后 | Estimated 23.30 ppm. Two true candidates passed. Four decoys had at least one peak but failed the consecutive charge threshold. / 估计偏移 23.30 ppm，两个真实候选通过，四个有单峰证据的诱饵均未通过连续电荷门槛。 |
| Sensorgram / 传感曲线 | Single-site reference vs simulated mixed response / 单位点参考与模拟混合响应 | Held-out 16 nM RMSE: 0.294 vs 1.784 RU. Apparent stress-case affinity: 3.217 nM. / 留出 16 nM 的 RMSE 为 0.294 对 1.784 RU。压力组表观亲和力为 3.217 nM。 |
| SEC stability / SEC 稳定性 | Fixed vs apex-aligned integration, paired by lot / 固定窗与峰顶对齐窗，按批配对 | Growth arm: −0.645 vs +3.092 percentage points. Aligned shift-only mean: −0.007 points. / 增长组 −0.645 对 +3.092 个百分点。对齐后的仅漂移组均值为 −0.007 个百分点。 |

### SEC failure and withholding controls / SEC 失效与暂缓报告

The additional stress suite uses 72 synthetic lots. Its two-peak fit with a quadratic baseline reduced curved-baseline error from 5.555 to 0.055 percentage points. The procedure withheld all 36 cases with a shifted early peak, an unexpected separated peak, or low recovery. Exact coelution was analytically indistinguishable under the simulated model. All 12 passed the fit gate despite a 2.348 percentage-point mean absolute error. The synthetic thresholds are explicitly listed in `sec_stress.py`. They demonstrate the decision logic and require method-specific evidence before any real application.

新增挑战使用 72 个合成批次。二次基线与双峰拟合将基线弯曲组误差由 5.555 降至 0.055 个百分点。早峰偏移、出现额外分离峰和回收偏低三组共 36 个结果均暂缓报告。完全共洗脱组的 12 个结果均通过门槛，但平均绝对误差达 2.348 个百分点。阈值见 `sec_stress.py`，用于演示决策过程，实际方法需独立验证。

## Reproduce / 复跑

Run from this directory in a clean clone with Python 3.12 or later. / 在干净克隆中进入本目录，使用 Python 3.12 或更新版本。

```sh
python -m pip install -r requirements.txt
python -m unittest -v
python benchmark.py --out rerun
python sec_stress.py --out rerun/sec-stability/stress.json
python build.py --out ../../docs/works
```

Compare the three generated `results.json` files with the corresponding published cases. `build.py` also renders `evidence.png` and `index.html`. The Python scripts contain the generator, fixed seeds, algorithm and exact data used by the website.

将三个生成的 `results.json` 与各案例发布文件比对。`build.py` 还生成 `evidence.png` 和 `index.html`。数据生成和计算都可以从脚本复核。

Method context / 方法背景: [Intact and native MS deconvolution](https://pubmed.ncbi.nlm.nih.gov/35657593/) · [Cytiva sensorgram fit and residuals](https://cdn.cytivalifesciences.com/api/public/content/digi-46163-pdf#page=149) · [FDA guidance page on biologics stability](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/q5c-quality-biotechnological-products-stability-testing-biotechnologicalbiological-products). These links anchor the analytical context. The simplified methods use synthetic signals and specified acceptance criteria for these demonstrations.
