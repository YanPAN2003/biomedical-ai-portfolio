# 合成显微图像分割：训练、分布偏移评估与本地部署

[公开报告与失败样例](https://yanpan2003.github.io/mask-alignment-demo/works/microscopy-segmentation/)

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

网页可用 `python build_page.py --out ../../docs/works/microscopy-segmentation` 从已提交结果重建。若使用新复跑的目录，把第二种子的 `summary.csv` 复制为主结果目录的 `second_seed.csv`，再以 `--results` 指向该目录。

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
