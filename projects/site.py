"""Build the public case pages and index from the reproducible results."""
import csv
import json
from html import escape
from .evidence import NOTES, comparison, trace_notes
from .reliability import demo_data as reliability_demo_data, threshold_detail
from .pulse import demo_data as pulse_demo_data
from .optics import demo_data as optics_demo_data
from .group_split import demo_data as split_demo_data
from .assay import demo_data as assay_demo_data
from pathlib import Path
from .export import generate
from .portfolio_index import render_index

REPOSITORY = "https://github.com/YanPAN2003/biomedical-ai-portfolio"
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


def shell(title, body, up, scripts=""):
    return f'''<!doctype html>
<html lang="zh-Hans">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} · 潘彦</title><link rel="stylesheet" href="{up}locale.css"><script src="{up}locale.js" defer></script>
<link rel="stylesheet" href="{up}style.css">{scripts}
</head>
<body>
<a class="skip" href="#main">跳至正文</a>
<header class="mast wrap">
 <a class="wordmark" href="{up}">潘彦 <span>YAN PAN</span></a>
 <nav aria-label="主导航"><a href="{up}">主页</a><a href="{up}works/">作品索引</a><a href="{up}#background">研究背景</a></nav>
</header>
<main class="wrap" id="main">{body}
</main>
<footer class="wrap foot"><span>潘彦 · 生物医学工程</span><a href="{REPOSITORY}">GitHub 作品总入口 ↗</a></footer>
</body>
</html>
'''


def write(path, content):
    path.write_bytes(content.encode())


def table(columns, rows):
    header = "".join(f"<th scope='col'>{escape(str(item))}</th>" for item in columns)
    body = "".join("<tr>" + "".join(f"<td>{escape(str(item))}</td>" for item in row) + "</tr>" for row in rows)
    return (f'<div class="table-scroll" tabindex="0" role="region" aria-label="案例核对记录">'
            f'<table><thead><tr>{header}</tr></thead><tbody>{body}</tbody></table></div>')


TESTS = {
    "mask": ("test_mask_alignment.py", "GeometryTests"),
    "pulse": ("test_pulse_mems.py", "PulseTests"),
    "mems": ("test_pulse_mems.py", "MemsTests"),
    "optics": ("test_additional_cases.py", "OpticsTests"),
    "reliability": ("test_additional_cases.py", "ReliabilityTests"),
    "biotables": ("test_additional_cases.py", "TablesTests"),
    "assay": ("test_additional_cases.py", "AssayTests"),
    "group_split": ("test_additional_cases.py", "GroupSplitTests"),
}


def pulse_demo(value):
    payload = json.dumps(pulse_demo_data(value), separators=(",", ":"))
    return f'''<section class="pulse-demo" id="sampling-demo" aria-labelledby="sampling-title">
<h2 id="sampling-title">同一个脉冲，三种采样结果</h2>
<p>切换采样条件，观察 2.21 秒附近的峰值如何推迟，又如何在缺段时消失。</p>
<div class="pulse-controls" role="group" aria-label="采样条件">
<button type="button" data-pulse-case="0" aria-pressed="true">100 Hz 完整</button>
<button type="button" data-pulse-case="1" aria-pressed="false">12 Hz 完整</button>
<button type="button" data-pulse-case="2" aria-pressed="false">12 Hz 缺段</button>
<button type="button" id="pulse-full" aria-pressed="false">查看整段波形</button>
</div>
<div class="pulse-layout">
<figure><canvas id="pulse-chart" role="img" aria-label="合成脉冲的采样波形、参考峰位和检出时点"></canvas>
<figcaption><span>参考峰位</span><span>检出时点</span><span>缺失区间</span></figcaption></figure>
<dl class="pulse-readout" aria-live="polite"><div><dt>2.21 秒事件</dt><dd id="pulse-event">2.210 s</dd></div>
<div><dt>整段命中</dt><dd id="pulse-count">7/7</dd></div>
<div><dt>匹配事件平均时点误差</dt><dd id="pulse-error">0.0 ms</dd></div></dl>
</div><p class="pulse-note">漏掉的事件不计入平均时点误差，请和命中数一起看。</p>
<noscript><p><a href="#figure">查看静态波形图</a></p></noscript>
<script id="pulse-data" type="application/json">{payload}</script>
</section>'''


