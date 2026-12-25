"""Assemble aggregate evidence and a public, coordinate-only model viewer."""
from __future__ import annotations
import argparse,csv,collections,json,math,pathlib,re,statistics
from Bio import SeqIO,Align
from Bio.PDB import PDBParser
from Bio.SeqUtils import seq1
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

def aligned_pairs(a,b):
    al=Align.PairwiseAligner();al.mode='global';al.match_score=2;al.mismatch_score=-2;al.open_gap_score=-6;al.extend_gap_score=-.5
    blocks=al.align(a,b)[0].aligned
    return [(i,j) for (p,q),(r,s) in zip(*blocks) for i,j in zip(range(p,q),range(r,s)) if a[i]==b[j]]

def compare_reference(old,new):
    def read(p):
        with open(p) as f: return {r['sequence_id']:r for r in csv.DictReader(f,delimiter='\t')}
    a,b=read(old),read(new)
    assert len(a)==1000 and set(a)<=set(b)
    fields=['v_call','d_call','j_call','junction_aa','productive']
    changes={k:sum(a[i][k]!=b[i][k] for i in a) for k in fields}
    return dict(n=len(a),changed=changes,top_v_gene_changed=sum(a[i]['v_call'].split(',')[0].split('*')[0]!=b[i]['v_call'].split(',')[0].split('*')[0] for i in a),top_v_allele_changed=sum(a[i]['v_call'].split(',')[0]!=b[i]['v_call'].split(',')[0] for i in a),note='Paired comparison on the same 500 deterministic source cell pairs, OGRDB 2024-10 vs 2026-05; changes are sensitivity, not a known ground-truth error.')

def numbered_regions(work,structures):
    with open(work/'results/gfp_vhh_numbering.csv') as f: ann={r['Name']:r for r in csv.DictReader(f)}
    maps={}
    for st in structures:
        r=ann[st['pdb']]
        slots=[(k,v) for k,v in r.items() if re.fullmatch(r'\d+[A-Z]?',k) and v not in ('','-')]
        nr=''.join(v for _,v in slots)
        pos=[None]*len(st['sequence'])
        for i,j in aligned_pairs(nr,st['sequence']):pos[j]=slots[i][0]
        maps[st['pdb']]=pos
    return maps

def anarcii_summary(work):
    a={r['sequence_id']:r for r in csv.DictReader(open(work/'results/healthy_pairs.airr.tsv'),delimiter='\t')}
    ann=list(csv.DictReader(open(work/'results/anarcii_1000.csv')))
    success=[r for r in ann if r['Chain'] in ('H','K','L')]
    def cdr(r):
        return ''.join(v for k,v in r.items() if re.fullmatch(r'\d+[A-Z]?',k) and 105<=int(re.match(r'\d+',k).group())<=117 and v not in ('','-'))
    return dict(n=len(ann),success=len(success),no_call=len(ann)-len(success),chain_agreement=sum(r['Chain']==a[r['Name']]['locus'][-1] for r in success),cdr3_exact=sum(cdr(r)==a[r['Name']]['cdr3_aa'] for r in success),note='ANARCII 2.0.8 CPU speed mode, identical 500 pairs; no-call retained; consensus is cross-tool agreement not experimental truth.')

def antfold_summary(work):
    rows=[]
    for p in ['3K1K','3G9A','7E53','9WPI']:
        files=list((work/'results/antifold'/p).glob('*.csv'))
        if not files:continue
        with files[0].open() as f: rr=list(csv.DictReader(f))
        rr=[r for r in rr if r.get('pdb_res') and r.get('top_res')]
        if not rr: continue
        cdr=[r for r in rr if 105<=int(re.match(r'\d+',r['pdb_posins']).group())<=117]
        rows.append(dict(pdb=p,n=len(rr),native_argmax_recovery=round(sum(r['pdb_res']==r['top_res'] for r in rr)/len(rr),6),cdr3_n=len(cdr),cdr3_argmax_recovery=round(sum(r['pdb_res']==r['top_res'] for r in cdr)/len(cdr),6) if cdr else None,method='AntiFold 0.4.0 per-position top prediction (not sampled ProteinMPNN recovery)'))
    return rows

