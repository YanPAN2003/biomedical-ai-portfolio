"""Publication-ready figure for the two-channel state diagnostic."""
import argparse
import csv
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np


def build(folder):
    with (folder/"state_scores.csv").open(encoding="utf-8") as inp:
        records=list(csv.DictReader(inp))
    points=[r for r in records if r["role"]!="Anchor"]
    names=[r["pdb"]+("/"+r["alt"] if r["alt"]!="main" else "") for r in points]
    palette=["#8bb1c9" if r["role"]=="SFX transfer" else "#e59750" if r["pdb"]=="6T3A" else "#a2a3b5" for r in points]
    plt.rcParams.update({"font.family":"DejaVu Sans","axes.spines.top":False,"axes.spines.right":False,"font.size":10})
    fig, ax=plt.subplots(1,2,figsize=(12,5.4),layout="constrained",facecolor="#f0f5fa")
    for a in ax:
        a.set_facecolor("#f8fafc")
        a.grid(alpha=.25)
    y=np.arange(len(points))
    difference=[float(r["ca_rmsd_off"])-float(r["ca_rmsd_on"]) for r in points]
    ax[0].barh(y,difference,color=palette)
    ax[0].axvline(0,color="#34546a",lw=1)
    ax[0].set_yticks(y,names)
    ax[0].invert_yaxis()
    ax[0].set(xlabel="RMSD to OFF minus RMSD to ON (Å)",title="A   Global Cα nearest endpoint")
    a=ax[1]
    a.axvspan(-.1,.25,color="#c6dfed",alpha=.46)
    a.axvspan(.75,1.12,color="#c5e4d7",alpha=.55)
    a.axvline(.25,color="#6d8599",ls="--",lw=1)
    a.axvline(.75,color="#6d8599",ls="--",lw=1)
    for i,r in enumerate(points):
        x1,x2=float(r["core_axis"]),float(r["shell_axis"])
        a.plot([x1,x2],[i,i],c=palette[i],lw=2.5)
        a.scatter([x1],[i],c="#155879",s=50,zorder=3,marker="o")
        a.scatter([x2],[i],c="#537d60",s=48,zorder=3,marker="s")
    a.set_yticks(y,names)
    a.invert_yaxis()
    a.set(xlim=(-.10,1.12),xlabel="Coordinate along OFF (0) → ON (1) axis",title="B   Chromophore vs. local protein shell")
    a.scatter([],[],c="#155879",label="Chromophore",marker="o")
    a.scatter([],[],c="#537d60",label="Shell",marker="s")
    a.legend(fontsize=8,loc="lower right")
    fig.suptitle("rsEGFP2 | a 10 ns intermediate separates local geometric readouts",fontweight="bold",fontsize=16)
    fig.savefig(folder/"state_evidence.png",dpi=170)
    plt.close(fig)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--results",type=Path,default=Path("results"))
    build(parser.parse_args().results)
