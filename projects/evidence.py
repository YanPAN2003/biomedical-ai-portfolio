"""Selected evidence rows and reading notes, derived from each case's output."""


NOTES = {
    "mask": (
        "参考网格与待核验网格均为 128 × 96，间距 0.8 mm。改变的是待核验网格的 X 原点，掩膜像素集合保持相同。",
        "把原点差除以间距得到像素平移。在同一参考网格计算交集、并集和 IoU。落到画面外的坐标仍计入并集。",
        "单独对比像素数会给出完全一致的面积。空间重合至少还需要原点和间距。分数像素偏移或间距不一致会触发错误提示，需另行重采样。"),
    "pulse": (
        "在同一条 6.2 秒合成波形注入 7 个已知峰位。完整与缺失条件使用相同底层信号和固定波动，原始峰位都纳入计分。",
        "观察每个条件的漏检、误检和匹配后的平均绝对时点误差。匹配窗为 ±120 ms，每个检出和真值各最多使用一次。",
        "缺失条件的匹配误差可以比完整条件更小，因为漏掉的事件不参与时点均值。必须同时报告漏检。测试还检查缺失边缘不会被误当作局部峰。"),
    "mems": (
        "质量 15 µg、有效板面积 0.25 mm²，刚度扫描采用 3 µm 基准间隙。间隙扫描固定刚度 4 N/m。",
        "从小信号模型分别计算 1 g 下的位移和差动电容，再比较固有频率的 1/5 参考值。间隙分支用于把电容效应与机械刚度效应分开。",
        "在本模型中，间隙加倍使差动灵敏度降为四分之一。版图、阻尼、偏置和读出噪声未建模，带宽参考值以固有频率约束表示。"),
    "optics": (
        "参数固定为 24 × 24 网格、532 nm 波长、2 µm 间距和 180 µm 传播距离。相位靶由周期纹理和局部结构组成。",
        "将同一次传播生成的复场用全频谱和有限频谱回传。相位误差按 2π 环绕后计算均方根，三幅图采用同一色标。",
        "回传依赖已知复场。限频后缺失的空间分量不会通过反向传播恢复。测试要求零距离满足恒等检查，并且限频后误差可被检出。"),
    "reliability": (
        "28 个循环各包含加载、卸载和休止点。模拟分别注入卸载滞后、第 12 循环起的休止态漂移，以及两处短尖峰。",
        "用前 5 个循环的休止点中位数建立基线。休止残差连续 3 轮大于 0.20 Ω 才判定持续漂移；尖峰用同段邻点残差大于 0.65 Ω 判定。",
        "将休止阈值直接套到加载点，会把正常加载响应也标成异常。持续跨阈值的首轮为第 15 循环，实际要到第 17 循环观察完成后才能确认。两处尖峰与跨循环漂移分别计分。"),
    "biotables": (
        "输入为 4 行样本登记和 6 行测量记录，合成编号保留示例来源行号。合法测量单位为 mg/L，每个样本预期只有一条测量。",
        "汇总主键计数，逐行核验存在性、唯一性、单位和数值。重复键隔离所有相关测量；数值与单位均不会被静默修正。",
        "自动选择第一条重复记录会丢掉冲突证据。测试还构造重复登记键，要求该记录不被关联为有效样本。"),
    "assay": (
        "两个组各含 3 个合成样本，每个样本有两次技术重复，另有 3 个合成空白读数。用空白均值校正信号。",
        "原始读数超过 1.20 或样本内校正读数 CV 超过 12% 时记录标签。每个样本先聚合两次重复，再计算组均值。",
        "超范围与重复不稳均可改变组均值。比较全部样本与通过质控样本时，始终保留每个被排除样本和原因。小样本中的排序变化不构成组间显著性。"),
    "group_split": (
        "100 个合成对象各有 4 条近似重测记录，标签由与身份特征无关的过程生成。两种方案固定训练 300 行、测试 100 行。",
        "最近邻模型保持不变，记录训练与测试的共享对象数。逐行随机拆分允许同一对象的重测进入两边，按对象留出时强制两边没有共享对象。",
        "合成结果中的 100% 准确率来自身份重叠设置。分组后这条捷径失效，60% 只是一次随机样本下的演示值。测试用对象集合交集直接检查泄漏。"),
}

LABELS = {
    "unknown_sample": "登记无匹配", "nonunique_registry_key": "登记键不唯一",
    "duplicate_measurement": "重复测量键", "unexpected_unit": "单位异常",
    "missing_or_invalid_reading": "读数缺失或无效",
    "above_calibration": "超过校准上限", "not_assessable": "无法估计重复误差", "replicate_cv": "技术重复 CV 超限",
}


