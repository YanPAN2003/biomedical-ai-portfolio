import {label,t,fmt,volText,mm,count,explain,esc,intensity} from './text.mjs';
import {btn,$,selectInput,numberInput,row,options,rangeInput,pill} from './widgets.mjs';
import {requireThat,center,clamp,at} from '../lib/geometry.mjs';
import {referenceMask,maskSummary,threshold,grow,otsu,translateBinary} from '../lib/analysis.mjs';
import {audit,getAsset} from '../lib/session.mjs';
import {readNifti,checkedMask} from '../lib/nifti.mjs';
import {icon} from './icons.mjs';

function samDemo(){return false}
export function targetName(s,id=s.refId){
  if(s.localRef)return t('本地参考','Local reference');
  if(s.c.id==='mri')return label('brainMask');
  if(s.c.id==='nuclei')return label('nuclei');
  if(s.c.id==='phantom')return label('sphere');
  return label(id);
}
function available(s) {
  return [...(s.c.id==='phantom'?['shift']:[]),'grow','threshold','paint'];
}
export async function readySeg(ctx){
  const s=ctx.s;
  if(!available(s).includes(s.method))s.method='threshold';
  if(s.mask)s.showMask=true;
  ctx.updatePanel();
}
function setReference(s,id) {
  s.refId=id;
  s.ref=referenceMask(s.labels,id);
  s.localRef=false;
  if(s.mask)s.summary=maskSummary(s.v,s.mask,s.ref);
  if(s.record&&s.baseline)s.record.baselineDice=maskSummary(s.v,s.baseline,s.ref).dice;
}
function clearPrediction(s,keepRoi=false) {
  s.mask=s.baseline=s.score=s.band=s.summary=s.record=null;s.newTarget=false;
  s.maskView='mask';s.history=[];s.points=[];s.showBox=false;
  s.paintCount++;
  if(!keepRoi)s.roi=null;
  if(s.camera.style==='mask')s.camera.style='surface';
  s.review='pending';
}
function commit(ctx,result,record,options={}){
  const s=ctx.s, v=s.v;
  requireThat(result.mask?.length===v.data.length,'grid');
  if(!options.keepHistory)s.history=[];
  s.mask=result.mask;s.newTarget=false;
  s.baseline=s.mask.slice();
  s.band=result.band||null;s.score=result.score||null;
  s.summary=maskSummary(v,s.mask,s.ref);
  s.maskView='mask';s.showMask=true;s.paintCount++;
  s.record={...record,backend:result.backend||'JavaScript',netMs:result.netMs,
    sensitive:result.sensitive,lowCount:result.lowCount,highCount:result.highCount,
    cropEdge:result.cropEdge||false,baselineCount:s.summary.count,baselineDice:s.summary.dice,edits:0};
  s.showBox=false;
  audit(s,'segmentation',{method:s.record.method,source:s.record.source,elapsedMs:record.ms,
    foreground:s.summary.count,dice:s.summary.dice,parameters:record.parameters},true);
  if(!s.summary.count)ctx.notify(t('结果为空。请检查阈值或重新选择提示点。','Empty mask. Review the threshold or prompt.'),true);
  ctx.updatePanel();ctx.request();
  const strip=$('.result-strip'),parent=$('.panel-scroll');
  if(strip&&parent&&parent.clientHeight<460){
    parent.scrollTop+=Math.max(0,strip.getBoundingClientRect().bottom-parent.getBoundingClientRect().bottom+18);
  }
}
export async function prompt(){return;}
function freeInference(){}
async function runMethod(ctx) {
  const s=ctx.s;
  const v=s.v;
  const name=label(s.method), start=performance.now(),method=s.method;
  const params={},cfg={method,source:'prediction',model:name,parameters:params};
  await ctx.run(name,async(signal,progress)=>{
    let result;
    if(method==='shift'&&s.c.id==='phantom'){
      const dx=s.shift??12;
      cfg.source='simulation';cfg.model='analytical sphere translation';
      params.deltaIJK=[dx,0,0];params.deltaRasMm=[dx*v.s[0],0,0];
      result={mask:translateBinary(s.labels,v.d,params.deltaIJK)};
    }else if(method==='grow'||method==='threshold'){
      cfg.source='algorithm';cfg.model=method;
      params.interval=s.range.slice();
      if(method==='grow')params.seed=s.cursor.slice();
      result={mask:method==='grow'?grow(v,s.cursor,...s.range):threshold(v.data,...s.range)};
    } else return;
    if(signal.aborted||ctx.s!==s)return;
    cfg.ms=Math.round(performance.now()-start);
    s.points=[];commit(ctx,result,cfg);
    if(method==='shift'){s.maskView='diff';s.cursor=[60,65,48];ctx.updatePanel()}

  },'model');
}
export function stroke(ctx,changed,tool) {
  const s=ctx.s;
  s.history.push({type:'stroke',changed:Uint32Array.from(changed),value:tool==='brush'?1:0});
  if(s.history.length>120)s.history.shift();
  if(!s.record)s.record={method:'paint',source:'manual',parameters:{},edits:0,baselineCount:0};
  s.record.edits++;s.paintCount++;
  s.summary=maskSummary(s.v,s.mask,s.ref);
  audit(s,'manual-edit',{tool,changed:changed.length,plane:s.active,radius:s.brushSize,foreground:s.summary.count},true);
  ctx.updatePanel();
}
export function undo(ctx) {
  const s=ctx.s;
  if(s.mode!=='seg'||!s.history.length)return false;
  const last=s.history.pop();
  if(last.type==='stroke'){
    for(const i of last.changed)s.mask[i]=1-last.value;
    s.record.edits--;s.paintCount++;
    s.maskView='mask';s.showMask=true;
    s.summary=maskSummary(s.v,s.mask,s.ref);
  }
  audit(s,'undo',{type:last.type},true);ctx.updatePanel();ctx.request();return true;
}
function runButton(s) {
  const txt=s.method==='shift'?t('比较空间重叠','Compare overlap'):
    s.method==='grow'?t('从定位点生长','Grow from cursor'):t('生成掩膜','Create mask');
  return btn('runModel','seg',{txt,tip:txt,cls:'primary full'});
}
function modelControls(s) {
  const name=label(s.method);
  if(s.method==='shift'){
    const dx=s.shift??12;
    return '<p class="note">'+t('把半径 20 mm 的球体掩膜沿 R 轴平移，再和原球体比较。灰度影像保持不变。','Move the 20 mm radius sphere mask along R. The phantom image stays fixed.')+'</p>'+
      rangeInput('shift',t('向右平移','Rightward shift'),dx,0,24,1,' vx')+runButton(s)+
      (s.record?.method==='shift'?'<div>'+row(t('已施加位移','Applied shift'),fmt(s.record.parameters.deltaRasMm[0],2)+' mm')+
          row(t('工作 / 参考体素','Working / reference'),count(s.summary.count)+' / '+count(s.summary.reference))+
          row('IoU',fmt(s.summary.iou,4))+'</div>':'');
  }
  if(s.method==='paint')return '<p class="note">'+t('选择画笔，在任一切面拖动画出二值掩膜。','Choose the brush and drag on any slice to draw a binary mask.')+'</p>';
  const [low,high]=s.v.valueRange;
  return (s.method==='grow'?'<div>'+row(t('定位点','Seed'),s.cursor.join(' · '),'seed-ijk')+
    row(t('当前值','Intensity'),fmt(s.v.data[at(s.v.d,s.cursor)],2)+' '+intensity(s.v),'seed-value')+'</div>'+
    '<p class="note">'+t('用定位工具点选目标，保留阈值范围内的相连体素。','Place the cursor inside the target. Only face-connected voxels within the interval are retained.')+'</p>':'')+
    '<div class="numbers">'+numberInput('low',t('下限','Lower'),fmt(s.range[0],4),-1e15,1e15)+
    numberInput('high',t('上限','Upper'),fmt(s.range[1],4),-1e15,1e15)+btn('otsu','window',{tip:t('用大津法设置下限','Set lower bound with Otsu'),txt:'Otsu'})+'</div>'+runButton(s);
}
export function maskInfo(s) {
  if(!s.record||!s.summary)return '';
  const m=s.summary,r=s.record;
  const src=r.edits?t('已修订','Edited'):r.source==='prediction'?t('预测','Prediction'):
    r.source==='simulation'?t('模拟','Simulation'):r.source==='manual'?t('手绘','Manual'):r.source==='file'?t('导入','Imported'):t('算法输出','Algorithm');
  const meta=r.method==='sam'?('SAM-Med3D · '+(r.parameters.usesReferenceCrop?t('参考框','Reference box'):t('自选框','User crop'))):
    r.method==='file'?t('外部掩膜','External mask'):label(r.method);
  return '<div class="between"><h3>'+esc(meta)+'</h3>'+pill(src,'good')+'</div>'+
    '<div>'+row(m.ml!=null?t('体积','Volume'):t('前景','Foreground'),volText(m),'accent')+
    (m.ml!=null||m.mm2!=null?row(t('体素数','Voxels'),count(m.count)):'')+
    (m.count?row(t('均值 ± 标准差','Mean ± SD'),fmt(m.mean)+' ± '+fmt(m.sd)+' '+intensity(s.v)):'')+
    (m.dice!=null?row('Dice / IoU',fmt(m.dice,4)+' / '+fmt(m.iou,4)):'')+
    (r.edits?row(t('较初始体素数','Voxel change'),(m.count-r.baselineCount>0?'+':'')+count(m.count-r.baselineCount)):'')+
    (r.ms!=null?row(t('总耗时','Elapsed'),fmt(r.ms)+' ms'):'')+'</div>'+
    (s.ref?'<p class="note">'+t('当前参考 · ','Compared to ')+esc(targetName(s))+t('，仅本例。',' on this example only.')+'</p>':'')+
    (m.touch||r.cropEdge?'<p class="note warn">'+t('掩膜触及图像或裁剪边缘，体积可能不完整。','Mask touches a volume or crop edge. Volume may be incomplete.')+'</p>':'')+
    (r.sensitive!=null?'<details class="fold"><summary>'+t('阈值敏感性','Threshold sensitivity')+'</summary>'+
      '<p class="note">'+(r.method==='tiny'?t('概率阈值 ±0.05','Probability cutoff ±0.05'):t('原始输出阈值 ±0.5','Logit cutoff ±0.5'))+
      t('。区间基于初始预测，不能解释为置信区间。','. Based on the initial prediction. This is not a confidence interval.')+'</p>'+
      row(t('前景数范围','Foreground range'),count(r.highCount)+' – '+count(r.lowCount))+
      row(t('敏感区','In band'),count(r.sensitive))+'</details>':'');
}
function resultStrip(s) {
  const m=s.summary;
  if(!m||!s.record)return '';
  const tag=s.record.edits?t('修订后','Edited'):s.record.source==='prediction'?t('预测','Prediction'):
    s.record.source==='file'?t('已导入','Imported'):t('工作掩膜','Working mask');
  return '<div class="result-strip" role="status"><span>'+tag+' · <b>'+volText(m)+'</b></span><span>'+
    (m.dice!=null?'Dice <b>'+fmt(m.dice,4)+'</b>':count(m.count)+' vx')+'</span></div>';
}
export function segPanel(s) {
  const has=!!s.mask;
  const views=[...(has?[['mask',label('mask')]]:[]),...(s.baseline?[['original',label('original')]]:[]),
    ...(s.ref?[['reference',label('reference')]]:[]),...(s.ref&&has?[['diff',label('diff')]]:[]),
    ...(s.band?[['band',label('band')]]:[])];
  return '<section>'+selectInput('method',t('分割方法','Method'),available(s).map(k=>[k,label(k)]),s.method)+
    modelControls(s)+resultStrip(s)+'</section>'+
    '<section><div class="between"><h3>'+t('显示与修订','Overlay & edit')+'</h3>'+
    btn('visible',s.showMask?'eye':'eyeOff',{tip:s.showMask?label('eyeOff'):label('eye'),disabled:!views.length})+'</div>'+
    (s.c.refIds.length>1&&s.method!=='sam'&&!s.localRef?selectInput('ref',label('reference'),s.c.refIds.map(id=>[id,label(id)]),s.refId):'')+
    (views.length?selectInput('layer',t('显示图层','Overlay'),[['source',label('source')],...views],s.showMask&&(s.mask||s.maskView==='reference')?s.maskView:'source',true):'')+
    (s.maskView==='diff'&&s.showMask?'<div class="legend"><span>'+t('重叠','Match')+'</span><span>'+t('仅参考','Reference')+'</span><span>'+t('仅工作掩膜','Working only')+'</span></div>':'')+
    (has||s.maskView==='reference'?rangeInput('opacity',label('opacity'),Math.round(s.opacity*100),0,100,1,'%'):'')+
    '<div class="buttons edit-tools">'+['brush','eraser'].map(k=>btn('tool',k,{txt:label(k),value:k,on:s.tool===k})).join('')+
    btn('undo','undo',{key:'Ctrl Z',disabled:!s.history.length})+btn('clearMask','trash',{tip:t('清除工作掩膜','Clear working mask'),disabled:!s.mask})+'</div>'+
    rangeInput('radius',t('画笔半径','Brush radius'),s.brushSize,s.v.spatial?.5:1,s.v.spatial?24:45,s.v.spatial?.5:1,' '+mm(s.v))+
    '<div class="buttons mask-load">'+btn('maskPick','folder',{txt:t('导入掩膜','Load mask'),value:'work',size:16})+
    btn('maskPick','layers',{txt:t('载入参考','Load reference'),value:'reference',size:16})+'</div></section>'+
    (has?'<section>'+maskInfo(s)+btn('export','download',{txt:t('导出结果','Export results'),cls:'outlined full'})+'</section>':'');
}
export function segAction(el,ctx) {
  const s=ctx.s,k=el.dataset.do,val=el.dataset.val;
  if(k==='runModel'){
    if(s.record?.edits||s.record?.source==='file'){
      confirmOverwrite(ctx,()=>runMethod(ctx));
    }else runMethod(ctx).catch(e=>ctx.notify(explain(e.code||'model'),true));
    return true;
  }
  if(k==='box'){s.showBox=!s.showBox;ctx.updatePanel();return true}
  if(k==='clearMask'){
    confirmOverwrite(ctx,()=>{
      clearPrediction(s,samDemo(s));s.showBox=samDemo(s)&&s.method==='sam';
      audit(s,'mask-cleared',{},true);ctx.updatePanel();
    });return true;
  }
  if(k==='visible'){s.showMask=!s.showMask;if(!s.mask&&s.ref)s.maskView='reference';ctx.updatePanel();return true}
  if(k==='tile'){s.tile=+val;ctx.updatePanel();return true}
  if(k==='contrast'){
    if(val!==s.contrast)ctx.confirmChange(()=>ctx.load(s.c,val,()=>ctx.setMode('seg')));
    return true;
  }
  if(k==='maskPick'){const input=$('#mask-file');input.dataset.role=val;input.click();return true}
  if(k==='otsu'){
    try{s.range=[otsu(s.v.data),s.v.valueRange[1]];ctx.updatePanel()}
    catch(e){ctx.notify(explain(e.code),true)}
    return true;
  }
  return false;
}
function confirmOverwrite(ctx,action) {
  ctx.replaceMask(action);
}
export async function segChange(el,ctx) {
  const s=ctx.s,field=el.dataset.select||el.dataset.number;
  if(field==='method'){
    if(!available(s).includes(el.value))return;
    const next=el.value;
    const change=async()=>{
      if(s.mask&&next!=='paint'){clearPrediction(s);audit(s,'mask-cleared',{reason:'method'},true)}
      s.method=next;
      if(next==='shift')setReference(s,1);
      s.tool=s.method==='sam'?'plus':s.method==='paint'?'brush':'cursor';
      if(s.method!=='sam')s.showBox=false;
      if(s.method==='sam'&&s.localRef&&samDemo(s))setReference(s,s.c.targets[0]);
      await readySeg(ctx);
    };
    if(s.mask&&next!=='paint'){el.value=s.method;confirmOverwrite(ctx,change)}
    else await change();
  }else if(field==='ref'){
    const id=el.value==='lungs'?'lungs':+el.value;
    const change=async()=>{
      if(s.method==='sam')clearPrediction(s);
      setReference(s,id);
      audit(s,'reference-changed',{label:id},!!s.mask||!!s.record);
      s.review='pending';await readySeg(ctx);
      if(s.roi&&s.method==='sam')s.cursor=s.roi.point.slice();
      ctx.updatePanel();
    };
    if(s.mask&&s.method==='sam'){el.value=s.refId;confirmOverwrite(ctx,change)}
    else await change();
  }else if(field==='layer'){
    s.showMask=el.value!=='source';
    if(s.showMask)s.maskView=el.value;
    ctx.updatePanel();
  }else if(field==='low'||field==='high'){
    if(el.value!==''&&el.validity.valid)s.range[field==='low'?0:1]=Number(el.value);
    else ctx.updatePanel();
  }else if(el.id==='mask-file'){
    const file=el.files[0],role=el.dataset.role;el.value='';
    if(!file)return;
    if(s.method==='shift'&&role==='reference'){ctx.notify(t('模拟固定使用体模参考。请先切换分割方法。','This simulation uses the phantom reference. Change methods to load your own.'),true);return}
    await ctx.run(t('核对空间网格','Checking spatial grid'),async signal=>{
      requireThat(file.size<=300*1024*1024,'budget');
      const result=checkedMask(s.v,await readNifti(await file.arrayBuffer()),{allowPixels:s.c.id==='nuclei'});
      if(signal.aborted||ctx.s!==s)return;
      const accept=()=>{
        if(role==='reference'){
          s.ref=result.data;s.localRef=true;s.maskView='reference';s.showMask=true;
          if(s.mask)s.summary=maskSummary(s.v,s.mask,s.ref);
  if(s.record&&s.baseline)s.record.baselineDice=maskSummary(s.v,s.baseline,s.ref).dice;
          audit(s,'reference-loaded',{maxLabel:result.maxLabel},true);
        }else{
          clearPrediction(s);s.method='paint';s.tool='cursor';
          commit(ctx,{mask:result.data},{method:'file',source:'file',parameters:{maxLabel:result.maxLabel}});
        }
        ctx.notify(t('网格一致。非零标签已合并为前景。','Grids match. Nonzero labels merged as foreground.'));
        ctx.updatePanel();
      };
      if(role==='work'&&s.mask)confirmOverwrite(ctx,accept);else accept();
    },'label');
  }
}
export function segRange(field,n,s) {
  if(field==='shift')s.shift=n;
  else if(field==='cut')s.cut=n/100;
  else if(field==='opacity')s.opacity=n/100;
  else if(field==='radius')s.brushSize=n;
}
export function segmentSync(s){
  const a=$('.seed-ijk b'),v=$('.seed-value b');
  if(a)a.textContent=s.cursor.join(' · ');
  if(v)v.textContent=fmt(s.v.data[at(s.v.d,s.cursor)],2)+' '+intensity(s.v);
}
export {freeInference};
