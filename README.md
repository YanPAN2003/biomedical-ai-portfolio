# 潘彦 · 公开技术作品集

[个人网页](https://yanpan2003.github.io/mask-alignment-demo/) · [全作品索引](https://yanpan2003.github.io/mask-alignment-demo/works/)

## 精选研发项目

| 01 · 荧光蛋白预测结构验收 | 02 · 合成显微图像分割 | 03 · rsEGFP2 多构象验收 |
| --- | --- | --- |
| [![预测与实验坐标叠加和逐残基误差](docs/works/protein-audit/overlays.png)](https://yanpan2003.github.io/mask-alignment-demo/works/protein-audit/) | [![U-Net 与 OpenCV 对照、性能区间与验证曲线](docs/works/microscopy-segmentation/segmentation-evidence.png)](https://yanpan2003.github.io/mask-alignment-demo/works/microscopy-segmentation/) | [![全局基线与两路局部证据比较](docs/works/protein-state/state_evidence.png)](https://yanpan2003.github.io/mask-alignment-demo/works/protein-state/) |
| 对照 14 条晶体链。用局部位移和全结构镜像检验评分盲区。 | 从零训练 PyTorch 轻量 U-Net，与 OpenCV 基线做按组留出和成像退化对照。附本地推理接口、权重、训练日志和失败分析。 | 用两个公开端态、不同测量条件和已发表的 10 ns 中间态，检验全局吻合与两路局部几何何时冲突。 |
| [三维展台与报告](https://yanpan2003.github.io/mask-alignment-demo/works/protein-audit/) · [代码与结果](research/protein-structure-audit/) | [评估与失败图例](https://yanpan2003.github.io/mask-alignment-demo/works/microscopy-segmentation/) · [训练、权重与 API](research/microscopy-segmentation/) | [三维展台与报告](https://yanpan2003.github.io/mask-alignment-demo/works/protein-state/) · [代码与阈值扫描](research/protein-state-audit/) |

显微分割和下表中的八项技术案例使用合成数据。两项蛋白质工作是公开结构的回顾性验证。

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
| **04 · 合成影像掩膜空间核验** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/mask/) · [代码](mask_alignment.py) · [图](docs/example/shifted.svg) · [JSON](docs/example/result.json) | 生成等面积掩膜，按网格原点差投影，逐像素计算交并比。 | 各 364 像素；偏移 12 px 后交并比由 1.000 降至 0.273。 |
| **05 · 合成生理信号：采样与事件检出** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/pulse/) · [代码](projects/pulse.py) · [图](docs/works/pulse/figure.svg) · [JSON](docs/works/pulse/result.json) | 生成已知峰位的波形，固定峰值规则，在 ±120 ms 内逐一匹配。 | 12 Hz 完整采样平均时点误差 20.5 ms；加入缺失段后漏检 1 次。 |
| **06 · 电容式 MEMS 加速度计建模** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/mems/) · [代码](projects/mems.py) · [图](docs/works/mems/figure.svg) · [JSON](docs/works/mems/result.json) | 差动平行板小信号模型，扫描刚度和间隙，检查单位与缩放。 | 刚度 1 → 16 N/m 时，灵敏度 72.36 → 4.52 fF/g，带宽参考值 260 → 1040 Hz。 |
| **07 · 计算光学：角谱传播** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/optics/) · [代码](projects/optics.py) · [图](docs/works/optics/figure.svg) · [JSON](docs/works/optics/result.json) | 自制相位靶，比较全频谱与限频回传。 | 相位 RMSE 约 0 → 0.143 rad。 |
| **08 · 器件可靠性：循环漂移与瞬时异常** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/reliability/) · [代码](projects/reliability.py) · [图](docs/works/reliability/figure.svg) · [JSON](docs/works/reliability/result.json) | 在通用合成传感器记录中注入滞后、漂移和尖峰，分开诊断。 | 找到两处尖峰；持续跨阈值的首轮为第 15 循环（零起算）。 |
| **09 · 生物数据工程：样本表关联质控** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/biotables/) · [代码](projects/biotables.py) · [图](docs/works/biotables/figure.svg) · [JSON](docs/works/biotables/result.json) | 按主键和批次关联两张合成输入表，保留异常行号及原因。 | 6 条测量，1 条通过，5 条隔离。 |
| **10 · 实验数据质控：空白与技术重复** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/assay/) · [代码](projects/assay.py) · [图](docs/works/assay/figure.svg) · [JSON](docs/works/assay/result.json) | 合成空白校正、超量程核验与技术重复一致性检查，按样本聚合。 | A/B 均值由 0.607/0.560 变为 0.446/0.576，组间排序翻转。 |
| **11 · 统计验证：重复测量的分组泄漏** · [完整报告](https://yanpan2003.github.io/mask-alignment-demo/works/group_split/) · [代码](projects/group_split.py) · [图](docs/works/group_split/figure.svg) · [JSON](docs/works/group_split/result.json) | 固定模型和测试预算，对比逐行随机拆分与按合成对象留出。 | 对象重叠由 69 降为 0，准确率由 100% 变为 60%。 |

掩膜案例只支持同间距、轴对齐网格的整数平移，落在图框外的像素仍计入并集。交互页直接读取生成的 JSON 与 SVG。各案例页面说明检测窗口、模型假设、输入范围或其他适用边界。
