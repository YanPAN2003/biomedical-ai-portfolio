"""Render an interview-ready overview from the generated metric tables."""
import argparse
import csv
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
import numpy as np

COLORS={"P42212":"#0d6493","Q9U6Y8":"#bf631f"}
LABELS={"P42212":"GFP","Q9U6Y8":"DsRed"}


def rows(p):
    with p.open(encoding="utf-8",newline="") as stream:
        return list(csv.DictReader(stream))


def make(results):
    summary=rows(results/"summary.csv")
    residue=rows(results/"residues.csv")
    controls=rows(results/"controls.csv")
    overlays=json.loads((results/"overlays.json").read_text())
    plt.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"axes.spines.top":False,
                         "axes.spines.right":False,"text.color":"#192c46","axes.labelcolor":"#192c46",
                         "axes.titleweight":"bold","axes.facecolor":"#fafbfd","grid.color":"#d9e4ee"})
    fig,axes=plt.subplots(2,2,figsize=(12,8),layout="constrained",facecolor="#f3f7fb")
    ax=axes[0,0]
    for i,(acc,color) in enumerate(COLORS.items()):
        rows_acc=[r for r in summary if r["accession"]==acc]
        targets=[float(r["rmsd_a"]) for r in rows_acc]
        baseline=[float(r["crystal_delta_rmsd_a"]) for r in rows_acc if float(r["crystal_delta_rmsd_a"])>.0001]
        ax.scatter(targets,np.array([i]*len(targets))+.12,c=color,edgecolor="white",s=68,zorder=4)
        ax.scatter(baseline,np.array([i]*len(baseline))-.13,facecolors="none",edgecolors=color,s=56,zorder=4)
    ax.set(yticks=[0,1],yticklabels=["GFP","DsRed"],ylim=(-.43,1.43),xlim=(0,.69),
           xlabel="Cα RMSD after proper fit (Å)",title="A   Fit across experimental references")
    ax.grid(axis="x")
    ax.legend(handles=[Line2D([],[],ls="",marker="o",color="#43677f",label="Prediction vs. crystal"),
                       Line2D([],[],ls="",marker="o",markerfacecolor="none",color="#43677f",label="Crystal vs. primary")],fontsize=8,loc="lower right")

    ax=axes[0,1]
    for r in overlays:
        acc=r["accession"]
        chosen=[p for p in residue if (p["accession"],p["pdb"],p["chain"])==(acc,r["pdb"],r["chain"])]
        forward=[float(p["plddt"]) for p in chosen]
        actual=[float(p["lddt_ca_100"]) for p in chosen]
        ax.scatter(forward,actual,s=14,alpha=.48,color=COLORS[acc],linewidths=0,label=LABELS[acc])
    ax.plot([62,100],[62,100],ls="--",c="#859cb0",lw=1)
    ax.axvline(90,c="#b3c7d8",lw=.7)
    ax.axhline(85,c="#b3c7d8",lw=.7)
    ax.set(xlim=(60,101),ylim=(65,101),xlabel="Model confidence: pLDDT",ylabel="Observed Cα lDDT × 100",
           title="B   Confidence versus local agreement")
    ax.legend(loc="lower left", fontsize=8)

    ax=axes[1,0]
    xs=np.arange(2)
    for offset,(acc,color) in zip((-.17,.17), COLORS.items()):
        region=next(r for r in controls if r["accession"]==acc and r["scenario"]=="local_shift")
        ax.bar(xs+offset,[float(region["lddt_ca"]),float(region["lddt_control_region"])],width=.32,
               label=LABELS[acc],color=color)
    ax.set(ylim=(0,1.05),xticks=xs,xticklabels=["Whole protein","Shifted 8-position window"],ylabel="Cα lDDT",
           title="C   Averaging hides a local 2.5 Å offset")
    ax.legend(fontsize=8)
    ax.grid(axis="y",alpha=.6)
    ax=axes[1,1]
    for offset,(acc,color) in zip((-.17,.17), COLORS.items()):
        mirror=next(r for r in controls if r["accession"]==acc and r["scenario"]=="mirror")
        raw=next(r for r in controls if r["accession"]==acc and r["scenario"]=="local_shift")
        ax.bar(xs+offset,[float(raw["rmsd_a"]),float(mirror["rmsd_a"])],width=.32,label=LABELS[acc],color=color)
        ax.text(1+offset,float(mirror["rmsd_a"])+.25,f'{float(mirror["rmsd_a"]):.1f}',ha="center",fontsize=9)
    ax.set(ylim=(0,18),xticks=xs,xticklabels=["Local shift","Mirror (lDDT = 1.000)"],ylabel="Cα RMSD (Å)",
           title="D   Distance scores miss mirror inversion")
    ax.grid(axis="y",alpha=.6)
    fig.suptitle("Fluorescent proteins | audit of predicted structural geometry",fontsize=17,fontweight="bold")
    fig.savefig(results/"benchmark.png",dpi=180)
    plt.close(fig)

    fig,axes=plt.subplots(2,2,figsize=(11,7),layout="constrained",facecolor="#f3f7fb")
    for i,item in enumerate(overlays):
        ref=np.array(item["reference"])
        pred=np.array(item["prediction"])
        centered=ref-ref.mean(0)
        _,_,basis=np.linalg.svd(centered,full_matrices=False)
        fit=(pred-ref.mean(0))@basis.T
        fixed=centered@basis.T
        a=axes[i,0]
        a.plot(*fixed[:,:2].T,color="#94a8b9",lw=2.6,alpha=.8,label="Crystal trace")
        a.plot(*fit[:,:2].T,color=COLORS[item["accession"]],lw=1.05,label="Prediction")
        a.set_aspect("equal")
        a.set(xlabel="Crystal PCA axis 1 (Å)",ylabel="Axis 2 (Å)",title=f"{LABELS[item['accession']]} · {item['pdb']} / {item['chain']}")
        a.legend(fontsize=8)
        a=axes[i,1]
        target=[p for p in residue if (p["accession"],p["pdb"],p["chain"])==(item["accession"],item["pdb"],item["chain"])]
        x=np.array(item["positions"])
        y=np.array([float(row["fitted_error_a"]) for row in target])
        a.vlines(x,0,y,color=COLORS[item["accession"]],lw=.9)
        a.set(xlim=(0,245),ylim=(0,max(3.3,y.max()*1.12)),xlabel="UniProt position",ylabel="Cα displacement (Å)",title="Residual trace on the same shared coordinates")
        a.grid(axis="y")
    fig.savefig(results/"overlays.png",dpi=180)
    plt.close(fig)


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--results",type=Path,default=Path("results"))
    make(p.parse_args().results)
