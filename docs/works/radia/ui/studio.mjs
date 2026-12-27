import {prepare} from '../lib/open.mjs';
import {CASES,fromFiles,localCase,session,audit,setWindow,restoreView} from '../lib/session.mjs';
import {measure,brush,maskSummary} from '../lib/analysis.mjs';
import {clamp,at,axes,center,sameGrid} from '../lib/geometry.mjs';
import {language,t,setLanguage,label,titleOf,planeName,explain,fmt,esc} from './text.mjs';
import {btn,$,$$,item,tipListeners,toast,modal,popup,unpop,rangeInput,numberInput} from './widgets.mjs';
import {mast,shelf,tools,planes,grid,transport,status,updateLabels,windowChoices,compact,split} from './layout.mjs';
import {paintSlice,screenPoint,drawThumb,geometry,project,unproject} from './slices.mjs';

let s, local=null, fileNumber=0, cine=0, control=null, raf=0, drag=null, preview=null;
let panel=false, later=null, engine3=null, generation=0;
let fingers=new Map(),pinch=null;
const body=document.body;
setLanguage(language);
tipListeners();

function paint(){
  raf=0;
  if(!s)return;
  for(const canvas of $$('.scan')){
    const k=Number(canvas.dataset.k);
    if(k===3){
      if(!engine3){
        import('./volume.mjs').then(m=>{engine3=m;request()}).catch(()=>toast(explain('unsupported'),true));
      } else engine3.render(canvas,s,!!drag||!!pinch);
    } else paintSlice(canvas,s,k,preview);
  }
  updateLabels(s);
  if(panel)research?.sync(s);
}
function request(){if(!raf)raf=requestAnimationFrame(paint)}
function setActive(k){
  if(k===s.active)return;
  stop();
  s.active=k;
  transport(s,false);request();
}
function stop(){
  if(cine){clearInterval(cine);cine=0;if(s)transport(s,false)}
}
function play(){
  if(cine){stop();return}
  if(s.active===3||s.v.single)return;
  cine=setInterval(()=>{const k=s.active;s.cursor[k]=(s.cursor[k]+1)%s.v.d[k];request()},1000/s.cineFPS);
  transport(s,true);
}
function animateRange(){
  for(const node of $$('input[type=range]'))node.style.setProperty('--fraction',100*(node.value-node.min)/(node.max-node.min||1)+'%');
}
let research=null, dialogs=null;
function replaceMask(action) {
  stop();later=action;
  modal(t('替换工作掩膜？','Replace the working mask?'),
    '<p>'+t('这会清除当前掩膜和相关修订历史。量测记录保留。','This clears the mask and its edit history. Measurements remain.')+'</p>'+
    '<div class="buttons">'+btn('closeDialog',null,{txt:label('cancel'),tip:label('cancel')})+
    btn('export','download',{txt:label('download'),cls:'outlined'})+
    btn('continue',null,{txt:t('确认替换','Replace'),tip:t('确认替换','Replace mask'),cls:'danger'})+'</div>');
}
const context={mri:CASES.find(c=>c.id==='mri'),replaceMask,get s(){return s},request,refresh,updatePanel,selectTool,activate,setMode,run,notify:toast,
  pick:()=>$('#files').click(),load,confirmChange,importFiles,paint,openDialog:async name=>showDialog(name),setPanel};
