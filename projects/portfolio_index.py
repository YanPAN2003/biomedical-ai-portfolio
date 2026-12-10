"""Recruiter-facing grouping of the reproducible case reports."""
from html import escape


# Order prioritizes an interpretable result, validation depth and role fit.
DIRECTIONS = (
    ("structures", "蛋白结构与构象验证", "结构生物信息 · 公开数据",
     "把预测与实验结构叠加，再检查换一组实验参考后，局部误差和构象结论是否仍成立。",
     (("14", "条实验晶体链"), ("4", "项主对照研究"), ("3", "折整组留出构象测试")),
     (("protein-validation", "多参考验证"), ("protein-state", "构象判定"), ("protein-audit", "结构指标压力测试"))),
    ("imaging", "影像 AI 与部署", "医学图像算法 · 合成图像",
     "沿着输入质控、模型失效和推理部署看完整链路，重点检查成像漂移下是否还能检出小目标。",
     (("0.733", "Tiny U-Net · 组合退化 Dice"), ("0.745", "冻结 DINOv2 · 组合退化 Dice")),
     (("microscopy-segmentation", "显微分割与 ONNX"), ("microscopy-segmentation/external", "公开显微图迁移"),
      ("optical-defects", "光学缺陷检测"), ("mask", "掩膜坐标质控"))),
    ("biologics", "生物制品表征", "药企分析研发 · 合成仪器信号",
     "从质谱峰和结合曲线到稳定性色谱，分别核查质量归属、拟合失配和保留时间漂移。",
     (("−0.645", "固定窗 · 早峰变化（百分点）"), ("+3.092", "对齐窗 · 早峰变化（百分点）")),
     (("sec-stability", "SEC 稳定性"), ("sensorgram-review", "SPR 结合曲线"), ("intact-mass", "完整蛋白质谱"))),
    ("quality", "数据质控与系统验收", "临床数据、实验室质控与 AI · 合成数据",
     "把多个复核项目串到同一条证据链上，从样本和记录核对，经异常分流，到复查与放行。",
     (("12/36", "临床数据 · 基线检出"), ("36/36", "临床数据 · 扩展规则检出"), ("7/10 → 10/10", "加固前后 · 边界场景检出")),
     (("clinical-data-uat", "临床数据放行"), ("lab-batch-review", "实验室批次复核"), ("qc-agent", "AI 工具证据复核"),
      ("group_split", "统计泄漏验证"), ("biotables", "样本与批次追溯"), ("assay", "空白与重复质控"))),
    ("measurement", "测量系统与器件工程", "仪器研发、信号与可靠性 · 合成与课程模型",
     "从量具漂移切入，沿着信号采样、器件可靠性、灵敏度与光学重建追查误差来源。",
     (("10.29%", "Gauge R&R · 研究变异比例"), ("21 → 23", "稳定参考 · 漂移开始到报警")),
     (("gauge-rr-drift", "量具 R&R 与漂移"), ("reliability", "循环加载可靠性"), ("pulse", "生理信号采样"),
      ("mems", "MEMS 灵敏度"), ("optics", "角谱相位重建"))),
)

DIRECTION_PREVIEWS = {
    "structures": ("protein-validation/structure-index.png", "切换实验参考，定位蛋白局部偏差"),
    "imaging": ("microscopy-segmentation/comparison-preview.png", "检查模型漏检，再验证部署"),
    "biologics": ("sec-stability/integration-preview.png", "对齐色谱峰，比较稳定性结论"),
    "quality": ("clinical-data-uat/walkthrough-preview.png", "从异常记录追到放行决定"),
    "measurement": ("gauge-rr-drift/measurement-preview.png", "在三维读数里辨认漂移"),
}

STRUCTURE_BRANCHES = (
    ("rsEGFP2 构象验收", "公开结构 · 研究级复核", "整体最接近的端态是否与发色团和口袋两路局部证据一致？",
     "10 ns 结构在九组阈值下均保留不判定。", "protein-state/state_evidence.png"),
    ("AI 蛋白质设计的结构验收", "公开结构 · 指标失效对照", "全局分数较高时，还能否发现局部位移和镜像错误？",
     "用合成扰动压力测试 lDDT、对齐残差与正确旋转约束。", "protein-audit/overlays.png"),
)

ENTRY_ANCHORS = {
    "protein-validation": "viewer",
    "microscopy-segmentation": "compare", "mask": "interactive-mask", "optical-defects": "inspection-demo",
    "microscopy-segmentation/external": "failure",
    "sec-stability": "integration-demo",
    "sensorgram-review": "binding-demo", "intact-mass": "mass-demo",
    "qc-agent": "replay", "group_split": "split-demo", "biotables": "trace-demo", "assay": "assay-demo",
    "clinical-data-uat": "walkthrough", "lab-batch-review": "demo", "gauge-rr-drift": "demo",
    "pulse": "sampling-demo", "mems": "design-demo", "reliability": "cycle-demo", "optics": "phase-demo",
    "protein-state": "evidence", "protein-audit": "method",
}
REPRODUCE_ANCHORS = {"microscopy-segmentation": "replay", "protein-audit": "interview"}


