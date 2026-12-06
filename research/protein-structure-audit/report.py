from argparse import ArgumentParser
import base64
import html
from pathlib import Path

from plots import rows


def table(labels,data):
    head="".join(f"<th scope='col'>{html.escape(str(x))}</th>" for x in labels)
    body="".join("<tr>"+"".join(f"<td>{html.escape(str(x))}</td>" for x in row)+"</tr>" for row in data)
    return f"<div class='scroll' role='region' aria-label='结果表' tabindex='0'><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>"


def fnum(value,n=3):
    return f"{float(value):.{n}f}"


def plot(path,alt):
    data=base64.b64encode(path.read_bytes()).decode()
    return f'<img alt="{html.escape(alt)}" src="data:image/png;base64,{data}">'


STYLE="""
:root{--ink:#172c48;--accent:#0c638f;--muted:#415974;--line:#b8cadb;--paper:#f0f5fa}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.66 system-ui,"Microsoft YaHei",sans-serif}
main,footer{width:min(100% - 34px,1050px);margin:auto}.mast{padding:36px 0 24px;border-bottom:3px solid var(--accent)}h1,h2{line-height:1.25}
h1{font-size:clamp(29px,4vw,43px);margin:8px 0}h2{font-size:23px;margin:0 0 12px}h3{font-size:17px;margin:15px 0 5px}.kicker{font:700 13px system-ui;color:var(--accent);letter-spacing:.08em}
section{padding:25px 0;border-bottom:1px solid var(--line)}p{margin:8px 0 13px}.lead{font-size:18px;max-width:52em}
nav{display:flex;gap:14px;flex-wrap:wrap}a{color:var(--accent);text-underline-offset:3px}a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.key{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:16px 0}
.key>div{border-top:2px solid var(--accent);background:#f9fcff;padding:14px}.key strong{display:block;font-size:22px}.key span{color:var(--muted);font-size:14px}
.scroll{overflow:auto;max-width:100%;border:1px solid var(--line)}table{border-collapse:collapse;width:100%;background:white;font-size:14px;font-variant-numeric:tabular-nums}
th,td{border-bottom:1px solid #dce6ef;text-align:left;padding:8px 11px;white-space:nowrap}th{background:#dceaf5}
figure{margin:16px 0}figure img{display:block;width:100%;height:auto;border:1px solid var(--line)}figcaption,.caption{font-size:14px;color:var(--muted);margin-top:5px}
details{padding:10px 12px;background:#fff;border:1px solid var(--line);margin-top:10px}summary{cursor:pointer;font-weight:700}
pre{overflow:auto;background:#203956;color:white;padding:12px}code{font-family:Consolas,monospace}.note{border-left:3px solid var(--accent);background:#fff;padding:9px 14px}
canvas{display:block;width:100%;height:min(54vw,410px);min-height:240px;border:1px solid var(--line);background:#fff}
.controls{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin:10px 0}.controls label{font-size:14px}.controls input{width:110px}.legend span{padding-right:16px}
footer{padding:20px 0 38px;color:var(--muted);font-size:14px}
@media(max-width:600px){.key{grid-template-columns:1fr;gap:8px}.mast{padding-top:26px}.lead{font-size:16px}}
@media print{canvas,.controls{display:none}section,figure{break-inside:avoid}body{background:#fff;font-size:11pt}}
"""

