# 合成影像掩膜空间核验

[个人网页与交互演示](https://yanpan2003.github.io/mask-alignment-demo/)

![合成切片、参考坐标网格和两个部分重叠的等面积掩膜](docs/example/shifted.svg)

两个掩膜各有 364 个像素。把待核验网格的原点沿 X 轴移动 9.6 mm，掩膜仍然等面积，但交并比（IoU）从 1.000 降到 0.273。这是从零生成的独立演示，使用二维合成数据，无临床验证。

## 运行

唯一依赖是 **Python 3.10 或以上**。在仓库目录执行：

```bash
python -m unittest discover -s tests -v
python mask_alignment.py --out example-output
python -m http.server 8000 --directory docs
```

前两条命令生成测试结果和示例文件。第三条启动本地网页，在浏览器打开 [本地演示](http://localhost:8000/) 并切换「坐标对齐」和「原点偏移」。

## 示例结果

| 情形 | X 轴偏移 | 参考面积 | 待核验面积 | 交集 / 并集 | IoU |
| --- | ---: | ---: | ---: | ---: | ---: |
| 对齐 | 0 px | 364 px | 364 px | 364 / 364 | 1.000 |
| 偏移 | 12 px | 364 px | 364 px | 156 / 572 | 0.273 |

- [叠加图（对齐）](docs/example/aligned.svg) 和 [叠加图（偏移）](docs/example/shifted.svg) 以相同的参考网格绘制，浅色为参考掩膜，绿色为待核验掩膜。
- [结构化结果](docs/example/result.json) 由 Python 写出，交互页面直接读取这份结果。网页使用的叠加图与交并比由相同的掩膜像素集生成。
- 计算时用两网格的原点差除以像素间距得到平移量。像素间距不同或平移量不是整数时，脚本会报错提示需要重采样。投影落在图框外的像素仍计入并集。演示范围限于同间距、同轴向的二维网格。