def mems_demo(value):
    baseline = next(row for row in value["stiffness_sweep"] if row["spring_n_m"] == 4)
    return f'''<section class="mems-demo" id="design-demo" aria-labelledby="mems-title">
<h2 id="mems-title">调一项设计参数，看三个输出</h2>
<p>在 1 g 的同一输入下，对照灵敏度、固有频率和位移。基准为 4 N/m、3 µm。</p>
<div class="mems-controls" role="group" aria-label="器件设计条件">
<button type="button" data-mems-mode="spring" aria-pressed="true">改变弹簧刚度</button>
<button type="button" data-mems-mode="gap" aria-pressed="false">改变电极间隙</button>
<label for="mems-setting"><span id="mems-setting-label">弹簧刚度</span> <select id="mems-setting" disabled><option>4 N/m</option></select></label>
</div>
<div class="mems-layout">
<div class="mems-device"><div class="mems-schematic" id="mems-schematic" aria-hidden="true">
<div class="mems-electrode left"></div><div class="mems-electrode right"></div><div class="mems-mass"></div>
<div class="mems-reference"></div></div>
<p><span>固定电极</span><span>可动质量块</span><span>零位参考</span></p>
<small>结构示意，位移放大显示。</small></div>
<div class="mems-readout" aria-live="polite">
<p id="mems-config">固定间隙 <b>3 µm</b></p>
<table><thead><tr><th scope="col">模型输出</th><th scope="col">基准</th><th scope="col">当前设计</th></tr></thead>
<tbody><tr><th scope="row">差动灵敏度 <small>fF/g</small></th><td>{baseline["differential_ff_per_g"]:.2f}</td><td id="mems-sensitivity">{baseline["differential_ff_per_g"]:.2f}</td></tr>
<tr><th scope="row">固有频率 <small>Hz</small></th><td>{baseline["frequency_hz"]:.0f}</td><td id="mems-frequency">{baseline["frequency_hz"]:.0f}</td></tr>
<tr><th scope="row">位移 <small>µm/g</small></th><td>{baseline["displacement_um_per_g"]:.3f}</td><td id="mems-motion">{baseline["displacement_um_per_g"]:.3f}</td></tr></tbody></table>
<p class="mems-note">课程背景下的简化力学与电容模型。</p>
</div></div>
</section>'''


def reliability_demo(value):
    data = reliability_demo_data(value)
    first = value["sustained_drift_cycle"]
    confirmed = data["confirmation"]
    spike = value["impulses"][0][0]
    payload = json.dumps(data, separators=(",", ":"))
    return f'''<section class="reliability-demo" id="cycle-demo" aria-labelledby="cycle-title">
<h2 id="cycle-title">一次越界，还是持续漂移？</h2>
<p>逐轮检查卸载后的残余电阻。加载中的单次尖峰单独标记。</p>
<div class="cycle-controls">
<label for="cycle-slider">循环编号 <input type="range" id="cycle-slider" min="0" max="{len(data["rest"])-1}" value="{first}"></label>
<output id="cycle-number" for="cycle-slider">{first}</output>
<div class="cycle-jumps" role="group" aria-label="跳转到关键循环">
<button type="button" data-cycle="{spike}">瞬时尖峰</button><button type="button" data-cycle="{first}">首次越界</button><button type="button" data-cycle="{confirmed}">确认漂移</button>
</div></div>
<div class="cycle-charts">
<figure><figcaption id="cycle-rest-title">跨循环卸载残差（Ω）</figcaption><canvas id="cycle-rest" role="img" aria-labelledby="cycle-rest-title"></canvas></figure>
<figure><figcaption id="cycle-load-title">所选循环的加载与卸载读数（Ω）</figcaption><canvas id="cycle-load" role="img" aria-labelledby="cycle-load-title"></canvas></figure>
</div><dl class="cycle-readout" aria-live="polite">
<div><dt>当前卸载残差</dt><dd id="cycle-error">{data["rest"][first]:.3f} Ω</dd></div>
<div><dt>连续越界 / 确认所需</dt><dd id="cycle-run">1 / {data["required"]}</dd></div>
<div><dt>漂移判定</dt><dd id="cycle-status">等待确认</dd></div>
</dl>
<p class="cycle-note">橙线是 0.20 Ω 的卸载阈值。连续三轮越界才确认漂移。橙点标记瞬时尖峰。</p>
<script id="cycle-data" type="application/json">{payload}</script>
</section>'''