def mpnn_summary(root,structures,regions):
    rows=[]
    for st in structures:
        p=st['pdb']; f=root/p/'seqs'/(p+'_native.fa')
        refs=list(SeqIO.parse(str(f),'fasta')); assert len(refs)==17
        native=str(refs[0].seq); assert native==st['sequence'], (p,len(native),len(st['sequence']))
        baseline=sum((n/len(native))**2 for n in collections.Counter(native).values())
        for r in refs[1:]:
            d=dict(re.findall(r'(T|sample|score|seq_recovery)=([0-9.]+)',r.description));n=len(native);cand=str(r.seq)
            assert len(cand)==n
            recovery=sum(a==b for a,b in zip(native,cand))/n
            assert abs(recovery-float(d['seq_recovery']))<.00011
            region=regions[p]
            cdr3=[i for i,r in enumerate(region) if r and 105<=int(re.match(r'\d+',r).group())<=117]
            rows.append(dict(pdb=p,temp=float(d['T']),sample=int(d['sample']),recovery=round(recovery,6),cdr3_n=len(cdr3),cdr3_recovery=round(sum(native[i]==cand[i] for i in cdr3)/len(cdr3),6) if cdr3 else None,score=float(d['score']),shuffle_expected=round(baseline,6),length=n))
    return rows

def chain_coords(path,chain):
    m=PDBParser(QUIET=True).get_structure(path.stem,path)[0][chain]
    rr=[r for r in m if r.id[0]==' ' and 'CA' in r]
    return ''.join(seq1(r.resname) for r in rr),np.array([r['CA'].coord for r in rr],float),[[r.id[1],r.id[2].strip()] for r in rr]

def kabsch(mobile,target):
    c1,c2=mobile.mean(0),target.mean(0)
    u,s,v=np.linalg.svd((mobile-c1).T@(target-c2))
    fix=np.eye(3);fix[-1,-1]=np.linalg.det(u@v)
    R=u@fix@v
    return R,c1,c2

def structure_evidence(work,structures,regions):
    metrics=[]; viewer={}
    for st in structures:
        p=st['pdb']; exp=work/'data'/(p+'.pdb'); prediction=work/'results/igfold'/(p+'.pdb')
        es,ec,ei=chain_coords(exp,st['chain'])
        # Adjacent known antigen chain from PDB complex. All four are inert GFP model proteins.
        model=PDBParser(QUIET=True).get_structure(p,exp)[0]
        options=[]
        for c in model:
            ss,cc,_=chain_coords(exp,c.id)
            if len(cc)>200: options.append((float(np.min(np.linalg.norm(cc[:,None,:]-ec[None,:,:],axis=2))),c.id,cc))
        _,antigen_chain,ac=min(options,key=lambda v:v[0])
        # Match numbering from complete-backbone sequence onto all observed CA residues.
        pos=[None]*len(es)
        for i,j in aligned_pairs(st['sequence'],es):pos[j]=regions[p][i]
        cdr3=[i for i,r in enumerate(pos) if r and 105<=int(re.match(r'\d+',r).group())<=117]
        xyz=dict(antigen_chain=antigen_chain,imgt_positions=pos,cdr3_indices=cdr3,antigen=np.round(ac,3).tolist(),experimental=np.round(ec,3).tolist(),experimental_ids=ei,experimental_aa=list(es))
        if prediction.exists():
            ps,pc,pi=chain_coords(prediction,'H')
            pairs=aligned_pairs(ps,es)
            if len(pairs)<.8*len(es): raise ValueError(f'{p} insufficient alignment: {len(pairs)}/{len(es)}')
            a,b=zip(*pairs); pm,em=pc[list(a)],ec[list(b)]
            R,c1,c2=kabsch(pm,em); aligned=(pc-c1)@R+c2
            err=np.linalg.norm(aligned[list(a)]-em,axis=1)
            xyz.update(predicted=np.round(aligned,3).tolist(),pairs=[[int(i),int(j),round(float(e),3)] for (i,j),e in zip(pairs,err)])
            fw=[k for k,(i,j) in enumerate(pairs) if pos[j] and (int(re.match(r'\d+',pos[j]).group()) in list(range(1,27))+list(range(39,56))+list(range(66,105))+list(range(118,129)))]
            loop=[k for k,(i,j) in enumerate(pairs) if j in cdr3]
            fr,fc1,fc2=kabsch(pm[fw],em[fw]); local=np.linalg.norm((pm-fc1)@fr+fc2-em,axis=1)
            metrics.append(dict(pdb=p,framework_matched=len(fw),cdr3_matched=len(loop),cdr3_framework_rmsd=round(float(np.sqrt(np.mean(local[loop]**2))),4) if loop else None,matched=len(pairs),experimental=len(es),prediction=len(ps),rmsd=round(float(np.sqrt(np.mean(err**2))),4),median=round(float(np.median(err)),4),max=round(float(err.max()),4),gt2=int((err>2).sum()),method='IgFold 1.0.1, sequence-only, four models, unrefined; sequence-identical residue Kabsch C-alpha comparison.'))
        else:
            xyz.update(predicted=None,pairs=[])
            metrics.append(dict(pdb=p,status='not executed'))
        viewer[p]=xyz
    return metrics,viewer