SCRIPT="""
const copies=JSON.parse(document.getElementById('structures').textContent);
const canvas=document.getElementById('overlay-canvas');
const ctx=canvas.getContext('2d');
const selector=document.getElementById('protein');
const spin=document.getElementById('spin');
const tilt=document.getElementById('tilt');
function render(){
 const obj=copies[Number(selector.value)];
 const [base,fit]=[obj.reference,obj.prediction];
 const width=canvas.clientWidth,height=canvas.clientHeight;
 canvas.width=Math.round(width*devicePixelRatio);canvas.height=Math.round(height*devicePixelRatio);
 ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);
 const origin=[0,1,2].map(k=>base.reduce((sum,p)=>sum+p[k],0)/base.length);
 const a=Number(spin.value)*Math.PI/180,b=Number(tilt.value)*Math.PI/180;
 const project=(p)=>{
  const [x,y,z]=p.map((v,k)=>v-origin[k]);
  const px=x*Math.cos(a)+z*Math.sin(a);
  const pz=z*Math.cos(a)-x*Math.sin(a);
  return [px,y*Math.cos(b)-pz*Math.sin(b)];
 };
 const projection=[base.map(project),fit.map(project)];
 const extent=Math.max(...base.map(p=>Math.hypot(...p.map((v,k)=>v-origin[k]))),1);
 const scale=.43*Math.min(width,height)/extent;
 for(let i=0;i<projection.length;i++){
   ctx.beginPath();
   ctx.strokeStyle=i?'#0d6493':'#9aaec0';
   ctx.lineWidth=i?1.45:3.1;
   for(let j=0;j<projection[i].length;j++){
     const [x,y]=projection[i][j];
     const sx=width/2+x*scale,sy=height/2-y*scale;
     if(j===0||obj.positions[j]-obj.positions[j-1]>1)ctx.moveTo(sx,sy);
     else ctx.lineTo(sx,sy);
   }
   ctx.stroke();
 }
 document.getElementById('shown').textContent=obj.pdb+' · '+obj.chain+' · '+obj.positions.length+' 个共同位置';
}
[selector,spin,tilt].forEach(el=>el.addEventListener('input',render));
window.addEventListener('resize',render);
render();
"""