def optics_demo(value):
    demo = optics_demo_data(value)
    payload = json.dumps(demo, separators=(",", ":"))
    return f'''<section class="optics-demo" id="phase-demo" aria-labelledby="phase-title">
<h2 id="phase-title">焦平面偏了，重建哪里变了？</h2>
<p>从同一个合成复光场重建相位。切换回传距离，或在正确距离下限制空间频谱。</p>
<div class="optics-controls"><label for="optics-choice">重建条件 <select id="optics-choice">
<option value="140">140 µm</option><option value="160">160 µm</option><option value="180">180 µm</option>
<option value="200">200 µm</option><option value="220" selected>220 µm</option><option value="limited">180 µm · 限制频谱</option>
</select></label><button type="button" id="optics-reference">恢复正确距离</button></div>
<div class="optics-panels">
<figure><canvas id="optics-target" role="img" aria-labelledby="optics-target-title" width="24" height="24"></canvas><figcaption id="optics-target-title">参考相位</figcaption></figure>
<figure><canvas id="optics-recovered" role="img" aria-labelledby="optics-recovered-title" width="24" height="24"></canvas><figcaption id="optics-recovered-title">重建相位</figcaption></figure>
<figure><canvas id="optics-error" role="img" aria-labelledby="optics-error-title" width="24" height="24"></canvas><figcaption id="optics-error-title">逐像素相位误差</figcaption></figure>
</div>
<div class="optics-results">
<div class="optics-scale" aria-label="共用色标，从负一到正一弧度"><span>−1 rad</span><span>0</span><span>+1 rad</span></div>
<p>相位 RMSE <output id="optics-rmse" aria-live="polite">{demo["cases"]["220"]["rmse"]:.4f} rad</output></p>
</div>
<p class="optics-note">三图共用色标。比较距离偏差时，已补偿传播路径带来的均匀相位偏移。</p>
<noscript><a href="#figure">查看静态相位图</a></noscript>
<script id="optics-data" type="application/json">{payload}</script>
</section>'''


def split_demo(value):
    payload = json.dumps(split_demo_data(value), separators=(",", ":"))
    return f'''<section class="split-demo" id="split-demo" aria-labelledby="split-title">
<h2 id="split-title">100% 准确率，模型见过这些对象吗？</h2>
<p>每格一个合成对象、四条重复记录。切换划分方式，再点选一格查看每条记录去了哪里。</p>
<div class="split-controls" role="group" aria-label="数据划分方式">
<button type="button" data-split="row_split" aria-pressed="true">逐行随机划分</button>
<button type="button" data-split="group_split" aria-pressed="false">按对象留出</button>
</div>
<div class="split-layout">
<div class="split-visual"><canvas id="split-grid" role="img" aria-label="一百个对象在训练集与测试集中的分布"></canvas>
<ul class="split-key"><li>训练记录</li><li>测试记录</li><li>同时进入两组的对象</li></ul></div>
<div class="split-details">
<dl class="split-stats" aria-live="polite"><div><dt>两组共享对象</dt><dd id="split-overlap">69</dd></div><div><dt>测试准确率</dt><dd id="split-accuracy">100%</dd></div></dl>
<label for="split-subject">查看对象 <select id="split-subject"></select></label>
<ol id="split-records" aria-live="polite"></ol>
</div></div>
<p class="split-note">两种划分均测试 100 条记录。对象标签随机生成，案例用来演示身份泄漏。</p>
<script id="split-data" type="application/json">{payload}</script>
</section>'''


