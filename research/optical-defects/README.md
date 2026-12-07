# 合成光学缺陷检测与定位

对照 OpenCV 局部背景校正与轻量 CNN。校准目标为正常图误报率 5%，终测包含常规图与按生成条件独立留出的方向性失焦、非均匀照明与传感器漂移。保留真实误报与定位失败。此案例复用 [计算光学](../../docs/works/optics/) 和 [器件漂移](../../docs/works/reliability/) 中分开核对光学模型和条件偏移的思想，数据与误差生成独立。完整选型与补充实验见 [预设协议](PROTOCOL.md)。

## 干净克隆复跑

Python 3.12 CPU 环境。在此目录执行：

```sh
python -m pip install "torch==2.7.1+cpu" --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements.txt
python -m unittest -v
python benchmark.py --out rerun
python build_page.py --results rerun --out ../../docs/works/optical-defects
```

预期 `report.json` 有两套 5% 目标误报门槛、每个配对场景的检出和定位指标、三条整图延迟。 `cases.csv` 含 800 条逐图方法读数。另输出模型权重、ONNX 模型和失败图所用的数组。测试抓取分组重叠、正常校准被异常污染，以及报警但峰值远离缺陷的误判。

## 实测结论

保留开发条件的门槛时，两种方法在漂移下都误报 100 / 100。用独立的 80 张漂移正常图重校准后，OpenCV 与 CNN 误报降至 10 / 100 和 9 / 100，缺陷检出分别为 66 / 100 和 65 / 100。3 px 内有效定位分别为 53 / 100 和 52 / 100，小缺陷分别为 21 / 50 和 20 / 50。这个数据生成器下，轻量模型没有超过 OpenCV 基线。400 张完整图上的 PyTorch 和 ONNX 报警决策一致，耗时依赖本地硬件。未使用真实设备样本。
