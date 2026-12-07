# AI 蛋白质设计 · 荧光蛋白结构验收任务

[公开三维展台](https://yanpan2003.github.io/biomedical-ai-portfolio/works/protein-audit/) · [作品集总入口](https://yanpan2003.github.io/biomedical-ai-portfolio/)

## 任务

固定两份公开预测，验证对齐后“整体相似”能否说明“局部结构正确”。使用 Aequorea GFP（P42212）与 Discosoma DsRed（Q9U6Y8）。这是既有结构的回顾性审计和坐标级压力测试。两份模型来自 AlphaFold DB v6。实验结构均来自公开 PDB。

## 复跑

使用 Python 3.13。在本目录运行：

```bash
python -m venv .venv
# PowerShell
.venv/Scripts/python -m pip install -r requirements.txt
.venv/Scripts/python -m unittest -v
.venv/Scripts/python audit.py
.venv/Scripts/python plots.py
.venv/Scripts/python report.py
```

在 macOS 或 Linux 使用 `.venv/bin/python`。快照已附带，分析阶段不读取网络，无需 GPU。使用 `results/manifest.json` 的 SHA-256 校验输入。报告为可离线浏览的 HTML，包含图表和可旋转的 3D Cα 叠加。

公开网页可在生成本地报告后，用 `python public_view.py --results results --docs ../../docs/works/protein-audit` 复建。

## 输出与验收

- `coverage.csv` 记录每条实验链中严格对应的 Cα 数量，以及在同一蛋白的全部参照链间共同使用的位置数。
- `summary.csv` 包含全局 RMSD、逐残基位移中位数和 P95、Cα 距离型 lDDT、半径和非局部邻点敏感性，以及 pLDDT 对已观测局部误差的描述性比较。
- `residues.csv` 给出每条链逐位置的置信度、局部得分、拟合位移和邻点数量。
- `controls.csv` 包含坐标不变对照、刚体对照、8 个位置局部平移和坐标镜像。全局 lDDT 可能掩盖小范围失配，也对全结构镜像不敏感。
- `release_date_sensitivity.csv` 用同一位置集合比较旧结构 1GFL 和在 2026 年公开的室温 EGFP 结构 9PQC。
- `benchmark.png`、`overlays.png` 和 `report.html` 是展示材料。正式结论以数据表为准。

期待 14 条主参照链，GFP 224 个、DsRed 217 个共同位置。局部平移仍给出全局 lDDT > 0.95，受影响窗口降至 < 0.70。镜像仍给出 lDDT 1.000，正旋转拟合的 RMSD 明显升高。共 5 项测试，覆盖映射、拟合、局部距离和冻结数据集。

## 研究边界

相同蛋白内的晶体链相关，结果是描述性比较。早期参考可能曾出现在模型训练或模板相关数据中。后公开的 9PQC 是同家族 EGFP，日期比较不能证明训练集独立。匹配时排除未解析、身份不一致或没有等价 Cα 的位置。这里只评估单链 Cα 坐标，未重建或验证发色团化学、四级装配、序列创新性或功能。

## 数据来源与归属

- 冻结预测来源为 [EMBL-EBI / Google DeepMind AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk/download)，许可 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。按原格式附带数据。版本化地址见 `data/AF-*.json`。
- 实验坐标来自 wwPDB，[CC0 1.0](https://www.wwpdb.org/about/usage-policies)。仓库仅包含模型 1 的 Cα 坐标、聚合物映射和分辨率，裁剪方式和源文件校验值见 `prepare_inputs.py` 与 `data_provenance.json`。原始沉积和作者信息见 [1GFL](https://www.rcsb.org/structure/1GFL)、[1W7S](https://www.rcsb.org/structure/1W7S)、[1ZGO](https://www.rcsb.org/structure/1ZGO)、[1G7K](https://www.rcsb.org/structure/1G7K) 和 [9PQC](https://www.rcsb.org/structure/9PQC)。
- 方法参见 [AlphaFold](https://www.nature.com/articles/s41586-021-03819-2)、[EMBL-EBI 对 pLDDT 的解释](https://www.ebi.ac.uk/training/online/courses/alphafold/inputs-and-outputs/evaluating-alphafolds-predicted-structures-using-confidence-scores/plddt-understanding-local-confidence/) 和 [Mariani 等 lDDT](https://doi.org/10.1093/bioinformatics/btt473)。本项目实现的是 Cα 距离子集，未执行原始全原子实现中的立体化学检查。