def trace_demo(value):
    payload = json.dumps(value, separators=(",", ":"))
    accepted = {row["source_row"] for row in value["accepted"]}
    choices = "".join(
        f'<button type="button" data-trace-row="{i}" data-state="{"linked" if i in accepted else "held"}"'
        f' aria-pressed="{str(i==2).lower()}"><small>{i:02}</small> {escape(row["sample"])}</button>'
        for i, row in enumerate(value["input_measurements"], 1)
    )
    return f'''<section class="trace-demo" id="trace-demo" aria-labelledby="trace-title">
<h2 id="trace-title">这条测量记录可以入库吗？</h2>
<p>选择一条合成记录，沿着样本登记表查看关联、隔离理由与输出去向。</p>
<div class="trace-rows" role="group" aria-label="选择测量记录">{choices}</div>
<div class="trace-flow">
<article><h3>原始测量记录</h3><p id="trace-source"></p><p id="trace-value"></p></article>
<article><h3>样本与批次登记</h3><p id="trace-match"></p><p id="trace-batch"></p></article>
<article id="trace-outcome" aria-live="polite"><h3>质控判定</h3><strong id="trace-state"></strong><p id="trace-reason"></p></article>
</div>
<div id="trace-related" hidden><span>同一编号的另一条记录</span> <button type="button" id="trace-other"></button></div>
<p class="trace-foot">6 条输入中，1 条入库，5 条隔离。原始值和行号均可追溯。</p>
<noscript><a href="#results">查看静态核对记录</a></noscript>
<script id="trace-join-data" type="application/json">{payload}</script>
</section>'''


def assay_demo(value):
    payload = json.dumps(assay_demo_data(value), separators=(",", ":"))
    choices = "".join(f'<button type="button" data-assay-sample="{row["sample"]}" '
                      f'aria-pressed="{str(row["sample"]=="A3").lower()}">{row["sample"]}</button>'
                      for row in value["audit"])
    return f'''<section class="assay-demo" id="assay-demo" aria-labelledby="assay-demo-title">
<h2 id="assay-demo-title">哪组读数更高？先看哪些样本进了汇总</h2>
<p>两个汇总都扣除同一空白。切换质控筛查，再点一个样本查看两次原始读数。</p>
<div class="assay-mode" role="group" aria-label="汇总方式">
<button type="button" data-assay-mode="all" aria-pressed="true">全部样本</button>
<button type="button" data-assay-mode="qc" aria-pressed="false">仅通过质控</button>
</div>
<div class="assay-demo-layout"><div class="assay-aggregate">
<h3>扣除空白后的组均值</h3>
<div class="assay-bar" id="assay-a"><span>A</span><div><i></i></div><output id="assay-a-mean"></output></div>
<div class="assay-bar" id="assay-b"><span>B</span><div><i></i></div><output id="assay-b-mean"></output></div>
<p class="assay-scale">0 <span>0.70 a.u.</span></p>
<p id="assay-order" role="status"></p></div>
<div class="assay-inspector"><h3>样本复核</h3>
<div class="assay-samples" role="group" aria-label="选择样本">{choices}</div>
<dl><div><dt>两次原始读数</dt><dd id="assay-readings"></dd></div>
<div><dt>重复变异 CV</dt><dd id="assay-cv"></dd></div>
<div><dt>筛查结果</dt><dd id="assay-reason"></dd></div></dl>
<p id="assay-membership" role="status"></p>
</div></div>
<p class="assay-demo-note">合成读数。A、B 各 3 个样本，筛查后每组保留 2 个。</p>
<noscript><a href="#results">查看静态核对记录</a></noscript>
<script id="assay-demo-data" type="application/json">{payload}</script>
</section>'''


