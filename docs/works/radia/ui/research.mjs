import {t,label,explain,fmt,count,titleOf,planeName,esc,intensity} from './text.mjs';
import {btn,$,row,pill,options} from './widgets.mjs';
import {icon} from './icons.mjs';
import {audit} from '../lib/session.mjs';
import {histogramFocus} from '../lib/analysis.mjs';
import {apply,at,det,unit,col,orientation} from '../lib/geometry.mjs';
import {segPanel,segAction,segChange,segRange,segmentSync,readySeg,maskInfo} from './segment.mjs';
import {initRegistration,registrationPanel,regAction} from './align.mjs';
export {prompt,stroke,undo,freeInference} from './segment.mjs';

export function issues(s) {
  const items=[...s.v.warnings];
  if(s.summary?.touch||s.record?.cropEdge)items.push('edge');
  if(s.record?.nonMonotone)items.push('promptReview');
  if(s.record?.method==='shift'&&s.record.parameters.deltaIJK[0])items.push('simShift');
  if(s.mask&&!s.summary?.count)items.push('emptyMask');
  if(s.reg?.result&&!Number.isFinite(s.reg.result.final.score))items.push('overlap');
  if(s.reg?.residual?.mean>2)items.push('residual');
  if(s.record?.method==='sam'&&s.record?.parameters?.usesReferenceCrop)items.push('guided');
  return items;
}
const issueText=k=>({
  promptReview:t('负点未使前景减少。请复核局部轮廓。','An exclusion did not reduce foreground. Check local boundaries.'),
  simShift:t('已对体模掩膜注入平移。体积相同仍可能存在空间错位。','An offset was applied to the phantom mask. Equal volumes can still be misaligned.'),
  edge:t('掩膜触及裁剪边界，检查是否截断。','A mask meets a crop boundary. Check for truncation.'),
  emptyMask:t('工作掩膜为空。','The working mask is empty.'),
  residual:t('模拟配准平均位置误差超过 2 mm。','Mean error in simulated registration exceeds 2 mm.'),
  guided:t('此例用参考标注定义了模型裁剪框。','This model crop uses the reference annotation.')
}[k]||explain(k));
function histogram(s) {
  const h=s.stats.hist;
  const top=Math.max(...h);
  const bars=Array.from(h,(x,i)=>'M'+(i*2+1)+' 54V'+(54-53*Math.sqrt(x/top)).toFixed(1)).join(' ');
  return '<div class="hist"><svg viewBox="0 0 256 56" aria-label="'+t('灰度直方图','Intensity histogram')+'" role="img"><path d="'+bars+'" stroke="#6cbbba" stroke-width="1.65"/></svg><div><span>'+fmt(s.stats.lo)+'</span><span>'+intensity(s.v)+'</span><span>'+fmt(s.stats.hi)+'</span></div></div>';
}
function measurements(s) {
  const items=s.measurements.map((m,i)=>{
    const value=m.tool==='ruler'?fmt(m.length,2)+' '+m.unit:fmt(m.area,2)+' '+m.unit+'²';
    return '<div class="measurement">'+
      '<button data-do="locateMeasure" data-val="'+i+'">'+icon(m.tool,17)+'<div><b>'+value+'</b>'+
      '<small>'+planeName(m.plane,s.v)+' · '+(m.slice+1)+(m.tool==='roi'?' · μ '+fmt(m.mean)+' ± '+fmt(m.sd):'')+'</small></div></button>'+
      btn('removeMeasure','trash',{value:i,size:16})+'</div>';
  }).join('');
  return '<section><div class="between"><h3>'+label('measure')+'</h3>'+pill(String(s.measurements.length))+'</div>'+
    (items||'<p class="note">'+t('选择测距或椭圆 ROI，在切面上拖动。','Drag on a slice with Length or Ellipse ROI.')+'</p>')+
    '<div class="buttons">'+['ruler','roi'].map(tool=>btn('tool',tool,{txt:label(tool),value:tool,on:s.tool===tool})).join('')+'</div></section>';
}
export function qcPanel(s) {
  const {v,c}=s;
  const checks=issues(s);
  const result=s.review==='pending'?t('待复核','Pending review'):label(s.review);
  return '<section><div class="between"><h3>'+esc(titleOf(c))+'</h3>'+pill(label(c.kind))+'</div><div>'+
    row(t('输入格式','Input'),v.format+(v.compression==='RLE Lossless'?' · RLE':''))+row(t('工作网格','Working grid'),v.d.join(' × '))+
    row(t('间距','Spacing'),v.spatial?v.s.map(x=>fmt(x,3)).join(' × ')+' mm':t('未标定','Uncalibrated'))+
    row(t('空间来源','Geometry'),v.form||'—')+
    (v.spatial?row(t('方向','Orientation'),[0,1,2].map(k=>orientation(unit(col(v.a,k)))).join(v.oblique?' · ':'')):'')+
    (v.spatial&&!v.single?row(t('体素体积','Voxel volume'),fmt(Math.abs(det(v.a)),5)+' mm³'):'')+
    row(t('读取耗时','Loaded in'),s.opened+' ms')+'</div>'+
    '<details class="fold"><summary>'+t('网格矩阵与坐标','Grid matrices & coordinates')+'</summary>'+
    (v.spatial?'<p class="note">'+t('工作体素到 RAS 毫米坐标','Working IJK to RAS mm')+'</p>'+
      '<pre>'+[0,1,2,3].map(k=>v.a.slice(k*4,k*4+4).map(x=>fmt(x,4).padStart(8)).join(' ')).join('\n')+'</pre>'+
      row(t('原始维度','Native shape'),v.native.d.join(' × '))+row(t('原始体素','Native IJK'),'','native-ijk'):'')+
    row(t('工作体素','Display IJK'),'','qc-ijk')+row(t('定位值','Value'),'','qc-value')+'</details></section>'+
    '<section><h3>'+label('quality')+'</h3>'+histogram(s)+
    '<div>'+row(t('强度范围','Intensity range'),v.valueRange.map(x=>fmt(x,2)).join(' … '))+
    row(t('采样熵','Sample entropy'),fmt(s.stats.entropy,3)+' bit')+
    row(t('切面拉普拉斯方差','Slice Laplacian var.'),'','qc-focus')+'</div>'+
    '<p class="note">'+t('按固定步长采样 ','Systematic sample of ')+count(s.stats.n)+
      t(' 点，128 组。直方图截于 0.5% 和 99.5%，纵轴为计数平方根。指标受窗外噪声和采集条件影响。',' voxels, 128 bins, clipped at P0.5/P99.5 with square-root heights. Values depend on noise and acquisition.')+'</p></section>'+
    measurements(s)+(s.summary?'<section>'+maskInfo(s)+'</section>':'')+
    '<section><div class="between"><h3>'+t('人工复核','Human review')+'</h3>'+pill(result,s.review==='reviewed'?'good':'caution')+'</div>'+
    '<p class="note">'+t('规则检查与工作流模拟，仅记录技术复核。','Rule checks and simulated technical review only.')+'</p>'+
    (checks.length?checks.map(k=>'<p class="issue">'+icon('warning',16)+esc(issueText(k))+'</p>').join(''):
      '<p class="check">'+icon('check',16)+t('网格和有限值检查通过','Finite intensities and valid grid')+'</p>')+
    options('review',['pending','flagged','reviewed'].map(k=>[k,label(k)]),s.review)+
    row(t('事件记录','Logged events'),String(s.audit.length))+
    btn('export','download',{txt:t('导出复核记录','Export review'),cls:'primary full'})+'</section>';
}
export async function enterMode(ctx){
  if(ctx.s.mode==='seg')await readySeg(ctx);
  if(ctx.s.mode==='reg')await initRegistration(ctx);
}
export function render(ctx) {
  const s=ctx.s;
  const name={seg:t('分割工具','Segmentation'),reg:t('图像配准','Registration'),qc:t('质控与复核','Quality review')}[s.mode];
  $('#inspector').setAttribute('aria-label',name);
  $('#inspector').innerHTML='<div class="panel-head"><strong>'+name+'</strong>'+
    btn('panelHide','close',{tip:t('收起面板','Hide panel')})+'</div><div class="panel-scroll">'+
    (s.mode==='seg'?segPanel(s):s.mode==='reg'?registrationPanel(s):qcPanel(s))+'</div>';
}
export function sync(s) {
  if(s.mode==='seg')segmentSync(s);
  if(s.mode!=='qc')return;
  const map={'.qc-ijk b':s.cursor.join(' · '),'.native-ijk b':apply(s.v.native.map,s.cursor).join(' · '),
    '.qc-value b':fmt(s.v.data[at(s.v.d,s.cursor)],3)+' '+intensity(s.v)};
  for(const [sel,text] of Object.entries(map)){const e=$(sel);if(e)e.textContent=text}
  const f=$('.qc-focus b');
  if(f){
    const key=s.active+'-'+s.cursor[s.active];
    if(f.dataset.key!==key) {
      f.dataset.key=key;
      f.textContent=s.active===3?'—':fmt(histogramFocus(s.v,s.active,s.cursor[s.active]),2);
    }
  }
}
export function action(el,ctx){
  const k=el.dataset.do,s=ctx.s,v=el.dataset.val;
  if(segAction(el,ctx)||regAction(el,ctx))return true;
  if(k==='review'){s.review=v;audit(s,'review',{state:v,issues:issues(s)});s.dirty=true;ctx.updatePanel();return true}
  if(k==='removeMeasure'){
    s.measurements.splice(+v,1);audit(s,'remove-measurement',{index:+v},true);ctx.updatePanel();return true;
  }
  if(k==='locateMeasure'){
    const m=s.measurements[+v];
    s.cursor=m.p.map((value,i)=>Math.round((value+m.q[i])/2));
    s.active=m.plane;s.primary=m.plane;
    if(s.layout==='cube')s.layout='mpr';
    ctx.refresh(true);return true;
  }
  return false;
}
export async function change(el,ctx) {
  const s=ctx.s,field=el.dataset.select||el.dataset.number;
  if(el.id==='pair-file'){
    const files=[...el.files];el.value='';
    if(files.length)await initRegistration(ctx,files);
  }else if(field==='metric'&&s.reg){
    s.reg.metric=el.value;
  }else if(field?.startsWith('pose')&&s.reg) {
    if(el.validity.valid&&el.value!=='')s.reg.pending[+field.slice(4)]=+el.value;
    else ctx.updatePanel();
  }else await segChange(el,ctx);
}
export function range(field,n,ctx) {
  if(field==='mix'&&ctx.s.reg)ctx.s.reg.alpha=n/100;
  else segRange(field,n,ctx.s);
}
