"""Build the public case pages and index from the reproducible results."""
from html import escape
from pathlib import Path
from .export import generate

REPOSITORY = "https://github.com/YanPAN2003/mask-alignment-demo"
ROOT = Path("docs")
CASES = {
    "pulse": ("合成生理信号：采样与事件检出", "信号分析 · 合成波形",
              "采样率降低或片段缺失时，同一峰值规则还找得到已知事件吗？",
              "生成带确定峰位的合成脉搏波和固定波动，以 100 Hz 与 12 Hz 重采样。使用相同的局部峰值规则，在 ±120 ms 窗内做一对一匹配。缺失样本保持空值，计分时照样保留该区间的已知真值。",
              "图中的竖线为已知峰位，绿点表示检出。只在成功匹配的事件上统计时点误差，缺失导致的漏检另计。一般合成脉搏波案例，无人体信号或临床性能验证。"),
    "mems": ("电容式 MEMS 加速度计：灵敏度与带宽约束", "器件建模 · 课程背景下的独立简化模型",
             "更软的弹簧可提高小信号灵敏度，会付出多大的带宽代价？",
             "采用平行板、小位移与准静态弹簧质量模型。每 1 g 的位移为 mg₀/k，差动电容导数为 2ε₀A/d²，固有频率为 √(k/m)/(2π)。参数统一采用 SI，输出转换为 µm/g、fF/g 和 Hz；同时固定刚度扫描间隙。",
             "曲线对比同一器件质量和基准间隙下的弹簧刚度。f₀/5 是为了远离共振采用的演示约束，未模拟阻尼或读出电路，也无样件加工或实测。"),
    "optics": ("计算光学：角谱传播与相位重建误差", "计算光学 · 合成相位靶",
               "已知整个复场时可以逆传播，截去部分空间频率后还能恢复多少细节？",
               "自制相位靶，用离散傅里叶变换传播 180 µm 后反向传播。保留全部载频作为对照，再将空间频率截到 95,000 周期/米。采用圆周相位误差的均方根作为指标。",
               "三张图采用相同相位范围。假设单波长、周期延拓和可用复场，不涉及从强度估计相位或验证光学硬件。"),
    "reliability": ("器件可靠性：循环加载的漂移与瞬时异常", "可靠性 · 合成电阻读数",
                    "加载时电阻的正常变化，会不会被误当成退化？",
                    "生成通用电阻传感器的完整循环记录，分别注入可逆滞后、休止态缓慢漂移和两处瞬时尖峰。用休止点估计跨循环基线，用同载荷上下行差估计滞后，再用同段邻点残差检出尖峰。",
                    "循环以零起算。图展示休止点跨阈值及局部尖峰；同时记录把休止阈值误用到加载数据时的错误。该例无真实器件数据，只比较现象分解。"),
    "biotables": ("生物数据工程：样本表到可追溯质控报告", "数据工程 · 合成登记与测量表",
                  "关联样本和批次时，如何保证重复、无对应记录和单位异常不会静默进入分析？",
                  "生成两张合成输入表。先检查样本主键与测量唯一性，再检查单位、数值和关联完整性。保留源行号与全部异常标签，有异常的测量行进入隔离清单。",
                  "图逐行列出每条记录的去向，JSON 保留输入与诊断。单位异常不自动换算，此处没有生物标志物或真实样本。"),
    "assay": ("实验数据质控：空白与技术重复", "测量质控 · 合成生化读数",
              "超范围与重复不稳定的样本，是否足以改变组间读数排序？",
              "用合成空白的平均值校正读数。对超过校准上限或技术重复变异系数超过 12% 的样本保留审计标签。比较全部样本均值与通过检查的样本均值，技术重复先在样本内聚合。",
              "样本是分析单位。两组的排除原因各自保留；特意构造的小例子展示测量决策带来的敏感性，无真实实验效果结论。"),
    "group_split": ("统计验证：重复测量的分组泄漏", "模型评估 · 合成重复测量",
                    "对来自同一对象的多次测量逐行随机拆分，会不会夸大对新对象的表现？",
                    "生成 100 个对象，每个对象四条近似重测记录。标签与合成指纹独立；固定最近邻分类器、准确率和测试行数，比较按行随机拆分与按对象完全留出。",
                    "分组留出强制测试对象从未进入训练。这是预先构造的身份泄漏机制，数值无外部或临床性能意义。"),
}


