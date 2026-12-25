(() => {
'use strict';
const $=id=>document.getElementById(id), canvas=$('structure'), ctx=canvas.getContext('2d'), select=$('pdb-select');
let data, results, scene, rx=.37, ry=-.7, zoom=1, chosen=-1, projected=[], moving=false, last=null, dragged=0;
const colors={antigen:'#548d79',experiment:'#f3bd6e',prediction:'#6fe4de',cdr:'#f78daf'};
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const isZh=()=>document.documentElement.lang.startsWith('zh');
const tx=(zh,en)=>isZh()?zh:en;
function labelScene(){ $('scene-caption').textContent=select.value==='9WPI'?tx('2026 晶体结构 · GFP–VHH','2026 crystal structure · GFP–VHH'):tx('晶体结构参照 · GFP–VHH','Crystallographic reference · GFP–VHH'); }
function clearSelectionText(){ $('residue-label').textContent=tx('选择残基','Select a residue');$('residue-error').textContent=tx('点击三维构象或残基误差轨迹。','Select a residue on the 3D structure or error track.'); }
function heat(e){if(e===undefined)return '#466860'; const f=clamp(e/3,0,1);return `rgb(${Math.round(55+197*f)},${Math.round(185-72*f)},${Math.round(159-80*f)})`}
function draw(){
 if(!scene)return;
 const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
 if(rect.width<1||rect.height<1)return;
 const w=rect.width,h=rect.height;
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const all=$('show-antigen').checked?scene.experimental.concat(scene.antigen):scene.experimental;
 const center=[0,1,2].map(k=>all.reduce((z,v)=>z+v[k],0)/all.length);
 const radius=Math.max(...all.map(v=>Math.hypot(v[0]-center[0],v[1]-center[1],v[2]-center[2])));
 const scale=Math.min(w,h)*.39/radius*zoom;
 const sx=Math.sin(rx),cx=Math.cos(rx),sy=Math.sin(ry),cy=Math.cos(ry);
 function project(p){let [a,b,c]=p.map((v,k)=>v-center[k]);let xx=a*cy+c*sy,zz=-a*sy+c*cy;let yy=b*cx-zz*sx;zz=b*sx+zz*cx;const depth=1+zz/radius*.15;return [w/2+xx*scale*depth,h*.53-yy*scale*depth,zz,depth]}
 let segments=[];
 function line(points,color,width,kind){
   const p=points.map(project); for(let i=0;i<p.length-1;i++){
      if(Math.hypot(...points[i].map((v,k)=>v-points[i+1][k]))>5.6)continue;
      const c=(kind==='experiment'&&$('show-cdr').checked&&scene.cdr3_indices?.includes(i))?colors.cdr:color;
      segments.push({a:p[i],b:p[i+1],z:(p[i][2]+p[i+1][2])/2,c,w:width});
   }return p;
 }
 if($('show-antigen').checked)line(scene.antigen,colors.antigen,5,'antigen');
 projected=$('show-native').checked?line(scene.experimental,colors.experiment,5.6,'experiment'):[];
 if($('show-pred').checked&&scene.predicted)line(scene.predicted,colors.prediction,2.4,'prediction');
 segments.sort((a,b)=>a.z-b.z);
 ctx.lineCap='round';ctx.lineJoin='round';
 for(const s of segments){ctx.globalAlpha=.38+.52*clamp((s.z/radius+1)/2,0,1);ctx.strokeStyle=s.c;ctx.lineWidth=s.w*zoom*s.a[3];ctx.beginPath();ctx.moveTo(s.a[0],s.a[1]);ctx.lineTo(s.b[0],s.b[1]);ctx.stroke()}
 ctx.globalAlpha=1;
 if(chosen>=0&&projected[chosen]){let p=projected[chosen];ctx.shadowColor='#f8f1dc';ctx.shadowBlur=13;ctx.fillStyle='#fff5ca';ctx.beginPath();ctx.arc(p[0],p[1],6.5,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#e4fffa';ctx.lineWidth=1;ctx.beginPath();ctx.arc(p[0],p[1],11,0,Math.PI*2);ctx.stroke()}
}
function choose(i){
 chosen=i;
 const id=scene.experimental_ids[i], e=scene.pairs.find(p=>p[1]===i)?.[2], imgt=scene.imgt_positions?.[i];
 $('residue-label').textContent=`${scene.experimental_aa[i]} ${id[0]}${id[1]||''}${imgt?' · IMGT '+imgt:''}`;
 $('residue-error').textContent=e===undefined?tx('预测坐标未匹配','Unmatched prediction coordinate'):tx('局部 Cα 偏差：','Local Cα deviation: ')+e.toFixed(3)+' Å';
 [...$('residue-strip').children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i?'true':'false'));draw()
}
function setScene(){
 scene=data[select.value];chosen=-1;rx=.37;ry=-.7;zoom=1;
 $('scene-id').textContent=select.value;
 labelScene();
 const s=results.structure.find(r=>r.pdb===select.value);
 $('rmsd').textContent=s?.rmsd!==undefined?s.rmsd.toFixed(2):'N/A';$('matched').textContent=s?.matched??'N/A';$('over2').textContent=s?.gt2??'N/A';
 $('show-pred').disabled=!scene.predicted;
 clearSelectionText();
 const strip=$('residue-strip');strip.replaceChildren();
 const errorMap=new Map(scene.pairs.map(p=>[p[1],p[2]]));
 scene.experimental.forEach((_,i)=>{const b=document.createElement('button');const e=errorMap.get(i);b.style.background=heat(e);b.title=`Residue ${scene.experimental_ids[i].join('')}: ${e===undefined?'no match':e+' Å'}`;b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed','false');b.onclick=()=>choose(i);strip.append(b)})
 draw()
}
canvas.addEventListener('pointerdown',e=>{moving=true;dragged=0;last=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!moving)return;const dx=e.clientX-last[0],dy=e.clientY-last[1];dragged+=Math.abs(dx)+Math.abs(dy);ry+=dx*.009;rx+=dy*.009;last=[e.clientX,e.clientY];draw()});
canvas.addEventListener('pointerup',e=>{moving=false;if(dragged>5||!projected.length)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=18,idx=-1;projected.forEach((p,i)=>{const d=Math.hypot(p[0]-x,p[1]-y);if(d<best){best=d;idx=i}});if(idx>=0)choose(idx)});
canvas.addEventListener('pointercancel',()=>moving=false);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.5,3.2);draw()},{passive:false});
$('zoom-in').onclick=()=>{zoom=clamp(zoom*1.18,.5,3.2);draw()};$('zoom-out').onclick=()=>{zoom=clamp(zoom/1.18,.5,3.2);draw()};$('reset').onclick=()=>{rx=.37;ry=-.7;zoom=1;draw()};
['show-antigen','show-native','show-pred','show-cdr'].forEach(id=>$(id).onchange=draw);
select.onchange=setScene;new ResizeObserver(draw).observe(canvas);
function median(x){let y=[...x].sort((a,b)=>a-b);return y.length%2?y[Math.floor(y.length/2)]:(y[y.length/2-1]+y[y.length/2])/2}
function table(){
 for(const [id,value] of [['raw-count',results.raw_qc.paired_reads],['airr-count',results.airr.rows],['paired-count',results.airr.pairs.one_H_one_L],['mpnn-count',results.proteinmpnn.length],['reference-n',results.reference_sensitivity.n],['v-changes',results.reference_sensitivity.changed.v_call],['junction-changes',results.reference_sensitivity.changed.junction_aa]])$(id).textContent=value.toLocaleString('en-US');
 for(const r of results.structure){let tr=document.createElement('tr');const med=[.1,.3].map(t=>(100*median(results.proteinmpnn.filter(x=>x.pdb===r.pdb&&x.temp===t).map(x=>x.recovery))).toFixed(1)+'%').join(' / ');
 for(const value of [r.pdb,r.matched??'N/A',r.rmsd?.toFixed(3)??'N/A',r.gt2??'N/A',r.cdr3_framework_rmsd?.toFixed(3)??'N/A',med]){let td=document.createElement('td');td.textContent=value;tr.append(td)}$('structure-table').append(tr)}
 modernEvidence();
}
function modernEvidence(){
 const box=$('modern-evidence');box.replaceChildren();
 if(results.anarcii){const a=results.anarcii,p=document.createElement('p');p.textContent=tx('ANARCII 2.0.8（2026 抗体语言模型）· 编号覆盖 '+a.success+'/'+a.n+'；重轻链分类一致性 '+a.chain_agreement+'/'+a.success+'；CDR3 氨基酸一致性 '+a.cdr3_exact+'/'+a.success+'；未分配序列 '+a.no_call+' 条。','ANARCII 2.0.8 (2026 antibody language model) · numbering coverage '+a.success+'/'+a.n+'; chain concordance '+a.chain_agreement+'/'+a.success+'; CDR3 amino-acid concordance '+a.cdr3_exact+'/'+a.success+'; '+a.no_call+' unassigned sequence.');box.append(p)}
 if(results.antifold?.length){const p=document.createElement('p');p.textContent=tx('AntiFold 0.4.0 · 逐位点最大似然天然残基恢复率（全骨架 / CDR3）：','AntiFold 0.4.0 · per-site maximum-likelihood native-residue recovery (whole backbone / CDR3): ')+results.antifold.map(r=>r.pdb+' '+(100*r.native_argmax_recovery).toFixed(1)+'% / '+(100*r.cdr3_argmax_recovery).toFixed(1)+'%').join(' · ')+'.';box.append(p)}
}
window.addEventListener('portfolio:language',()=>{if(!results||!scene)return; labelScene(); if(chosen>=0)choose(chosen);else clearSelectionText();modernEvidence();});
Promise.all([fetch('viewer-data.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}),fetch('results.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()})]).then(([d,r])=>{data=d;results=r;setScene();table()}).catch(e=>{$('scene-caption').textContent='Viewer data unavailable: '+e.message});
})();