def publish_case(slug, number, settings, value, directory):
    title, category, question, method, boundary = settings
    if slug == "mask":
        summary = "参考与待核验掩膜均包含 364 个像素。平移 12 个像素后，IoU 由 1.000 降至 0.273。"
        image = "../../example/shifted.svg"
        plot = f'''<div class="evidence-pair">
         <figure><img src="../../example/aligned.svg" alt="对齐时参考掩膜与待核验掩膜完全重叠"><figcaption>A　坐标对齐</figcaption></figure>
         <figure><img src="{image}" alt="偏移时两掩膜部分重叠"><figcaption>B　原点偏移 12 px</figcaption></figure>
        </div><p class="figure-note">{boundary}</p>'''
        plot += '''
<section id="interactive-mask" class="case" data-case-root="../../example/" aria-labelledby="case-title">
        <div class="case-intro">
            <div><p class="eyebrow">独立合成演示</p><h2 id="case-title">面积相同，<br>位置呢？</h2></div>
            <div class="case-question"><h3>问题</h3><p>两个掩膜各有相同数量的像素。如果原点不同，只比较面积就会错过空间偏移。切换下面两个状态，比较叠加图与交并比。</p></div>
        </div>

        <div class="experiment">
            <figure class="check-figure">
                <img id="overlay" src="../../example/shifted.svg" alt="参考与待核验掩膜部分重叠" width="760" height="596">
                <figcaption class="figure-key"><i class="key reference"></i>参考掩膜 <i class="key mask"></i>待核验掩膜</figcaption>
            </figure>
            <div class="experiment-copy">
                <h3>检查</h3>
                <div class="case-buttons" role="group" aria-label="掩膜状态">
                    <button type="button" data-case="aligned" aria-pressed="false" disabled>坐标对齐</button>
                    <button type="button" data-case="shifted" aria-pressed="true" disabled>原点偏移</button>
                </div>
                <p>将掩膜投影到参考网格。像素间距为 <strong id="spacing">—</strong>，此时原点沿 X 轴偏移 <strong id="offset">—</strong>。</p>
                <h3 class="result-heading">结果</h3>
                <div id="case-results" aria-live="polite" aria-atomic="true">
                    <p class="metric"><span id="iou">—</span><span>交并比 IoU</span></p>
                    <p id="area">正在读取示例结果。</p>
                </div>
                <p class="caveat">合成数据。演示仅涵盖同间距、轴对齐网格的整数平移。</p>
            </div>
        </div>
    </section>
'''
        code_file = "mask_alignment.py"
        command = "python mask_alignment.py --out example-output/mask"
        json_url = "../../example/result.json"
    else:
        summary = summarize(slug, value)
        image = "figure.svg"
        plot = f'''<figure class="work-figure"><a href="{image}"><img src="{image}" alt="{escape(summary)}"></a>
          <figcaption>{boundary} <a href="{image}">查看原图 ↗</a></figcaption></figure>'''
        code_file = f"projects/{slug}.py"
        command = f"python -m projects.export {slug} --out example-output/{slug}"
        json_url = "result.json"
    if slug == "reliability":
        write(directory/"threshold-detail.svg",threshold_detail(value))
        plot += """<figure class="work-figure work-detail"><a href="threshold-detail.svg">
          <img src="threshold-detail.svg" alt="第 14 轮残差 0.195 欧姆，第 15、16、17 轮连续超过阈值"></a>
          <figcaption>阈值附近的逐轮放大图。第 15 轮首次超过 0.20 Ω，第 17 轮才满足连续三轮的判定条件。</figcaption></figure>"""
    columns,rows = comparison(slug,value)
    with (directory/"evidence.csv").open("w",encoding="utf-8",newline="") as output:
        writer = csv.writer(output,lineterminator="\n")
        writer.writerow(columns)
        writer.writerows(rows)
    input_note, check_note, limitations = NOTES[slug]
    test_file, test_class = TESTS[slug]
    test_command = f"python -m unittest discover -s tests -k {test_class} -v"
    demos = {"pulse": pulse_demo, "mems": mems_demo, "reliability": reliability_demo, "optics": optics_demo, "group_split": split_demo, "biotables": trace_demo, "assay": assay_demo}
    demo = "\n " + demos[slug](value) if slug in demos else ""
    body = f'''<article class="work-article">
 <header class="work-heading report-heading"><p class="eyebrow">{number:02} / {category}</p><h1>{title}</h1><p class="abstract">{summary}</p></header>{demo}
 <div class="report-layout">
  <aside class="report-nav"><nav aria-label="报告目录">
   <a href="#question">问题与输入</a><a href="#protocol">检查方法</a><a href="#figure">图形证据</a>
   <a href="#results">结果与核对记录</a><a href="#limits">误判与边界</a><a href="#reproduce">复跑</a>
  </nav></aside>
  <div class="report-body">
   <section class="report-section" id="question"><h2>问题与输入</h2><p class="question">{question}</p><p>{input_note}</p></section>
   <section class="report-section" id="protocol"><h2>检查方法</h2><p>{method}</p><p>{check_note}</p></section>
   <section class="report-section" id="figure"><h2>图形证据</h2>{plot}</section>
   <section class="report-section" id="results"><h2>结果与核对记录</h2><p>{trace_notes(slug,value)}</p>{table(columns,rows)}
    <p class="work-links"><a href="evidence.csv" download>下载核对表 CSV</a><a href="{json_url}">完整 JSON</a></p></section>
   <section class="report-section" id="limits"><h2>误判与边界</h2><p>{limitations}</p></section>
   <section class="report-section" id="reproduce"><h2>复跑</h2><p>从 GitHub 克隆仓库，在根目录用 Python 3.10 或以上执行。</p>
    <pre><code>{escape(command)}\n{escape(test_command)}</code></pre>
    <p class="work-links"><a href="{REPOSITORY}/blob/main/{code_file}">实现源码</a><a href="{REPOSITORY}/blob/main/tests/{test_file}">测试断言</a></p></section>
  </div>
 </div>
</article>'''
    scripts = '<script src="../../site.js" defer></script>' if slug == "mask" else ""
    if slug in demos:
        scripts = f'<link rel="stylesheet" href="../../{slug}-demo.css"><script src="../../{slug}-demo.js" defer></script>'
    write(directory/"index.html",shell(title,body,"../../",scripts))
    return title,category,f"{slug}/",question,summary,image.replace("../../","../") if slug=="mask" else f"{slug}/{image}"