def build(results,target):
    summary=rows(results/"summary.csv")
    controls=rows(results/"controls.csv")
    temporal=rows(results/"release_date_sensitivity.csv")
    coverage=rows(results/"coverage.csv")
    diffcounts=sum(int(r["high_conf_low_lddt_n"]) for r in summary)
    comparisons=table(["预测","PDB / 链","共同 Cα","RMSD (Å)","lDDT-Cα","置信度 ρ","高置信低吻合"],
     [(r["accession"],r["pdb"]+" "+r["chain"],r["matched_ca"],fnum(r["rmsd_a"]),fnum(r["lddt_ca"]),
       fnum(r["spearman_plddt_vs_lddt"],2),r["high_conf_low_lddt_n"]) for r in summary])
    sensitivity=table(["PDB","晶体分辨率 (Å)","共同 Cα","RMSD (Å)","lDDT-Cα"],
      [(r["pdb"],r["resolution_a"],r["matched_ca"],fnum(r["rmsd_a"]),fnum(r["lddt_ca"])) for r in temporal])
    challenge=table(["结构","反事实","全局 RMSD (Å)","全局 lDDT-Cα","固定 8 位窗口 lDDT"],
      [(r["accession"],{"baseline":"原坐标","rigid":"刚体变换","local_shift":"局部平移","mirror":"全局镜像"}[r["scenario"]],
        fnum(r["rmsd_a"]),fnum(r["lddt_ca"]),fnum(r["lddt_control_region"])) for r in controls])
    inventory=table(["预测","参考","晶体链","分辨率 (Å)","预测位置","精确 Cα","公共支持集"],
      [(r["accession"],r["pdb"],r["chain"],r["resolution_a"],r["prediction_positions"],r["chain_exact_ca"],r["shared_ca"]) for r in coverage])
    benchmark=plot(results/"benchmark.png","四个面板展示实验参照间拟合差异、pLDDT 与局部吻合、局部平移和镜像挑战")
    overlay=plot(results/"overlays.png","GFP 和 DsRed 的二维 Cα 叠加，以及各残基对齐残差")
    structures=(results/"overlays.json").read_text(encoding="utf-8")
    body=f"""<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AI 蛋白质设计｜结构验收任务</title><style>{STYLE}</style></head><body><main>
<header class="mast"><p class="kicker">计算生物研发 · 实做任务</p><h1>AI 蛋白质设计的结构验收</h1>
<p class="lead">两个荧光蛋白的公开 AI 结构，在不同实验参照和已知坐标错误下会得到怎样的分数？</p>
<nav aria-label="报告目录"><a href="#result">结果</a><a href="#overlay">交互叠加</a><a href="#method">方法和验收</a><a href="#frontier">前沿与 GitHub 工具</a><a href="#interview">面试演示</a></nav></header>
<section id="result"><h2>结果</h2>
<div class="key"><div><strong>14 条链</strong><span>四份主参照的晶体结构</span></div>
<div><strong>0.276–0.607 Å</strong><span>公共位置集上的拟合 RMSD</span></div>
<div><strong>镜像 lDDT = 1.000</strong><span>正确旋转约束下 RMSD 约 14–15 Å</span></div></div>
<p>两份预测在公共 Cα 位置上整体吻合良好。GFP 主参照包含 224 个共同位置，DsRed 有 217 个。以 pLDDT ≥ 90、观测 lDDT-Cα &lt; 85/100 为诊断阈值，14 次链级比较合计标出 {diffcounts} 个「位置 × 参照」组合。重复晶体链间相关，计数用于提示优先核对的位置。</p>
<figure>{benchmark}<figcaption>空心点为不同晶体链与主参照间的 RMSD，排除了主参照自身比较。置信度散点只显示两个主参照。局部平移与镜像为人为几何对照。</figcaption></figure>
<details><summary>展开 14 条链的逐参照结果</summary>{comparisons}<p>ρ 为每条链上 pLDDT 与观测 lDDT-Cα 的 Spearman 秩相关。此处没有推断置信区间或总体校准曲线。</p></details>
<h3>按发布日期做的敏感性核对</h3><p>2026 年公开的室温 EGFP 结构 9PQC 晚于 AFDB v6 快照标注的模型日期。和 1GFL 在同一 224 个位置上比较后，两者均有高结构吻合。9PQC 是同家族构建体，本比较检验参照更换的敏感性，无法确立训练集隔离。<a href="https://www.rcsb.org/structure/9PQC">RCSB 9PQC</a></p>{sensitivity}
</section>
<section id="overlay"><h2>交互叠加与局部残差</h2>
<div class="controls"><label>蛋白 <select id="protein"><option value="0">GFP · P42212</option><option value="1">DsRed · Q9U6Y8</option></select></label>
<label>旋转 <input id="spin" type="range" min="-180" max="180" value="30"></label><label>俯仰 <input id="tilt" type="range" min="-85" max="85" value="12"></label></div>
<p class="caption legend"><span>灰线　实验 Cα</span><span>蓝线　预测 Cα</span><span id="shown"></span></p>
<canvas id="overlay-canvas" role="img" aria-label="拟合后的预测与实验 C-alpha 轨迹，可用上方滑块旋转"></canvas>
<figure>{overlay}<figcaption>静态图使用实验坐标的前两条 PCA 轴。右侧残差用于定位局部不吻合；三维拟合 RMSD 以全部三维坐标计算。</figcaption></figure></section>
<section id="method"><h2>方法与压力测试</h2>
<p><strong>映射与覆盖。</strong> 读取 mmCIF 聚合物位置，并与预测序列做全局比对。仅保留身份相同且确有 Cα 的可比残基，存在并列最优比对时，仅保留映射一致的位置。非标准发色团坐标、缺失和不一致位置排除。主比较在同一蛋白全部实验链的公共位置集上计算，覆盖另表记录。</p>
<p><strong>全局与局部质控。</strong> NumPy SVD 刚体叠合强制旋转矩阵行列式为 +1，并让 Biopython 的实现独立复算 RMSD。局部距离指标使用参照小于 15 Å 的邻点和 0.5、1、2、4 Å 四档差值，再跑 10 Å 半径和序列间隔至少 5 位两种敏感性口径。该指标是距离型 Cα 子集，原论文还讨论了全原子与立体化学。<a href="https://doi.org/10.1093/bioinformatics/btt473">Mariani 等，2013</a></p>
<p><strong>反事实。</strong> 刚体变换应给出近零 RMSD 和 1.000 的 lDDT。在链中央 8 个固定位置平移 2.5 Å 后，GFP 的全局 lDDT 仍为 0.969，受影响窗口为 0.587。镜像保存所有距离，故距离子集给出 1.000，正确旋转无法消除镜像。这个例子检验指标失效，坐标变化没有物理动力学含义。</p>{challenge}
<details><summary>展开输入覆盖与晶体分辨率</summary>{inventory}</details>
<p class="note">这些结果支持公共位置的单链主链几何吻合。晶体链并非独立样本。构建体、实验状态、缺失覆盖、寡聚装配、发色团和预测训练来源均限制外推。荧光亮度、稳定性和新序列性能需要独立的对应证据。</p></section>
<section id="frontier"><h2>2026 年前沿阅读与 GitHub 工具</h2>
<h3>生成模型报告了什么</h3>
<p>2026 年 <i>Nature</i> 综述总结了从骨架、序列建模到实验表征的转变。比较系统时，要追问候选如何进入验证、实验分母为何以及性能是否在家族外复现。<a href="https://www.nature.com/articles/s41586-026-10328-7">Nature 2026 综述</a> · <a href="https://www.sciencedirect.com/science/article/pii/S2667318526000383">2026 验证与基准综述</a></p>
<p><strong>多模态语言模型。</strong> ESM3 论文提供了已发表的荧光蛋白案例和独立实验测量，适合比较「模型输出」「实验确认」各自回答的问题。<a href="https://pubmed.ncbi.nlm.nih.gov/39818825/">Hayes 等，Science 2025</a></p>
<p><strong>多模态扩散。</strong> 2026 年 ProDiT 论文比较联合生成、指定状态和计算预测的功能相关结果。阅读时仍要分开计算判据和实验终点。<a href="https://www.nature.com/articles/s42256-026-01329-2">Nature Machine Intelligence 2026</a></p>
<p><strong>可比性与新颖性。</strong> 2026 年基准研究观察到结构型和序列型模型在置信度与多样性方面的差异。本任务采用冻结输入和参照替换来控制结构验收问题，无法据此排名生成模型。<a href="https://academic.oup.com/gpb/article/24/2/qzag014/8487189">GPB 2026 基准研究</a></p>
<h3>软件怎么选</h3>
{table(["工具","适用问题","在本项目中的角色"],[("Biopython","结构文件、序列映射和 SVD 验算","已运行"),("US-align","结构对齐与 TM-score","已调研，未纳入数值"),("OpenMM","给定体系的分子动力学","已调研，未运行"),("AlphaFold DB","公开预测结构与置信度","已使用 v6 快照")])}
<p><a href="https://github.com/biopython/biopython">Biopython GitHub</a> · <a href="https://github.com/pylelab/USalign">US-align GitHub</a> · <a href="https://github.com/openmm/openmm">OpenMM GitHub</a> · <a href="https://alphafold.ebi.ac.uk/download">AlphaFold DB 数据许可</a> · <a href="https://www.wwpdb.org/about/usage-policies">wwPDB 许可</a></p>
</section>
<section id="interview"><h2>面试任务与复跑</h2>
<p><strong>90 秒演示。</strong> 先旋转叠加图展示两套坐标的整体吻合，再打开局部平移和镜像对照。说明你会用哪一项指标定位局部问题，哪项验收规则发现镜像，最后交代为什么现有样本无法证明功能或模型泛化。</p>
<p><strong>评委追问。</strong> “如果只看大于 0.95 的 lDDT，会漏掉什么？”请用控制实验和逐残基残差回答。“9PQC 日期更晚，为什么还不能说是独立盲测？”请区分公开日期、蛋白家族和训练数据来源。</p>
<pre><code>python -m unittest -v
python audit.py
python plots.py
python report.py</code></pre><p>软件版本、源坐标归属、逐位点结果和 SHA-256 已收录在复跑包。</p></section>
</main><footer>本地技术作品 · 公开预测与实验参照的回顾性比较 · 2026 年 12 月</footer>
<script type="application/json" id="structures">{structures}</script><script>{SCRIPT}</script></body></html>"""
    target.write_bytes(body.encode("utf-8"))


if __name__=="__main__":
    p=ArgumentParser()
    p.add_argument("--results",type=Path,default=Path("results"))
    p.add_argument("--out",type=Path,default=Path("results/report.html"))
    args=p.parse_args()
    build(args.results,args.out)
