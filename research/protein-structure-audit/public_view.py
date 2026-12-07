"""Build the public report and its interactive viewer payload from audited results."""
import argparse
import csv
import json
from pathlib import Path
import re
import shutil


def table(path):
    with path.open(encoding="utf-8",newline="") as stream:
        return list(csv.DictReader(stream))


def build(results, docs):
    docs.mkdir(parents=True,exist_ok=True)
    entries=json.loads((results/"overlays.json").read_text(encoding="utf-8"))
    counts=table(results/"summary.csv")
    residues=table(results/"residues.csv")
    for entry in entries:
        def matches(row):
            return all(row[k]==entry[k] for k in ("accession","pdb","chain"))
        row=next(row for row in counts if matches(row))
        entry["rmsd"]=float(row["rmsd_a"])
        matched={int(r["position"]):r for r in residues if matches(r)}
        entry["metrics"]=[{k:round(float(matched[pos][k]),4)
            for k in ("plddt","lddt_ca_100","fitted_error_a")} for pos in entry["positions"]]
        for field in ("reference","prediction"):
            entry[field]=[[round(value,4) for value in coordinate] for coordinate in entry[field]]
    (docs/"viewer-data.json").write_bytes((json.dumps(entries,separators=(",",":"))+"\n").encode())
    for name in ("benchmark.png","overlays.png"):
        shutil.copyfile(results/name,docs/name)

    page=(results/"report.html").read_text(encoding="utf-8")
    page=page.replace("<title>AI 蛋白质设计｜结构验收任务</title>","<title>荧光蛋白结构验收 · 潘彦</title>")
    page=page.replace('<header class="mast">','<p class="caption"><a href="../../">返回个人作品集</a> · <a href="../">全部作品</a> · <a href="https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/protein-structure-audit">GitHub 源码与复跑</a></p><header class="mast">')
    page=page.replace("</style>",".viewer{display:block;width:100%;height:615px;border:1px solid #36516a;background:#0c1b2a;margin:12px 0 0}@media(max-width:650px){.viewer{height:545px}}@media print{.viewer{display:none}}</style><script src='embed.js' defer></script>")
    insert='<section id="overlay"><h2>三维结构叠加</h2><p>切换蛋白、拖动旋转，或按对齐位移和模型置信度查看。初始标记点为所选参照中位移最大的位置。</p><iframe class="viewer" data-structure-viewer src="viewer.html" title="交互式荧光蛋白 Cα 结构叠加"></iframe></section>'
    start=page.index('<section id="overlay">')
    after=page.index('<figure>',start)
    page=page[:start]+ '<section id="residuals"><h2>二维投影与逐残基误差</h2>'+page[after:]
    page=page.replace('<section id="result">',insert+'<section id="result">',1)
    images=iter(["benchmark.png","overlays.png"])
    page,n=re.subn(r'data:image/png;base64,[A-Za-z0-9+/=]+',lambda m:next(images),page)
    if n!=2:
        raise ValueError("Expected two report figures.")
    page,k=re.subn(r'<script type="application/json" id="structures">.*?</body>',"</body>",page,flags=re.S)
    if k!=1:
        raise ValueError("Expected exactly one original inline viewer.")
    (docs/"index.html").write_bytes(page.encode())


if __name__=="__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--results",type=Path,default=Path("results"))
    parser.add_argument("--docs",type=Path,required=True)
    args = parser.parse_args()
    build(args.results,args.docs)