def summarize(slug, value):
    if slug == "pulse":
        full, sparse, gap = value["cases"]
        return (f"100 Hz 完整波形命中 {full['matches']} 个事件，平均时点误差为 {full['mean_error_ms']:.1f} ms。"
                f"12 Hz 完整波形仍命中 {sparse['matches']} 个，但误差增至 {sparse['mean_error_ms']:.1f} ms；"
                f"加入缺失段后漏检 {gap['misses']} 个。")
    if slug == "mems":
        first, last = value["stiffness_sweep"][0], value["stiffness_sweep"][-1]
        return (f"刚度从 {first['spring_n_m']} 增至 {last['spring_n_m']} N/m，差动灵敏度从 "
                f"{first['differential_ff_per_g']:.2f} 降至 {last['differential_ff_per_g']:.2f} fF/g，"
                f"带宽参考值从 {first['engineering_bandwidth_hz']:.0f} 升至 {last['engineering_bandwidth_hz']:.0f} Hz。")
    if slug == "optics":
        full, limited = value["cases"]
        return f"完整复场回传的相位误差约为 {full['phase_rmse_rad']:.3f} rad；限制频谱后为 {limited['phase_rmse_rad']:.3f} rad。"
    if slug == "reliability":
        return (f"两处注入的尖峰均被定位。漂移从第 {value['true_drift_start_cycle']} 循环开始，"
                f"连续三轮跨阈值的首轮为 {value['sustained_drift_cycle']}。若把休止阈值用于漂移前加载数据，"
                f"会把 {value['loaded_points_above_rest_threshold']} 个加载点判成异常。")
    if slug == "biotables":
        return f"输入 {value['measurement_rows']} 条测量。{len(value['accepted'])} 条成功关联，{len(value['quarantined'])} 条隔离并保留具体原因。"
    if slug == "assay":
        a,b = value["groups"]["A"],value["groups"]["B"]
        return (f"纳入全部样本时，A 与 B 的均值分别为 {a['raw_group_mean']:.3f} 和 {b['raw_group_mean']:.3f}；"
                f"剔除带异常标签的样本后，均值为 {a['accepted_group_mean']:.3f} 和 {b['accepted_group_mean']:.3f}，排序翻转。")
    row, group = value["row_split"],value["group_split"]
    return (f"逐行随机拆分共享 {row['overlapping_groups']} 个对象，准确率 {row['accuracy']:.0%}；"
            f"按对象留出后重叠为 {group['overlapping_groups']}，准确率 {group['accuracy']:.0%}。"
            f"两种测试集均含 {row['test_rows']} 条记录。")


def shell(title, body, up):
    return f'''<!doctype html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} · 潘彦</title>
<link rel="stylesheet" href="{up}style.css">
</head>
<body>
<a class="skip" href="#main">跳至正文</a>
<header class="mast wrap">
 <a class="wordmark" href="{up}">潘彦 <span>YAN PAN</span></a>
 <nav aria-label="主导航"><a href="{up}">主页</a><a href="{up}works/">作品索引</a><a href="{up}resume.html">中文简历</a></nav>
</header>
<main class="wrap" id="main">{body}
</main>
<footer class="wrap foot"><span>潘彦 · 生物医学工程</span><a href="{REPOSITORY}">GitHub 作品总入口 ↗</a></footer>
</body>
</html>
'''


def write(path, content):
    path.write_bytes(content.encode())


def main():
    index = [("合成影像掩膜空间核验","影像质控 · 交互演示","../#case",
              "等面积的掩膜如何因坐标偏移而只部分重叠。")]
    for slug,(title,category,question,method,boundary) in CASES.items():
        directory = ROOT / "works" / slug
        result = generate(slug,directory)
        summary = summarize(slug,result)
        body = f'''<article class="work-article">
 <header class="work-heading"><p class="eyebrow">{category}</p><h1>{title}</h1></header>
 <section class="work-section"><h2>问题</h2><p>{question}</p></section>
 <section class="work-section"><h2>检查</h2><p>{method}</p></section>
 <figure class="work-figure"><img src="figure.svg" alt="{escape(summary)}"><figcaption>{boundary} <a href="figure.svg">查看原图 ↗</a></figcaption></figure>
 <section class="work-section"><h2>结果</h2><div><p>{summary}</p>
 <p class="work-links"><a href="result.json">示例数据与输出</a><a href="{REPOSITORY}/blob/main/projects/{slug}.py">Python 源码</a><a href="{REPOSITORY}/blob/main/README.md">复跑命令与测试</a></p>
 </div></section>
</article>'''
        write(directory / "index.html", shell(title,body,"../../"))
        index.append((title,category,slug+"/",question))
    items = "".join(
        f'<li><p class="eyebrow">{category}</p><div><h2><a href="{href}">{title} <span aria-hidden="true">↗</span></a></h2><p>{description}</p></div></li>'
        for title,category,href,description in index)
    write(ROOT / "works" / "index.html",shell("作品索引",
          f'<section class="work-index"><header class="work-heading"><h1>作品索引</h1><p>八项可复跑的技术演示，附代码、示例结果与测试。</p></header><ol class="work-list">{items}</ol></section>',
          "../"))


if __name__ == "__main__":
    main()
