# 显微影像分割、失效检测与 CPU 部署

[公开报告与交互证据](https://yanpan2003.github.io/biomedical-ai-portfolio/works/microscopy-segmentation/) · [预设评测协议](SHIFT_PROTOCOL.md)

## 外部域核查

新增 [BBBC039 外部迁移报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/microscopy-segmentation/external/)。使用全部 50 个官方荧光图像测试视野，冻结合成训练权重和阈值，比较两种原图切块尺度，按来源孔板重抽样估计配对区间。报告公开逐视野分数、预先确定的失败图像选择规则和输入哈希。[协议与复跑](EXTERNAL_PROTOCOL.md)

在原有 72 个组合退化合成视野中，DINOv2 与 Tiny U-Net 的平均 Dice 差为 +0.011，按视野配对的 95% 区间为 [−0.019, +0.037]。在同一批 216 个小目标上，覆盖数分别为 39 与 116。这两项指标说明选择模型时应同时检查目标尺度和错误代价。

外部测试的 192 像素切块下，OpenCV、Tiny U-Net、冻结 DINOv2 的平均 Dice 分别为 0.893、0.920、0.858。改用预先设定的 320 像素切块后，分别为 0.888、0.854、0.748。结果支持报告预处理敏感性，适用范围为固定模型和这一公开测试集的前景分割。

## 升级版复跑

在本目录使用 Python 3.12。在 Windows PowerShell 先运行 `.venv\Scripts\Activate.ps1`，在 Bash 先运行 `source .venv/bin/activate`。下列命令使用固定的训练配置，预训练权重首次运行需要联网下载，之后复用缓存。

```sh
python -m venv .venv
# 按上文激活环境
python -m pip install "torch==2.7.1+cpu" --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements-shift.txt
python -m unittest -v
python shift_benchmark.py --out rerun/shift
python shift_deploy.py --out rerun/shift
cd ../..
python -m projects.microscopy_geometry research/microscopy-segmentation/rerun/shift/combined_holdout_examples.npz research/microscopy-segmentation/rerun/shift/geometry.json
cd research/microscopy-segmentation
python build_shift_page.py --results rerun/shift --out ../../docs/works/microscopy-segmentation
```

`shift_benchmark.py` 固定使用 Meta 的 [DINOv2-S/14 权重](https://huggingface.co/facebook/dinov2-small/tree/ed25f3a31f01632728cabb09d1542f84ab7b0056)，许可证为 Apache-2.0。模型通过 SafeTensors 加载。手动下载同一快照的 `model.safetensors` 和 `config.json` 时，可用 `--checkpoint` 指定该目录。

预期输出包括 `report.json`、两种条件的逐组 CSV、按规则选择的失败案例 NPZ、两组训练权重、`tiny_unet.onnx`、`deployment.json` 和 `geometry.json`。两个终测条件各 72 个视野。部署脚本验证 144 张图像的最大概率差不高于 0.0001，并记录掩膜变化、延迟和 RSS。主图、交互图例和用于核对复跑的原始测量见 [报告页](../../docs/works/microscopy-segmentation/)。

冻结运行的组合退化结果为 OpenCV 0.498、Tiny U-Net 0.733、冻结 DINOv2 加轻量头 0.745（逐图平均 Dice）。小目标共 216 个，依次覆盖 191、116 和 39 个。OpenCV 的前景精确率为 33.3%，因此其较高的覆盖率伴随明显误检。校准目标为送审 20% 时，留出退化让 Tiny U-Net 的两种评分都送审全部 72 张图。DINOv2 使用翻转一致性会送审 55 张，覆盖全部 14 个严重失效视野。部署耗时和内存取决于机器。固定环境复跑应得到接近的评测指标和通过概率一致性门槛的 FP32 结果。

## 第一版训练与服务

第一版的训练数据、训练日志和本地 FastAPI 接口可独立复跑。它使用另一套合成对象与扰动方案，数值和升级版须分别解读。可直接查看 [第一版报告](https://yanpan2003.github.io/biomedical-ai-portfolio/works/microscopy-segmentation/initial-study.html)。

## 任务设计

同一个显微视野如果遇到重度模糊、高噪声或二者叠加，原本可用的掩膜算法会怎样退化？用新生成的 64×64 视野比较轻量 U-Net 和经验证集调参的 OpenCV Otsu 基线。训练为从零初始化的真实 PyTorch 过程，测试仅代表本合成生成器及设定范围。

| 阶段 | 对象编号 | 用途 |
| --- | --- | --- |
| 训练 | 0–359 | 360 个不同对象布局，使用轻到中度扰动 |
| 验证 | 1000–1071 | 72 个对象布局，各有常规与轻到中度扰动两种读图条件 |
| 测试 | 2000–2079 | 80 个独立对象布局，每个布局在四种条件中重复渲染 |

- 同一对象的多种图像共享目标掩膜，各种渲染都留在同一个数据分组。训练、验证、测试对象编号互斥。
- OpenCV 基线在验证集的 8 组候选中选择高斯平滑、局部背景校正和开闭运算设置。U-Net 在同一验证集选择 checkpoint 和二值化阈值。测试不参与模型选择。
- 重度模糊 σ=2.20 px，高噪声标准差 0.125（强度按 0–1），联合条件另压低对比度至 0.70。二者超出训练扰动范围。每种条件以 80 个对象为单位对 U-Net 与 Otsu 的 Dice 差做配对 bootstrap（1500 次）。95% 区间描述当前生成器下的测试组抽样变化。
- 第二次固定训练种子用于点估计复核。每个条件展示该条件下 U-Net Dice 最低的组，避免只选看起来好看的图。

## 复跑与本地服务

使用 **Python 3.12**。在本目录执行：

```sh
python -m venv .venv
# 激活环境，或直接使用其 Python
python -m pip install "torch==2.7.1+cpu" --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements.txt
python -m unittest -v
python train.py --out rerun/seed42 --epochs 12 --seed 42 --threads 4
python train.py --out rerun/seed73 --epochs 12 --seed 73 --threads 4
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

另开终端，在同一目录运行 `python example_request.py`，可看到已部署的公开权重对一张合成测试图的预测摘要。端点接受恰好 4096 个 0–255 的整数，返回 64×64 掩膜。HTTP 测试核对输入验证与直接推理的一致性。GitHub Pages 上的案例为冻结的评估输出，可切换查看。

网页可用 `python build_page.py --out rerun/initial-study-site` 从已提交结果重建。若使用新复跑的目录，把第二种子的 `summary.csv` 复制为主结果目录的 `second_seed.csv`，再以 `--results` 指向该目录。

## 实测结论

| 测试条件 | OpenCV Otsu Dice | U-Net Dice（主种子） | U-Net Dice（复核种子） |
| --- | ---: | ---: | ---: |
| 常规 | 0.930 | 0.989 | 0.988 |
| 重度模糊 | 0.898 | 0.927 | 0.926 |
| 高噪声 | 0.910 | 0.951 | 0.953 |
| 联合退化 | 0.624 | 0.699 | 0.765 |

联合退化下，主模型平均领先基线 0.075 Dice，配对 bootstrap 95% 区间为 [0.041, 0.108]。80 个视野中仍有 37 个低于 0.70，30 个落后于基线。第二种子保留改善方向，退化幅度有所不同。仅用常规测试或平均分会掩盖这类失败。

## 结果文件

- [运行参数、checkpoint 信息与 CPU 延迟](results/run.json)
- [按成像条件的比较和置信区间](results/summary.csv)
- [逐组配对结果](results/paired_test.csv)
- [训练和验证曲线数据](results/training.csv)
- [第二个训练种子的按条件表现](results/second_seed.csv)
- [小型 U-Net 权重](results/tiny_unet.pt)

公开包不需要下载实验样本，图像和掩膜都能由代码重建。延迟由单图、固定线程的本机 CPU 测量，排除加载、HTTP 与网络。参考 [PyTorch 官方安装说明](https://pytorch.org/get-started/locally/)和 [OpenCV 阈值文档](https://docs.opencv.org/4.x/d7/d4d/tutorial_py_thresholding.html)。
