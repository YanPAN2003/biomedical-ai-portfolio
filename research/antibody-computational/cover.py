"""Render portfolio cover using actual experimental and model coordinates."""
import json,sys
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from mpl_toolkits.mplot3d.art3d import Line3DCollection
out=Path(sys.argv[1]);d=json.load(open(out/'viewer-data.json'))['9WPI'];r=next(x for x in json.load(open(out/'results.json'))['structure'] if x['pdb']=='9WPI')
fig=plt.figure(figsize=(14,7),facecolor='#0e2627');ax=fig.add_axes([.25,.02,.74,.95],projection='3d',facecolor='#0e2627')
def trace(x,col,w,alpha=1,cdr=()):
    a=np.asarray(x);ss=[];cols=[]
    for j,(p,q) in enumerate(zip(a,a[1:])):
        if np.linalg.norm(p-q)>5.6:continue
        ss.append([p,q]);cols.append('#ff83ab' if j in cdr else col)
    ax.add_collection3d(Line3DCollection(ss,colors=cols,linewidths=w,alpha=alpha))
trace(d['antigen'],'#508775',3.4,.78)
trace(d['experimental'],'#f5c17a',5,.98,d.get('cdr3_indices',[]))
trace(d['predicted'],'#6fe5df',2.1,.9)
pts=np.vstack([d['antigen'],d['experimental']]);mid=(pts.max(0)+pts.min(0))/2;rad=max(np.ptp(pts,axis=0))*.53
ax.set(xlim=(mid[0]-rad,mid[0]+rad),ylim=(mid[1]-rad,mid[1]+rad),zlim=(mid[2]-rad,mid[2]+rad));ax.set_box_aspect((1,1,1),zoom=1.65);ax.view_init(elev=14,azim=-70);ax.set_axis_off()
fig.text(.06,.82,'ANTIBODY\nCOMPUTATIONAL\nWORKBENCH',fontsize=28,fontweight='bold',color='#f5fbf7',va='top',family='DejaVu Sans')
fig.text(.06,.51,'9WPI  /  Published 2026',fontsize=14,color='#9dd9cb',weight='bold')
fig.text(.06,.44,'Experimental GFP–VHH complex\nIgFold sequence-only overlay',fontsize=12,color='#b6d4cd',linespacing=1.6)
fig.text(.06,.28,f"{r['rmsd']:.2f} Å",fontsize=38,color='#6fe5df',weight='bold')
fig.text(.06,.23,f"Cα RMSD · {r['matched']} matched residues",fontsize=11,color='#b6d4cd')
fig.text(.06,.12,'● GFP    ● Crystal VHH    ● Prediction    ● CDR3',fontsize=10,color='#e2f2eb')
fig.savefig(out/'cover.png',dpi=150,facecolor=fig.get_facecolor());plt.close(fig)