def main():
    mask_data = json.loads((ROOT/"example"/"result.json").read_text(encoding="utf-8"))
    mask_settings = ("合成影像掩膜空间核验","影像质控 · 交互演示",
                     "等面积的掩膜如何因坐标偏移而只部分重叠？",
                     "合成一个固定形状，在相同网格间距下只改变 X 原点。对齐与偏移两种状态共用同一套计数与画图程序。",
                     "浅色为参考掩膜，绿色为待核验掩膜。所有影像与坐标为合成数据。")
    mask_dir=ROOT/"works"/"mask"
    mask_dir.mkdir(parents=True,exist_ok=True)
    segmentation = json.loads((ROOT/"works/microscopy-segmentation/shift-results.json").read_text(encoding="utf-8"))
    combined = segmentation["views"]["combined_holdout"]["metrics"]
    index=[
        ("荧光蛋白三维结构的多参考验证", "计算生物 · 公开结构多参考验收", "protein-validation/",
         "换用不同研究的参考结构，局部误差标记和构象判定能否保持一致？",
         "四个独立研究中的 14 条晶体链，外加三个整组留出的构象折。三维对照与逐残基残差联动。",
         "protein-validation/reference-evidence.png"),
        ("显微影像分割、失效检测与 CPU 部署", "图像算法 · 迁移学习与推理部署", "microscopy-segmentation/",
         "在失焦、条纹和信号相关噪声下，模型能否保住小目标并识别严重失效？",
         f"组合退化 Dice 接近。Tiny U-Net 覆盖 {combined['tiny_unet']['small_recovered']} 个小目标，冻结 DINOv2 覆盖 {combined['frozen_dino']['small_recovered']} 个。附失效复核与 ONNX 验收。",
         "microscopy-segmentation/shift-evidence.png"),
    ]
    qc_file = ROOT/"works/qc-agent/results.json"
    if qc_file.exists():
        metrics = json.loads(qc_file.read_text(encoding="utf-8"))
        rules, agent = metrics["rules"], metrics["agent"]
        index.append(("可审计科研质控 Agent", "AI Agent · MCP 与证据追溯", "qc-agent/",
                      "模型能否跑完检查，并引用可追回的真实工具证据？",
                      f"固定规则检出 {rules['true_positive']}/{rules['expected']} 项异常，模型多次运行共检出 {agent['true_positive']}/{agent['expected']} 项。可回放真实工具轨迹。",
                      "qc-agent/audit-evidence.png"))
    index.append(publish_case("mask",len(index)+1,mask_settings,mask_data,mask_dir))
    for slug,settings in CASES.items():
        directory=ROOT/"works"/slug
        index.append(publish_case(slug,len(index)+1,settings,generate(slug,directory),directory))
    optics = json.loads((ROOT/"works/optical-defects/report.json").read_text(encoding="utf-8"))
    external = ROOT/"works/microscopy-segmentation/external/report.json"
    transfer = None
    if external.exists():
        transfer = json.loads(external.read_text(encoding="utf-8"))
        index.append(("BBBC039 外部显微迁移复核", "医学图像算法 · 公开荧光图像", "microscopy-segmentation/external/",
                      "合成训练的模型能直接迁移到真实荧光视野吗？",
                      f"用同一官方测试集的 {transfer['n']} 个视野比较冻结流程，附两种切块尺度、按孔板配对区间与失效图。",
                      "microscopy-segmentation/external/field-dice.png"))
    opencv, cnn = (optics["shift_validation"][key] for key in ("opencv", "light_cnn"))
    index.append(("合成光学缺陷检测与定位", "计算光学 · 成像条件漂移", "optical-defects/",
                  "迁移到未见失焦和偏移条件时，原有误报预算能否维持？",
                  f"重校准后 OpenCV 和轻量 CNN 误报为 {opencv['false_alarm']}/100 与 {cnn['false_alarm']}/100。报告小缺陷定位与 ONNX 推理。",
                  "optical-defects/inspection-evidence.png"))

    clinical = json.loads((ROOT/"works/clinical-data-uat/results.json").read_text(encoding="utf-8"))
    challenge = json.loads((ROOT/"works/clinical-data-uat/stress.json").read_text(encoding="utf-8"))["versions"]
    before, after = challenge["r2"], challenge["hardened"]
    index.append(("Clinical Data Quality and Release UAT", "Pharma data systems · Synthetic UAT", "clinical-data-uat/",
                  "Can the release detect seeded defects, explain corrections and catch invalid visit dates?",
                  f"Exact detection: {clinical['release_1']['detected']}/{clinical['injected']} → "
                  f"{clinical['release_2']['detected']}/{clinical['injected']} on the holdout. "
                  f"The hardened date check raised challenge coverage from {before['detected']}/{before['expected']} to {after['detected']}/{after['expected']}.",
                  "clinical-data-uat/walkthrough-preview.png"))

    lab = json.loads((ROOT/"works/lab-batch-review/results.json").read_text(encoding="utf-8"))
    index.append(("Laboratory Assay Batch Review", "Laboratory quality · 3D batch review", "lab-batch-review/",
                  "Which well or record keeps a batch on hold?",
                  f"Batch review held {lab['review_detected']}/{lab['fault_plates']} affected plates, "
                  f"versus {lab['baseline_detected']}/{lab['fault_plates']} with the two-well baseline.",
                  "lab-batch-review/review-evidence.png"))

    grr = json.loads((ROOT/"works/gauge-rr-drift/results.json").read_text(encoding="utf-8"))
    index.append(("Measurement System Analysis and Drift Verification", "Measurement engineering · Synthetic experiment", "gauge-rr-drift/",
                  "Can a consistent gauge still be biased?",
                  f"Crossed Gauge R&R estimated {grr['gage']['gage_pct_study_variation']:.2f}% of study variation. "
                  f"The stable-reference monitor alarmed at check {grr['first_alarm_check']} after drift began at {grr['onset_check']}.",
                  "gauge-rr-drift/measurement-evidence.png"))

    for slug, title, category, question, summary in (
        ("intact-mass", "Intact Mass Review", "Biologics / Simulated intact MS",
         "Do multiple charge states support the same candidate?",
         "Calibration recovered two true masses. Four decoys with isolated or insufficient peaks were rejected."),
        ("sensorgram-review", "Binding Sensorgram Review", "Biologics / Simulated SPR",
         "Can a biased apparent affinity pass a held-out sensorgram check?",
         "Held-out prediction RMSE rose from 0.294 to 1.784 RU under a mixed-response stress case."),
        ("sec-stability", "SEC Stability Comparability", "Biologics / Simulated SEC",
         "Can retention drift reverse the direction of a stability trend?",
         "The peak-growth arm changed from −0.645 to +3.092 percentage points after retention alignment."),
    ):
        if (ROOT/"works"/slug/"results.json").exists():
            index.append((title, category, slug+"/", question, summary, slug+"/evidence.png"))

    write(ROOT/"works"/"index.html", shell("作品索引", render_index(index, transfer), "../",
          '<link rel="stylesheet" href="index.css"><script src="index.js" defer></script>'))


if __name__=="__main__":
    main()
