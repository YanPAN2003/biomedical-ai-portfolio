import {label,t,esc,fmt} from './text.mjs';
import {btn,$,selectInput,numberInput,row,options,rangeInput,pill} from './widgets.mjs';
import {getAsset,fromFiles,audit} from '../lib/session.mjs';
import {readNifti} from '../lib/nifti.mjs';
import {distribution,autoWindow} from '../lib/analysis.mjs';
import {requireThat,center,apply,norm,sub,mul} from '../lib/geometry.mjs';
import {poseMatrix,geometricCenter} from '../lib/registration.mjs';

const zeros=()=>[0,0,0,0,0,0];
const pack=v=>({data:v.data,d:v.d,a:v.a,inv:v.inv,s:v.s,valueRange:v.valueRange});
const scoreValue=n=>Number.isFinite(n)?fmt(n,4):'—';
function workerCall(data,signal,progress) {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('../lib/align-worker.mjs',import.meta.url),{type:'module'});
    function end(){
      signal.removeEventListener('abort',cancel);worker.terminate();
    }
    function cancel(){end();reject(new DOMException('Cancelled','AbortError'))}
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>{
      if('progress' in data){progress(data.progress);return}
      end();
      if(data.error)reject(Object.assign(new Error(data.error),{code:data.error}));
      else resolve(data);
    };
    worker.onerror=()=>{end();reject(new Error('worker'))};
    worker.postMessage(data);
    if(signal.aborted)cancel();
  });
}
function setup(moving,kind,source,win,inject) {
  const metric=source==='simulation'?'ncc':'nmi';
  return {moving,kind,metric,source,inject,params:zeros(),display:'blend',alpha:.55,
    window:win,resliced:null,result:null,pending:zeros(),elapsed:0};
}
function simulate(v,crossContrast) {
  const [dx,dy,dz]=v.s;
  return crossContrast?[8,-6,4,0,0,0]:[6*dx,-4*dy,3*dz,0,0,0];
}
function errorCheck(f,r) {
  if(!r.inject)return null;
  const net=mul(r.result.forward,poseMatrix(r.inject,geometricCenter(r.moving)));
  const rows=[];
  for(const frac of [.25,.5,.75]) for(const x of [.25,.5,.75])for(const y of [.25,.5,.75]) {
    const p=apply(f.a,[x*(f.d[0]-1),y*(f.d[1]-1),frac*(f.d[2]-1)]);
    rows.push(norm(sub(apply(net,p),p)));
  }
  return {mean:rows.reduce((a,b)=>a+b,0)/rows.length,max:Math.max(...rows),points:rows.length};
}
async function compute(ctx,s,r,operation,signal,progress) {
  const begin=operation==='reset'?zeros():(operation==='manual'?r.pending:r.params).slice();
  const {pixels,result,elapsed}=await workerCall({
    f:pack(s.v),m:pack(r.moving),inject:r.inject,params:begin,metric:r.metric,kind:r.kind,operation
  },signal,n=>progress(t('优化配准参数 ','Optimizing pose ')+Math.round(n*100)+'%'));
  if(signal.aborted||ctx.s!==s)return;
  const state={...r,result,params:result.params.slice(),pending:result.params.slice(),elapsed,resliced:pixels};
  state.residual=errorCheck(s.v,state);
  s.reg=state;
  audit(s,'registration',{operation,source:r.source,params:state.params,metric:r.metric,
    elapsedMs:Math.round(elapsed),score:result.final.score,residual:state.residual},operation==='estimate'||operation==='manual');
  if(operation==='estimate'&&!result.improved)toastNoChange(ctx);
  ctx.updatePanel();ctx.request();
}
function toastNoChange(ctx){ctx.notify(t('没有找到更优位姿，已保留原位置。','No better pose found. Initial alignment retained.'))}
export async function initRegistration(ctx,files=null,clean=false){
  const s=ctx.s,v=s.v;
  if(!files&&s.reg&&!clean)return;
  if(!v.spatial||v.single)return;
  await ctx.run(t('构建对照体积','Preparing the moving image'),async(signal,progress)=>{
    let r;
    if(files){
      const moving=await fromFiles(files);
      requireThat(moving.spatial&&!moving.single,'volume');
      const win=moving.win||autoWindow(distribution(moving.data),moving.valueRange);
      r=setup(moving,'rigid','local',win,null);
    } else if(s.c.id==='mri'){
      const contrast=s.contrast==='t1'?'t2':'t1';
      const moving=await readNifti(await getAsset('data/'+contrast+'.nii.gz',signal),{modality:'MR'});
      r=setup(moving,'translation',contrast,contrast==='t2'?[214,100]:[245,126],simulate(v,true));
    }else{
      r=setup(v,'translation','simulation',s.win.slice(),simulate(v,false));
    }
    if(!signal.aborted)await compute(ctx,s,r,'reset',signal,progress);
  },'overlap');
}
export function registrationPanel(s) {
  if(!s.v.spatial||s.v.single)return '<section><p class="note">'+t('仅对有毫米坐标的三维影像开放。选择脑部 MRI 可对照 T1 与 T2。','Open a calibrated 3D volume. Brain MRI includes T1 and T2.')+'</p>'+
    btn('switchMRI','layers',{txt:t('打开脑部 MRI','Open brain MRI'),cls:'primary'})+'</section>';
  const r=s.reg;
  const entry=btn('pair','folder',{txt:t('导入浮动图','Load moving image'),cls:'outlined full'});
  if(!r)return '<section>'+entry+btn('simulate','reg',{txt:t('建立演示配准对','Load demo pair')})+'</section>';
  const simulation=r.source==='simulation', paired=r.source==='t1'||r.source==='t2';
  const name=paired?r.source.toUpperCase():simulation?t('同卷副本','Same volume'):t('本地影像','Local image');
  const vector=x=>x.map(n=>fmt(n,2)).join('  ');
  const method=r.metric.toUpperCase(),res=r.result;
  const dims=['X','Y','Z','Rx','Ry','Rz'];
  return '<section><div class="between"><h3>'+t('配准影像对','Image pair')+'</h3>'+
    pill(r.source==='local'?t('本地','Local'):r.inject?t('模拟错位','Simulated offset'):t('原网格','Native grid'),r.inject?'caution':'')+
    '</div><div>'+row(label('fixed'),paired?s.contrast.toUpperCase():s.v.modality+' · '+s.c.series)+
    row(label('moving'),name)+(r.inject?row(t('注入位移','Injected shift'),vector(r.inject.slice(0,3))+' mm'):'')+
    '</div>'+entry+'<div class="text-actions">'+
    (r.source==='local'?btn('simulate','reset',{txt:t('恢复示例配对','Restore demo pair')}):
      btn('inject','reg',{txt:r.inject?t('移除模拟错位','Remove displacement'):t('注入模拟错位','Inject displacement')}))+
    (paired||s.c.custom?'':btn('switchMRI','layers',{txt:t('T1 / T2 示例','T1 / T2 demo')}))+'</div></section>'+
    '<section><h3>'+t('对齐设置','Alignment')+'</h3>'+
    options('regkind',[['translation',t('三轴平移','Translate')],['rigid',t('六自由度刚体','Rigid · 6 DOF')]],r.kind)+
    selectInput('metric',t('相似度','Similarity'),[['nmi',t('归一化互信息 · NMI','Normalized MI')],['ncc',t('归一化互相关 · NCC','Correlation · NCC')]],r.metric)+
    btn('estimate','reg',{txt:t('运行配准','Run registration'),cls:'primary full'})+
    '<div>'+row(res.metric.toUpperCase(),scoreValue(res.initial.score)+'  /  '+scoreValue(res.final.score),'accent')+
    row(t('重叠采样','Sample overlap'),fmt(res.final.overlap*100)+'%')+
    row(t('平移 · mm','Shift · mm'),vector(r.params.slice(0,3)))+
    row(t('旋转 · °','Rotation · °'),vector(r.params.slice(3)))+
    (r.residual?row(t('27 点平均残差','Mean error · 27 pts'),fmt(r.residual.mean,3)+' mm','accent'):'')+
    row(t('计算时间','Compute'),fmt(r.elapsed/1000,2)+' s')+'</div>'+
    '<p class="note">'+t('分数按配准前 / 后排列。变换方向为浮动图到固定图。','Scores show before / after. Transform maps moving to fixed.')+'</p></section>'+
    '<section><h3>'+t('复核对齐','Inspect alignment')+'</h3>'+
    options('regview',[['blend',label('blend')],['checker',label('checker')],['difference',t('差值','Diff')]],r.display)+
    (r.display==='blend'?rangeInput('mix',t('浮动图占比','Moving opacity'),Math.round(r.alpha*100),0,100,1,'%'):'')+
    '<div class="buttons">'+btn('regview','one',{txt:label('fixed'),value:'fixed',on:r.display==='fixed'})+
    btn('regview','one',{txt:label('moving'),value:'moving',on:r.display==='moving'})+'</div>'+
    '<details class="fold"><summary>'+t('手动调整 · mm / °','Adjust pose · mm / °')+'</summary>'+
    '<div class="pose">'+dims.map((l,k)=>numberInput('pose'+k,l,fmt(r.pending[k],3),k<3?-1e5:-180,k<3?1e5:180)).join('')+'</div>'+
    btn('manual','check',{txt:t('应用位姿','Apply pose'),cls:'outlined full'})+'</details>'+
    btn('alignReset','reset',{txt:t('重置配准','Reset pose')})+
    '<p class="note">'+t('自动配准采用局部搜索。小重叠、不同部位或大角度旋转可能失败。','Local search may fail with little overlap, different anatomy or large rotations.')+'</p></section>';
}
export function regAction(el,ctx) {
  const s=ctx.s,r=s.reg,key=el.dataset.do,val=el.dataset.val;
  if(key==='pair'){$('#pair-file').click();return true}
  if(key==='simulate'){initRegistration(ctx,null,true);return true}
  if(key==='switchMRI'){ctx.confirmChange(()=>ctx.load(ctx.mri,'t1',()=>ctx.setMode('reg')));return true}
  if(!r)return false;
  if(key==='regkind'){r.kind=val;ctx.updatePanel();return true}
  if(key==='regview'){r.display=val;ctx.updatePanel();ctx.request();return true}
  if(['estimate','alignReset','manual','inject'].includes(key)){
    const next={...r};
    if(key==='inject')next.inject=r.inject?null:simulate(s.v,r.source!=='simulation');
    const operation=key==='manual'?'manual':key==='estimate'?'estimate':'reset';
    ctx.run(t('正在配准','Aligning images'),(signal,progress)=>compute(ctx,s,next,operation,signal,progress),'overlap');
    return true;
  }
  return false;
}