def render_index(index, transfer=None):
    cases = {href.rstrip("/"): (title,category,question,summary,image)
             for title,category,href,question,summary,image in index}
    cases.update(dict(zip(("protein-state","protein-audit"), STRUCTURE_BRANCHES)))
    nav = []
    sections = []
    for slug, title, category, hook, metrics, branches in DIRECTIONS:
        if slug == "imaging" and transfer:
            metrics = tuple((f'{transfer["summary"][str(scale)]["tiny_unet"]["delta_vs_opencv"]:+.3f}'.replace("-", "−"),
                             f"{scale} px · U-Net 相对 OpenCV 的 Dice 差") for scale in transfer["scales"])
        available = [(key, label) for key, label in branches if key in cases]
        if not available:
            continue
        cover, capability = DIRECTION_PREVIEWS[slug]
        nav.append(f'''<a class="index-route" href="#{slug}" data-area="{slug}">
<img src="{cover}" alt="" loading="{"eager" if slug == "structures" else "lazy"}">
<span class="index-route-copy"><strong>{escape(title)}</strong><span>{escape(capability)}</span></span>
<span class="index-route-arrow" aria-hidden="true">↓</span></a>''')
        controls = []
        panels = []
        links = []
        for i,(key, label) in enumerate(available):
            case_title, case_category, _, summary, image = cases[key]
            preview_id = f"{slug}-{key.replace('/', '-')}"
            href = key + "/"
            target = ENTRY_ANCHORS.get(key)
            results = href + ("#" + target if target else "")
            reproduce = href + "#" + REPRODUCE_ANCHORS.get(key, "reproduce")
            pressed = str(i == 0).lower()
            visibility = "" if i == 0 else " hidden"
            controls.append(f'<button type="button" data-preview="{preview_id}" aria-controls="{preview_id}" aria-pressed="{pressed}">{escape(label)}</button>')
            links.append(f'<a href="{results}">{escape(label)} ↗</a>')
            preview_label = "打开案例 ↗"
            alt = summary
            challenge_link = ""
            if key == "protein-validation":
                image = "protein-validation/structure-index.png"
                preview_label = "旋转三维叠加 ↗"
                alt = "GFP 实验与预测结构的三维叠加"
            if key == "microscopy-segmentation":
                image = "microscopy-segmentation/comparison-preview.png"
                preview_label = "对比分割结果 ↗"
                alt = "同一合成显微视野的原图与两种分割模型"
            if key == "microscopy-segmentation/external":
                image = "microscopy-segmentation/external/worst_dino.png"
                alt = "显微原图与三种模型的误检、漏检叠加图"
            if key == "pulse":
                preview_label = "切换采样条件 ↗"
            if key == "mems":
                preview_label = "调节器件参数 ↗"
            if key == "reliability":
                preview_label = "回放加载与告警 ↗"
            if key == "qc-agent":
                preview_label = "对照 AI 与固定规则 ↗"
            if key == "optics":
                preview_label = "对照相位重建 ↗"
            if key == "group_split":
                preview_label = "检查训练与测试重叠 ↗"
            if key == "biotables":
                preview_label = "逐条追溯样本与批次 ↗"
            if key == "assay":
                preview_label = "对照筛查前后 ↗"
            if key == "mask":
                preview_label = "平移掩膜并核对重叠 ↗"
            if key == "optical-defects":
                preview_label = "对照缺陷定位与报警 ↗"
            if key == "sec-stability":
                image = "sec-stability/integration-preview.png"
                challenge_link = '<a href="sec-stability/#stress">查看压力测试 ↗</a>'
            panels.append(f'''<article class="direction-preview" id="{preview_id}"{visibility}>
<figure class="direction-figure"><a href="{results}"><img src="{image}" alt="{escape(alt)}" loading="{'eager' if slug=='structures' and i==0 else 'lazy'}"></a></figure>
<div class="direction-result">
<p class="direction-context">{escape(case_category)}</p><h3><a href="{results}">{escape(case_title)} <span aria-hidden="true">↗</span></a></h3>
<p class="direction-finding">{escape(summary)}</p>
<div class="direction-actions"><a href="{results}">{preview_label}</a>{challenge_link}<a href="{reproduce}">代码与复跑 ↗</a></div>
</div></article>''')
        readings = "".join(f'<div><dt>{escape(label)}</dt><dd>{escape(value)}</dd></div>' for value,label in metrics)
        sections.append(f'''<section class="direction" id="{slug}" aria-labelledby="{slug}-title">
<header class="direction-head"><div><p class="eyebrow">{escape(category)}</p><h2 id="{slug}-title">{escape(title)}</h2><p>{escape(hook)}</p></div>
<dl class="direction-readings">{readings}</dl></header>
<div class="direction-controls" role="group" aria-label="切换案例证据" hidden>{"".join(controls)}</div>
<div class="direction-previews">{"".join(panels)}</div>
<nav class="direction-links" aria-label="方向内的案例">{"".join(links)}</nav></section>''')
    return f'''<section class="work-index portfolio-index"><header class="work-heading index-heading">
<h1>作品索引</h1><p>选一个方向，看演示、结果和代码。</p>
<nav class="index-directions" aria-label="作品方向">{"".join(nav)}</nav>
</header>{"".join(sections)}</section>'''