def plot(q,airr,design,ref,struct,out):
    plt.rcParams.update({'font.family':'DejaVu Sans','font.size':11,'axes.spines.top':False,'axes.spines.right':False,'axes.titleweight':'bold','axes.labelcolor':'#1d4037','text.color':'#1d4037','axes.edgecolor':'#adc1b8','xtick.color':'#365b50','ytick.color':'#365b50'})
    fig,axs=plt.subplots(2,2,figsize=(13,8),layout='constrained',facecolor='#f6f8f4')
    for ax in axs.flat:ax.set_facecolor('#f6f8f4')
    ax=axs[0,0]
    for i,r in enumerate(q['reads']):ax.plot(range(1,len(r['cycle_q30_pct'])+1),r['cycle_q30_pct'],lw=2.2,color=['#146b62','#d17b42'][i],label=f"Read {i+1}: {r['q30_pct']:.1f}%")
    ax.set(xlabel='Sequencing cycle',ylabel='Q30 bases (%)',ylim=(0,100),title='A  |  Raw paired sequencing quality'); ax.legend(frameon=False)
    ax=axs[0,1]; items=airr['v_gene_top'][:8];ax.barh([i[0] for i in items][::-1],[i[1] for i in items][::-1],color='#285e4f');ax.set(xlabel='Annotated chains',title='B  |  Germline V-family use')
    ax=axs[1,0]; h=airr['heavy_junction_length_hist'];ax.bar([int(k) for k in h],[h[k] for k in h],color='#407c6e',width=.85); ax.set(xlabel='Heavy-chain junction length (aa)',ylabel='Chains',title='C  |  Sequence diversity after annotation')
    ax=axs[1,1]
    for j,p in enumerate(['3K1K','3G9A','7E53','9WPI']):
        for k,t in enumerate([.1,.3]):
            vals=[r['recovery']*100 for r in design if r['pdb']==p and r['temp']==t]
            x=j+(-.14 if k==0 else .14)
            ax.scatter([x]*len(vals),vals,color=['#146b62','#d17b42'][k],s=25,alpha=.65)
            ax.plot([x-.09,x+.09],[np.median(vals)]*2,color='#173c35',lw=2)
        b=[r['shuffle_expected']*100 for r in design if r['pdb']==p][0];ax.scatter(j,b,marker='x',color='#738a83',s=60)
    ax.set_xticks(range(4),['3K1K','3G9A','7E53','9WPI']);ax.set(ylabel='Native residue recovery (%)',ylim=(0,105),title='D  |  Inverse-folding recovery, not affinity')
    ax.text(.01,.97,'Teal  T=0.1     Orange  T=0.3     ×  composition baseline',transform=ax.transAxes,va='top',fontsize=9)
    fig.suptitle('ANTIBODY COMPUTATIONAL WORKBENCH | Real evidence',fontsize=17,fontweight='bold')
    fig.savefig(out/'evidence.png',dpi=160,facecolor=fig.get_facecolor());plt.close(fig)

def main():
    ap=argparse.ArgumentParser();ap.add_argument('work',type=pathlib.Path);ap.add_argument('out',type=pathlib.Path);a=ap.parse_args(); w=a.work;o=a.out;o.mkdir(parents=True,exist_ok=True)
    q=json.load(open(w/'results/raw_qc.json')); ar=json.load(open(w/'results/airr_metrics.json')); st=json.load(open(w/'results/backbones/structures.json'))
    ref=compare_reference(w/'results/reference_2024.airr.tsv',w/'results/healthy_pairs.airr.tsv')
    reg=numbered_regions(w,st)
    inv=mpnn_summary(w/'results/mpnn',st,reg)
    metrics,view=structure_evidence(w,st,reg)
    result=dict(raw_qc=q,airr=ar,reference_sensitivity=ref,anarcii=anarcii_summary(w),proteinmpnn=inv,antifold=antfold_summary(w),structure=metrics)
    (o/'results.json').write_text(json.dumps(result,indent=2));(o/'viewer-data.json').write_text(json.dumps(view,separators=(',',':')))
    plot(q,ar,inv,ref,metrics,o)
    print(json.dumps(dict(raw=q['paired_reads'],airr=ar['rows'],changes=ref['changed'],structure=metrics,design=[dict(pdb=p,temp=t,median=round(statistics.median(r['recovery'] for r in inv if r['pdb']==p and r['temp']==t),4)) for p in view for t in [.1,.3]]),indent=2))
if __name__=='__main__':main()
