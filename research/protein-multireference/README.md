# 荧光蛋白三维结构的多参考验证

固定公开的 AlphaFold DB 预测，在不同实验研究的结构参考上复算全局叠加和局部误差。另把 rsEGFP2 的构象判定按论文整组留出。两个部分都是已有公开数据的回顾性验证。

## 复跑

在此目录用 Python 3.12 执行：

```sh
python -m pip install -r requirements.txt
python -m unittest -v
python validate.py --out rerun
python build_page.py --results rerun --out ../../docs/works/protein-validation
```

预期 `folds.json` 含四个主研究折（14 条晶体链）、一个附加沉积条目 9PQC，以及三个按 DOI 分组的构象折。`viewer-data.json` 保存参考、拟合轨迹和逐残基指标。测试捕捉把同一论文重复链当作独立折的错误，也确保不同状态之间的中间态可以被拒判。

## 核验口径

固定预测按其他研究建立参照支持集，然后在双方可用交集上计算。各条链先独立对齐，随后逐残基取中位。三个阈值下汇报切换参考引起的标记变化，统计时同一研究内的链共用一项来源。薄弱局部覆盖显式汇报。9PQC 缺主发表 DOI，仅作补充。

构象比较每折除去该 DOI 对应的全部条目及替代构象。锚点来自仍在开发侧的一项有成对端态的研究。局部距离在锚点上定义，仅在留出结构可核对的位点计算。报告默认规则并扫描九组固定门槛。SFX 沉积可能用早期模型作为精修起点，该设计验证跨研究数据的一致性。

- [分组证据](study-sources.json) 按 [RCSB PDB Data API](https://data.rcsb.org/) 的主发表 DOI 冻结。 [原始 Cα 及预测的来源与哈希](../protein-structure-audit/data_provenance.json)。
- 实验数据按 [wwPDB CC0 1.0](https://www.wwpdb.org/about/usage-policies) 归档。预测数据按 [AlphaFold DB CC BY 4.0](https://alphafold.ebi.ac.uk/download) 归档。原实验作者按各 PDB 条目的主引文标注。
- 近期背景是 2026 年 11 月的多参考结构评估。这个案例聚焦已公开荧光蛋白的可复算结构证据。 [AFsample3 论文](https://www.nature.com/articles/s42003-026-11284-8)。