def comparison(slug, data):
    if slug == "mask":
        return ("情形","偏移 (px)","参考 / 待检像素数","交集 / 并集","IoU"), [
            (label, row["offset_pixels"][0], f"{row['reference_pixels']} / {row['candidate_pixels']}",
             f"{row['intersection_pixels']} / {row['union_pixels']}", f"{row['iou']:.3f}")
            for name,label in [("aligned","坐标对齐"),("shifted","原点偏移")] for row in [data["cases"][name]]]
    if slug == "pulse":
        return ("条件","命中","漏检","误检","匹配误差 (ms)"), [
            (label, row["matches"], row["misses"], row["false_detections"], row["mean_error_ms"])
            for label,row in zip(("100 Hz 完整","12 Hz 完整","12 Hz 缺段"),data["cases"])]
    if slug == "mems":
        rows = [(f"刚度 {r['spring_n_m']} N/m", f"{r['displacement_um_per_g']:.3f}",
                 f"{r['differential_ff_per_g']:.2f}", f"{r['frequency_hz']:.0f}", f"{r['engineering_bandwidth_hz']:.0f}")
                for r in data["stiffness_sweep"]]
        rows += [(f"间隙 {r['gap_um']} µm", f"{r['displacement_um_per_g']:.3f}", f"{r['differential_ff_per_g']:.2f}",
                  f"{r['frequency_hz']:.0f}", f"{r['engineering_bandwidth_hz']:.0f}") for r in data["gap_sweep_at_4_n_m"]]
        return ("扫描条件","位移 (µm/g)","灵敏度 (fF/g)","固有频率 (Hz)","参考带宽 (Hz)"),rows
    if slug == "optics":
        return ("回传条件","频谱上限 (周期/m)","相位 RMSE (rad)"), [
            (label, row["cutoff_cycles_m"] or "全采样频谱", f"{row['phase_rmse_rad']:.7f}")
            for label,row in zip(("完整复场","限制频谱"),data["cases"])]
    if slug == "reliability":
        return ("循环序号","休止残差 (Ω)","注入的尖峰位置"), [
            (i, f"{data['rest'][i]:.3f}", "、".join(str(j) for k,j in data["impulses"] if k==i) or "无")
            for i in (8,11,12,13,14,15,16,17,23,27)]
    if slug == "biotables":
        flagged = {row["source_row"]:"、".join(LABELS[x] for x in row["flags"]) for row in data["quarantined"]}
        linked = {row["source_row"]:"通过，关联 "+row["batch"] for row in data["accepted"]}
        return ("源行","样本","读数","单位","判定"), [
            (i,row["sample"],row["value"] or "缺失",row["unit"],flagged.get(i) or linked[i])
            for i,row in enumerate(data["input_measurements"],1)]
    if slug == "assay":
        return ("组 / 样本","原始重复读数","判定"), [
            (row["group"]+" / "+row["sample"], " / ".join(f"{v:.2f}" for v in row["raw_readings"]),
             "、".join(LABELS[x] for x in row["flags"]) or "通过") for row in data["audit"]]
    return ("划分","训练 / 测试记录","共享对象","正确预测","准确率"), [
        (label,f"{row['train_rows']} / {row['test_rows']}",row["overlapping_groups"],row["correct"],f"{row['accuracy']:.0%}")
        for key,label in [("row_split","按记录"),("group_split","按对象")] for row in [data[key]]]


def trace_notes(slug, data):
    if slug == "pulse":
        gap = data["cases"][-1]
        removed = [e for e in data["truth_seconds"] if gap["missing_seconds"][0] <= e <= gap["missing_seconds"][1]]
        return f"缺段为 {gap['missing_seconds'][0]:.2f}–{gap['missing_seconds'][1]:.2f} s，覆盖 {removed[0]:.2f} s 的真值事件。对照 12 Hz 完整波形在 2.25 s 检出该峰。"
    if slug == "assay":
        return f"空白平均值为 {data['blank_mean']:.4f}。A3 含超范围读数，B3 的两个读数偏离较大。下面保留全部样本的原始读数与判定。"
    if slug == "optics":
        return "将原靶、完整回传、限频回传并排读图。局部边缘和高频纹理变化应与相位误差同时核对。"
    return {
        "mask":"对比相同面积下的交集与并集，可以复算每个状态的 IoU。",
        "mems":"刚度分支固定间隙为 3 µm；间隙分支固定刚度为 4 N/m。位移和频率列可用来检验两个分支是否混淆。",
        "reliability":"核对第 14–17 循环何时首次跨阈值，以及第 8、23 循环为何仅标记局部尖峰。尖峰位置是循环内采样序号，零起算。",
        "biotables":"逐行对照输入与判定。相同的 SIM-B 标记在两处保留；未知编号 SIM-X 也留在隔离结果中。",
        "group_split":"用准确率和共享对象数一起读结果。测试规模相同，使数据拆分的影响可以单独核对。",
    }[slug]