function updatePanel(rebuild=true) {
  if(!s)return;
  $('#inspector').hidden=!panel;
  body.classList.toggle('has-panel',panel);
  if(panel&&research&&rebuild){
    const focused=$('#inspector').contains(document.activeElement)?document.activeElement:null;
    const old=$('.panel-scroll')?.scrollTop||0;
    research.render(context);
    if($('.panel-scroll'))$('.panel-scroll').scrollTop=old;
    if(focused) {
      const focus=$$('#inspector button, #inspector select, #inspector input').find(node=>
        !node.disabled&&node.localName===focused.localName&&
        ['do','val','select','number','range'].every(key=>node.dataset[key]===focused.dataset[key]));
      if(focus)focus.focus({preventScroll:true});
    }
  }
  animateRange();request();
}
function setPanel(open) {
  panel=open;updatePanel();tools(s);request();
}
function hideShelf(){
  body.classList.remove('rail-open');
  $('#shade').hidden=true;
}
function toggleShelf(){
  if(split()||(panel&&innerWidth<1380)) {
    const visible=body.classList.toggle('rail-open');
    $('#shade').hidden=!visible;
    if(visible)$('#shelf .current')?.scrollIntoView({block:'nearest'});
  } else {hideShelf();body.classList.toggle('rail-off');}
  request();
}
function refresh(structure=false) {
  if(!s)return;
  if(structure){
    stop();drag=null;preview=null;fingers.clear();pinch=null;
    if(!planes(s).includes(s.active))s.active=planes(s)[0];
    engine3?.dispose();grid(s);
  }
  body.classList.toggle('in-volume',s.layout==='cube');mast(s);tools(s);transport(s,!!cine);status(s);updatePanel();request();
  const old=$('.shelf-scroll')?.scrollTop||0;
  shelf(s,local);
  if(old&&local===s.c)$('.shelf-scroll').scrollTop=0;
}
function cancel(){
  if(control){control.abort();control=null;$('#busy').hidden=true;$('#inspector').inert=false;$('#workspace').setAttribute('aria-busy','false')}
}
function onError(e,kind) {
  if(e?.name==='AbortError')return;
  const code=typeof e?.code==='string'?e.code:kind||'network';
  toast(explain(code),true);
  if(s)audit(s,'error',{code});
}
function showStartup(message){
  $('#image-grid').innerHTML='<div class="startrun"><span>'+esc(message)+'</span>'+
    btn('reload','reset',{txt:t('重新加载','Retry')})+btn('import','folder',{txt:label('folder')})+'</div>';
}
async function run(title,fn,kind='network'){
  stop();cancel();
  const ctrl=new AbortController(), id=++generation;
  control=ctrl;
  $('#inspector').inert=true;
  $('#workspace').setAttribute('aria-busy','true');
  const node=$('#busy');
  const progress=(str)=>{if(ctrl.signal.aborted)return;node.querySelector('span').textContent=str};
  node.innerHTML='<i></i><span>'+esc(title)+'</span>'+btn('cancel','close',{tip:label('cancel'),size:16});
  node.hidden=false;
  try {
    return await fn(ctrl.signal,progress);
  } catch(e) {
    if(!ctrl.signal.aborted){
      onError(e,kind);
      if(!s)showStartup(explain(e.code||kind));
    }
  }finally{
    if(id===generation){node.hidden=true;control=null;$('#inspector').inert=false;$('#workspace').setAttribute('aria-busy','false')}
  }
}
function confirmChange(action,force=s?.dirty) {
  if(!force){action();return}
  stop();later=action;
  modal(t('离开当前序列？','Leave this series?'),
    '<p>'+t('当前工作有未保存的更改。切换后将清除本次量测、掩膜和复核记录。','Switching discards measurements, masks and review records in this session.')+'</p>'+
    '<div class="buttons">'+btn('closeDialog',null,{txt:label('cancel'),tip:label('cancel')})+
    btn('export','download',{txt:label('download'),cls:'outlined'})+
    btn('continue',null,{txt:t('继续切换','Discard'),tip:t('放弃并继续','Discard and continue'),cls:'danger'})+'</div>');
}
function enter(c,v,labels,contrast,ms,prepared){
  hideShelf();panel=false;
  research?.freeInference();s=session(c,v,labels,contrast,prepared);
  s.opened=Math.round(ms);
  if(c.custom){
    local=c;
    const thumbnail=document.createElement('canvas');thumbnail.width=272;thumbnail.height=174;
    drawThumb(thumbnail,s);local.thumb=thumbnail;
  }
  audit(s,'open',{source:c.id,modality:v.modality,format:v.format,dims:v.d,elapsedMs:s.opened,issues:v.warnings});
  refresh(true);
  if(v.warnings.length)toast(explain(v.warnings[0]),true);
}
async function load(c,contrast='t1',after){
  stop();unpop();hideShelf();$('#dialog').close();
  const name=titleOf(c);
  const start=performance.now();
  await run(t('载入 ','Loading ')+name,async(signal,progress)=>{
    const prepared=await prepare(c,signal,(p,n)=>progress(name+'  '+(p===null?fmt(n/1e6)+' MB':Math.floor(p*100)+'%')),contrast);
    if(signal.aborted)return;
    enter(c,prepared.vol,prepared.labels,contrast,performance.now()-start,prepared);
    after?.();
  });
}
async function importFiles(files){
  if(!files?.length)return;
  $('#dialog').close();
  confirmChange(async()=>{
    const begin=performance.now(), title=t('正在解析','Decoding');
    await run(title,async(signal,progress)=>{
      const v=await fromFiles(files,p=>progress(title+' '+Math.round(p*100)+'%'));
      if(signal.aborted)return;
      enter(localCase(v,++fileNumber),v,null,'t1',performance.now()-begin);
    },'badFormat');
  });
}
async function showDialog(name) {
  stop();hideShelf();unpop();
  if(!dialogs)dialogs=await import('./dialogs.mjs');
  dialogs.open(name,context);
}
async function setMode(m,open=true) {
  stop();hideShelf();
  if(!research && m!=='read')research=await import('./research.mjs');
  if(m!==s.mode){
    if(control)cancel();
    s.mode=m;s.tool='cursor';
    if(m==='seg'&&s.method==='sam'&&!s.mask)s.tool='plus';
    if(m==='reg'&&(s.active===3||s.layout==='quad')){s.active=2;s.layout='mpr';s.primary=2}
    if(m==='read'&&s.maskView==='reference'&&!s.mask)s.showMask=false;
    panel=m!=='read'&&open;
    refresh(true);
    if($('.panel-scroll'))$('.panel-scroll').scrollTop=0;
    await research?.enterMode(context);
  } else if(m!=='read')setPanel(!panel);
  else if(panel)setPanel(false);
}
function selectTool(tool){
  stop();
  s.tool=tool;
  if(s.active===3&&tool!=='zoom')activate(s.primary);
  if(compact()&&panel)setPanel(false);
  tools(s);updatePanel();request();
}
function activate(k,expand=false){
  stop();
  if(s.v.single)return;
  if(k!==3){
    if(s.layout==='cube'){s.layout='one';s.primary=k}
    if((s.layout==='mpr'&&expand)||s.layout==='one')s.primary=k;
  }else if(s.layout!=='quad'){s.lastLayout=s.layout;s.layout='cube'}
  s.active=k;
  if(expand) {
    if(s.layout==='one'||s.layout==='cube'){
      s.layout=s.lastLayout==='quad'?'quad':'mpr';s.active=k===3&&s.layout==='mpr'?s.primary:k;
    }else {
      s.lastLayout=s.layout;s.layout=k===3?'cube':'one';
    }
  }
  refresh(true);
}
function layout(value) {
  stop();
  if(s.v.single)return;
  if(value==='cube'){if(s.layout!=='cube')s.lastLayout=s.layout;s.active=3}
  else if(value==='mpr'){s.primary=s.active===3?s.primary:s.active;s.active=s.primary}
  else if(value==='one'&&s.active===3)s.active=s.primary;
  if(value==='one'&&['mpr','quad'].includes(s.layout))s.lastLayout=s.layout;
  s.layout=value;
  refresh(true);
}
function zoomAt(k,value,canvas,x,y){
  if(canvas&&k!==3){
    const g=geometry(s,k,canvas.clientWidth,canvas.clientHeight),ratio=clamp(value,.3,15)/s.zoom[k];
    s.pan[k][0]+=(x-(g.x+g.a/2))*(1-ratio);
    s.pan[k][1]+=(y-(g.y+g.b/2))*(1-ratio);
  }
  s.zoom[k]=clamp(value,.3,15);request();
}
function step(n) {
  if(s.active===3||s.v.single)return;
  stop();
  s.cursor[s.active]=clamp(s.cursor[s.active]+n,0,s.v.d[s.active]-1);
  request();
}
function setWL(w,c){
  const [lo,hi]=s.v.valueRange,span=Math.max(1,hi-lo);
  s.win=[clamp(w,s.v.voi==='LINEAR'?1:.00001,Math.max(span*10,8000)),clamp(c,lo-2*span,hi+2*span)];
  s.preset='custom';request();
}
function showWindow(btnEl) {
  const [w,c]=s.win;
  popup(btnEl,'<div class="numbers">'+numberInput('ww',t('窗宽','Width'),fmt(w,4),.00001,1e9)+
    numberInput('wc',t('窗位','Level'),fmt(c,4),-1e9,1e9)+'</div><hr>'+windowChoices(s)+'<hr>'+
    item('invert','window',label('invert'),'',s.invert));
}
function viewMenu(el,k) {
  const opts=[2,1,0,3].map(n=>item('pickPlane',n===3?'cube':null,planeName(n,s.v),k+','+n,n===k)).join('');
  popup(el,opts+'<hr>'+['one','mpr','quad'].map(n=>item('layout',n,label(n),n,n===s.layout)).join(''));
}
function choosePlane(k,n) {
  if(compact()||s.layout==='one'||s.layout==='cube') {
    s.layout=n===3?'cube':'one';s.active=n;
  }else if(s.layout==='mpr'&&n!==3){s.primary=n;s.active=n}
  else if(n===3){s.layout='quad';s.active=3}
  else s.active=n;
  refresh(true);
}
async function action(el) {
  const a=el.dataset.do, val=el.dataset.val;
  if(!['windowMenu','planeMenu','speed','more','style3d'].includes(a))unpop();
  if(a==='cancel'){cancel();if(!s)showStartup(t('已取消载入','Loading cancelled'));return}
  if(a==='closeDialog'){$('#dialog').close();later=null;return}
  if(a==='continue'){const f=later;later=null;$('#dialog').close();await f?.();return}
  if(a==='reload')return load(init,'t1',initialMode);
  if(a==='import'||a==='help'||(a==='export'&&s&&!control))return showDialog(a);
  if(a==='pick'){return $('#files').click()}
  if(!s)return;
  if(a==='lang'){
    setLanguage(language==='zh'?'en':'zh');
    const url=new URL(location.href);url.searchParams.set('lang',language);
    history.replaceState(null,'',url);
    refresh(true);return;
  }
  if(a==='shelf')return toggleShelf();
  if(a==='case'){
    hideShelf();if(s.c.id!==val)confirmChange(()=>load(val==='local'?local:CASES.find(x=>x.id===val)));
    return;
  }
  if(a==='mode')return setMode(val);
  if(control&&!['panelHide','shelf','help','cancel'].includes(a))return;
  if(a==='panelHide')return setPanel(false);
  if(a==='tool'){
    if(val==='window'&&s.tool==='window')return showWindow(el);
    return selectTool(val);
  }
  if(a==='layout')return layout(val);
  if(a==='lines'){s.cross=!s.cross;tools(s);request();return}
  if(a==='reset'){stop();restoreView(s);s.tool='cursor';tools(s);request();return}
  if(a==='windowMenu')return showWindow(el);
  if(a==='planeMenu')return viewMenu(el,+val);
  if(a==='pickPlane')return choosePlane(...val.split(',').map(Number));
  if(a==='plane')return activate(+val);
  if(a==='expand'){if(s.active!==+val)s.active=+val;return activate(+val,true)}
  if(a==='zoomStep')return zoomAt(s.active,s.zoom[s.active]*1.2**Number(val));
  if(a==='zoomReset'){s.zoom[s.active]=1;if(s.active<3)s.pan[s.active]=[0,0];request();return}
  if(a==='preset'){setWindow(s,val);request();return}
  if(a==='invert'){s.invert=!s.invert;request();return}
  if(a==='play')return play();
  if(a==='speed')return popup(el,[2,4,8,12,18,24].map(i=>item('fps',null,i+' fps',i,s.cineFPS===i)).join(''));
  if(a==='fps'){s.cineFPS=+val;if(cine){stop();play()}else transport(s,false);return}
  if(a==='step')return step(+val);
  if(a==='more')return popup(el,['pan','zoom','roi'].map(k=>item('tool',k,label(k),k,s.tool===k)).join('')+
    item('windowMenu','window',label('window'))+item('lines','lines',label('lines'),'',s.cross)+
    item('invert','window',label('invert'),'',s.invert)+item('help','help',label('help')));
  if(a==='style3d')return popup(el, [...(s.v.hu?['dvr']:[]),'surface','mip',...(s.mask?['mask']:[])].map(k=>item('renderstyle','cube',label(k),k,s.camera.style===k)).join('')+
    '<hr>'+(['surface','dvr'].includes(s.camera.style)?rangeInput('iso',s.camera.style==='dvr'?t('传递函数中心 · HU','Transfer centre · HU'):t('等值面阈值','Surface threshold'),Math.round(s.camera.threshold),...s.v.valueRange):'')+
    (s.camera.style==='dvr'?rangeInput('density',t('体绘制密度','Volume density'),s.camera.density,10,250,5,'%'):'')+
    rangeInput('clip',t('前部裁剪','Clip front'),s.camera.clip,0,95,1,'%')+
    (['surface','dvr'].includes(s.camera.style)&&s.v.data.length<=28*1024*1024?item('smooth','layers',t('仅平滑三维显示','Smooth 3D display'),'',s.camera.smooth!==false):'')+
    item('reset3','reset',label('reset')));
  if(a==='smooth'){s.camera.smooth=s.camera.smooth===false;request();return}
  if(a==='renderstyle'){s.camera.style=val;transport(s,!!cine);request();return}
  if(a==='pose3'){
    const angles={front:[0,0],side:[Math.PI/2,0],back:[Math.PI,0],top:[0,Math.PI/2-.001]};
    [s.camera.yaw,s.camera.pitch]=angles[val];s.zoom[3]=1;request();return;
  }
  if(a==='reset3'){s.camera.yaw=.32;s.camera.pitch=.08;s.camera.clip=0;s.zoom[3]=1;request();return}
  if(a==='undo'){if(research?.undo(context))return;undoMeasure();return}
  if(await dialogs?.action(el,context))return;
  if(await research?.action(el,context))return;
}
function undoMeasure(){
  if(s.measurements.length){
    s.measurements.pop();audit(s,'remove-measurement',{},true);updatePanel();request();
  }
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-do]');
  if(el&&!el.disabled)action(el).catch(err=>onError(err,'unsupported'));
});
$('#shade').addEventListener('click',hideShelf);
$('#files').onchange=e=>{const f=Array.from(e.target.files);e.target.value='';importFiles(f)};
$('#dialog').addEventListener('click',e=>{if(e.target===$('#dialog')) {
  const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
}});
document.addEventListener('input',e=>{
  if(!s)return;
  const target=e.target,field=target.dataset.range;
  if(target.id==='slice'){stop();s.cursor[s.active]=+target.value;request()}
  if(field){
    const n=Number(target.value);
    target.style.setProperty('--fraction',100*(n-target.min)/(target.max-target.min||1)+'%');
    const out=target.parentElement.querySelector('output');
    if(out)out.textContent=target.value+(out.dataset.end||'');
    if(field==='clip')for(const other of $$('input[data-range=clip]'))if(other!==target)other.value=target.value;
    if(field==='density')s.camera.density=n;
    else if(field==='clip')s.camera.clip=n;
    else if(field==='iso')s.camera.threshold=n;
    else research?.range(field,n,context);
    request();
  }
});
document.addEventListener('change',e=>{
  const f=e.target.dataset.number;
  if(!s)return;
  if(f==='ww'||f==='wc'){
    const w=$('[data-number=ww]'),c=$('[data-number=wc]');
    if(w?.value!==''&&c?.value!==''&&w?.validity.valid&&c?.validity.valid)setWL(+w.value,+c.value);
  }else if(f||e.target.dataset.select||['pair-file','mask-file'].includes(e.target.id)){
    research?.change(e.target,context).catch(e=>onError(e,'badFormat'));
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
document.addEventListener('dragover',e=>{
  if(!e.dataTransfer.types.includes('Files'))return;
  e.preventDefault();body.classList.add('dragging');$('#space').dataset.drop=t('松开导入一个序列','Drop one series to import');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)body.classList.remove('dragging')});
document.addEventListener('drop',e=>{
  e.preventDefault();body.classList.remove('dragging');
  importFiles(Array.from(e.dataTransfer.files));
});
document.addEventListener('keydown',e=>{
  if(!s||$('#dialog').open||$('#pop').matches(':popover-open'))return;
  if(e.key==='Escape'){stop();unpop();hideShelf();if(control)cancel();else if(panel)setPanel(false);else selectTool('cursor');return}
  if(control||e.target.matches('input,select,textarea,[contenteditable]'))return;
  const k=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();if(!research?.undo(context))undoMeasure();return}
  if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
  if(k===' '&&e.target.closest('button'))return;
  const keys={c:'cursor',p:'pan',w:'window',z:'zoom',l:'ruler',e:'roi'};
  if(keys[k])selectTool(keys[k]);
  else if(['arrowup','arrowright','arrowdown','arrowleft'].includes(k))step((k==='arrowup'||k==='arrowright'?1:-1)*(e.shiftKey?5:1));
  else if(k===' ')play();
  else if(k==='f')activate(s.active,true);
  else if(k==='h'&&!s.v.single){s.cross=!s.cross;tools(s);request()}
  else if(k==='r'){stop();restoreView(s);s.tool='cursor';tools(s);request()}
  else if(k==='o')showDialog('import');
  else if(k==='?')showDialog('help');
  else if(['1','3','4','v'].includes(k))layout(({'1':'one','3':'mpr','4':'quad',v:'cube'})[k]);
  else return;
  e.preventDefault();
});

function strokeAt(p) {
  const k=drag.k, previous=drag.brush||p;
  const len=Math.max(...previous.map((v,i)=>Math.abs(v-p[i])));
  for(let j=0;j<=len;j++){
    const pt=previous.map((v,i)=>Math.round(v+(p[i]-v)*j/(len||1)));
    brush(s.v,s.mask,k,pt,s.brushSize,drag.tool==='brush'?1:0,drag.changed);
  }
  drag.brush=p;
}
function down(e) {
  const cv=e.target.closest('.scan');
  if(!cv||!s||control)return;
  stop();unpop();
  const k=Number(cv.dataset.k);setActive(k);
  e.preventDefault();cv.focus({preventScroll:true});cv.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId,[e.clientX,e.clientY]);
  if(fingers.size>=2){
    if(drag?.changed)finishStroke();
    const [a,b]=[...fingers.values()];
    pinch={dist:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1])),zoom:s.zoom[k],center:[(a[0]+b[0])/2,(a[1]+b[1])/2],pan:s.pan[k]?.slice()};
    drag=null;preview=null;return;
  }
  const tool=k===3?'rotate':e.button===2?'window':e.button===1||e.shiftKey?'pan':s.tool;
  const p=k===3?null:screenPoint(s,cv,k,e,!['ruler','roi'].includes(tool),true);
  if(!p&&!['pan','window','zoom','rotate'].includes(tool))return;
  drag={cv,k,start:[e.clientX,e.clientY],p,tool,pan:s.pan[k]?.slice(),window:s.win.slice(),
    zoom:s.zoom[k],cam:{...s.camera},pointer:e.pointerId};
  if(tool==='cursor')s.cursor=p;
  if(tool==='brush'||tool==='eraser'){
    if(!s.mask)s.mask=new Uint8Array(s.v.data.length);
    s.maskView='mask';s.showMask=true;drag.changed=[];strokeAt(p);
  }
  request();
}
function move(e) {
  if(!fingers.has(e.pointerId))return;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pinch&&fingers.size===2){
    const [a,b]=[...fingers.values()],k=s.active;
    const d=Math.hypot(a[0]-b[0],a[1]-b[1]);
    s.zoom[k]=clamp(pinch.zoom*d/pinch.dist,.3,15);
    if(k!==3&&pinch.pan)s.pan[k]=pinch.pan.map((v,i)=>v+(a[i]+b[i])/2-pinch.center[i]);
    request();return;
  }
  if(!drag||drag.pointer!==e.pointerId)return;
  const {cv,k,start,tool,p}=drag;
  const dx=e.clientX-start[0],dy=e.clientY-start[1];
  if(tool==='rotate'){s.camera.yaw=drag.cam.yaw-dx*.012;s.camera.pitch=clamp(drag.cam.pitch+dy*.012,-1.52,1.52)}
  if(tool==='pan')s.pan[k]=[drag.pan[0]+dx,drag.pan[1]+dy];
  if(tool==='zoom')s.zoom[k]=clamp(drag.zoom*Math.exp(-dy*.009),.3,15);
  if(tool==='window'){
    const unit=drag.window[0]/Math.max(110,cv.clientWidth*.58);
    setWL(Math.max(.1,drag.window[0]+dx*unit),drag.window[1]+dy*unit);
  }
  if(tool==='cursor')s.cursor=screenPoint(s,cv,k,e);
  if(tool==='brush'||tool==='eraser')strokeAt(screenPoint(s,cv,k,e));
  if(tool==='ruler'||tool==='roi'){
    try {preview=measure(s.v,tool,k,p,screenPoint(s,cv,k,e,false))}
    catch {preview=null}
  }
  request();
}
function finishStroke(){
  if(!drag.changed?.length)return;
  research?.stroke(context,drag.changed,drag.tool);
}
function up(e){
  fingers.delete(e.pointerId);
  if(fingers.size<2)pinch=null;
  if(!drag||drag.pointer!==e.pointerId){request();return}
  const {tool,k,p,start}=drag;
  if(e.type!=='pointercancel'){
    if((tool==='ruler'||tool==='roi')&&preview&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>4){
      s.measurements.push(preview);audit(s,'measurement',{tool,plane:k},true);updatePanel();
    }
    if((tool==='plus'||tool==='minus')&&p){
      research?.prompt(context,p,tool==='plus').catch(e=>onError(e,'model'));
    }
  }
  if(drag.changed)finishStroke();
  preview=null;drag=null;request();
}
const root=$('#image-grid');
root.addEventListener('pointerdown',down);root.addEventListener('pointermove',move);
for(const k of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(k,up);
root.addEventListener('contextmenu',e=>e.preventDefault());
root.addEventListener('dblclick',e=>{if(e.target.matches('.scan')&&!compact()&&['cursor','pan','zoom','window'].includes(s.tool))activate(+e.target.dataset.k,true)});
root.addEventListener('wheel',e=>{
  if(!s||control||!e.target.closest('.scan'))return;
  e.preventDefault();const k=Number(e.target.dataset.k);setActive(k);
  if(e.ctrlKey||s.v.single||k===3||s.tool==='zoom'){
    zoomAt(k,s.zoom[k]*Math.exp(-clamp(e.deltaY,-120,120)*.00155),e.target,e.offsetX,e.offsetY);
  }else if(e.deltaY)step(Math.sign(e.deltaY)*(e.shiftKey?5:1));
},{passive:false});
new ResizeObserver(request).observe(root);
let small=compact();
let docked=innerWidth>=1380;
window.addEventListener('resize',()=>{if((innerWidth>=1380)!==docked){docked=innerWidth>=1380;hideShelf();}if(s&&compact()!==small){small=compact();hideShelf();refresh(true)}else request()});
window.addEventListener('pagehide',()=>{stop();cancel();engine3?.dispose()});
document.addEventListener('click',e=>{
 const a=e.target.closest('a.brand');
 if(!a||e.ctrlKey||e.metaKey)return;
 e.preventDefault();
 confirmChange(()=>location.assign(a.href));
});
const init=CASES.find(c=>c.id===new URLSearchParams(location.search).get('case'))||CASES[0];
document.getElementById("preview")?.remove();
root.innerHTML='<div class="startrun"><img alt="" src="./data/'+({mri:'art-mri2',nuclei:'art-nuclei2'}[init.id]||init.id)+'.webp"></div>';
mast({mode:'read'});
shelf({c:init},null);
const route=new URLSearchParams(location.search);
function initialMode(){
  if(!s.v.single&&route.get('volume')==='1')layout('cube');
  else if(['seg','reg','qc'].includes(route.get('mode')))setMode(route.get('mode')).catch(e=>onError(e,'unsupported'));
} 
load(init,'t1',initialMode);
