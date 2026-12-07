# rsEGFP2 构象验收 · 何时拒绝把中间态归入端态

[在线研究报告与可旋转结构叠加](https://yanpan2003.github.io/biomedical-ai-portfolio/works/protein-state/) · [第一项研究：荧光蛋白预测结构验收](../protein-structure-audit/)

## 问题与研究设计

两份结构有相近的 Cα 主链，能否据此判断它们处于同一光状态？用已公开的 rsEGFP2 晶体结构重做一个回顾性验收任务。创新点是将发色团内部距离和邻近蛋白口袋距离分开投影，并设计允许「不判定」的规则。已发表的 10 ns 中间态在这里作为验证案例。

- **端态锚点**：[5DTY 暗态](https://www.rcsb.org/structure/5DTY) 和 [5DTX 亮态](https://www.rcsb.org/structure/5DTX)。在公共的 189 个 Cα 位置上，两锚点 RMSD 为 0.191 Å。
- **跨条件检查**：[5O8A/A](https://www.rcsb.org/structure/5O8A)、[5O89/C](https://www.rcsb.org/structure/5O89) 与 [6T39/A](https://www.rcsb.org/structure/6T39)。有些 SFX 结构用早期端态模型起始精修，因此这些是跨条件核对。
- **挑战样本**：[6T3A](https://www.rcsb.org/structure/6T3A) 的 10 ns 差分精修模型。另逐个检查晶体中的替代构象 5O8A/C、6T39/B 和 6T39/C，区分单构象与整晶体的状态。占有率引用沉积模型，未重新拟合。
- **匹配**：只用链 A、模型 1，键为作者残基号、化学组分和原子名。选指定替代构象及共享位点，不从其他替代构象补原子。每一组比较使用全部 9 个记录都可用的同一支持集。
- **双证据**：发色团内 20 个重原子的 190 个距离，及由两锚点以 6 Å 壳层定义得到的蛋白 CA/CB 原子对。后者保留 9 Å 以内的 170 个跨残基距离。每一组距离向量分别投影到暗态 0 至亮态 1 的基准轴；垂轴残差除以锚点距离。进度是几何标度。
- **不判定规则**：两路必须同时进入同一端态范围（≤0.25 或 ≥0.75），且各自垂轴残差 ≤0.50。规则并非临床模型，也没有经过前瞻标定。附 3×3 阈值敏感性表和错配证据的人工测试。

![全局 Cα 最近端态基线与双证据投影](../../docs/works/protein-state/state_evidence.png)

## 可核验结果

| 证据 | 6T3A · 10 ns |
| --- | --- |
| 全局 Cα 最近端态 | 亮态（0.293 Å，暗态为 0.306 Å） |
| 发色团轴 | 0.920，偏亮 |
| 蛋白口袋轴 | 0.221，偏暗，且垂轴残差 0.573 |
| 两路合并 | 不判定 |

默认规则与三条有标签的 SFX 端态记录一致，对 10 ns 样本以及三个低占有率构象保留不判定。九组阈值均保留 10 ns 不判定，端态匹配数与低占有率构象判定对阈值敏感。这是几何方法的验证，与独立光谱读数、动力学模拟和蛋白工程实验对应不同问题。

## 从干净克隆复跑

Python 3.13。进入本目录后执行：

```bash
python -m pip install -r requirements.txt
python -m unittest -v
python state_audit.py
python plot_state.py
python build_page.py --out ../../docs/works/protein-state
```

[结果表](results/state_scores.csv) · [阈值扫描](results/sensitivity.csv) · [原子数、阈值及输入 SHA-256](results/method.json)。已附离线坐标快照。如需核查提取方法，可把上述 6 个 PDB 的 mmCIF 存在一个目录后运行 `python state_audit.py --extract 目录`。公开快照仅含本次计算所需的 Cα、Cβ 和 PIA 重原子坐标，以及原始文件哈希。数据来自 [wwPDB](https://www.wwpdb.org/about/usage-policies)，CC0 1.0。

原工作已解释光开关和中间态机制。本项目新增的是两个可复算的几何读数、一条明确的拒判规则及对其误判边界的回顾性验证。[Woodhouse 等，Nature Communications 2020](https://doi.org/10.1038/s41467-020-14537-0)
