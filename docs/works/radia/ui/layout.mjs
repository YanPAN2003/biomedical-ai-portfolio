import {t,label,language,planeName,fmt,mm,intensity,titleOf,esc} from './text.mjs';
import {btn,rule,$,$$,item,pill} from './widgets.mjs';
import {icon} from './icons.mjs';
import {CASES,windowsFor} from '../lib/session.mjs';
import {at,apply} from '../lib/geometry.mjs';
import {colors,paintSlice,drawThumb} from './slices.mjs';

export const compact=()=>matchMedia('(max-width: 740px), (max-height: 550px) and (max-width: 1024px)').matches;
export const split=()=>matchMedia('(max-width: 1060px)').matches;
const hotkeys={cursor:'C',window:'W',pan:'P',zoom:'Z',ruler:'L',roi:'E',reset:'R',lines:'H',quad:'4',one:'1',mpr:'3',cube:'V'};
const modes=['read','seg','reg','qc'];
export function mast(s){
  $('#mast').innerHTML='<a class="brand" href="./?lang='+language+'" aria-label="'+t('RADIA · 返回入口','RADIA · Back to entrance')+'" title="'+t('返回入口','Back to entrance')+'">'+icon('back',18)+'<span>'+t('返回','Back')+'</span></a>'+
    '<nav aria-label="'+t('任务模式','Workspace')+'">'+modes.map(m=>btn('mode',m,{value:m,txt:label(m),on:s.mode===m,size:18})).join('')+'</nav>'+
    '<div class="head-right">'+btn('import','folder',{txt:label('folder'),cls:'outlined head-action',key:'O',size:17})+
      btn('export','download',{txt:label('download'),cls:'primary head-action',size:17})+rule+
      btn('lang','globe',{txt:t('EN','中'),cls:'lang',tip:t('English','简体中文'),size:17})+
      btn('help','help',{key:'?',cls:'head-help',size:20})+'</div>';
}
function caseBlock(c,active,s){
  const id=c.id, stamp=c.modality==='FL'?'FL':c.modality;
  const n=c.dims[2], count=n===1?t('单视野','Single field'):n+t(' 层',' slices');
  const meta=label(c.kind)+' · '+count;
  return '<button class="case'+(active?' current':'')+'" data-do="case" data-val="'+id+'" aria-pressed="'+active+'">'+
    '<div class="thumb">'+(c.custom?'<canvas width="272" height="174" id="local-thumb"></canvas>':
      '<img draggable="false" alt="" src="./data/'+id+'.webp">')+'<span>'+esc(stamp)+'</span></div>'+
    '<span class="case-label">'+esc(titleOf(c))+(active?'<i></i>':'')+'</span><small>'+esc(meta)+'</small></button>';
}
export function shelf(s,local){
  $('#shelf').setAttribute('aria-label',label('series'));
  $('#shelf').innerHTML='<div class="shelf-head"><strong>'+label('series')+'</strong>'+btn('shelf','series',{tip:t('收起序列','Collapse series'),size:17})+'</div>'+
    '<div class="shelf-scroll">'+[...(local?[local]:[]),...CASES].map(c=>caseBlock(c,s.c.id===c.id,s)).join('')+'</div>'+
    '<div class="shelf-foot">'+btn('import','plus',{size:17,txt:t('添加影像','Add images'),cls:'flat'})+'</div>';
  if(local&&s.c.custom)drawThumb($('#local-thumb'),s);
  else if(local&&local.thumb) {
    const ctx=$('#local-thumb').getContext('2d');
    ctx.drawImage(local.thumb,0,0);
  }
  const selected=$('#shelf .current');
  if(selected && selected.offsetTop+selected.offsetHeight>$('.shelf-scroll').clientHeight)
    $('.shelf-scroll').scrollTop=selected.offsetTop-10;
}
export function tools(s) {
  const tool=k=>btn('tool',k,{value:k,key:hotkeys[k],on:s.tool===k,cls:'tool '+k,txt:label(k)});
  const selected=s.v.single?'one':s.layout;
  const shortName=language==='en'&&innerWidth<=446?
    ({abdomen:'Abdomen',thorax:'Chest CT',mri:'Brain MR',phantom:'Phantom',nuclei:'Nuclei',local:'Local'})[s.c.id]:
    titleOf(s.c);
  const layoutNames={one:'1',mpr:'MPR',quad:'2×2',cube:'3D'};
  const layoutTips={one:t('单视图','Single view'),mpr:t('三切面重建','Multiplanar reconstruction'),quad:t('三切面与三维','Orthogonal slices + 3D'),cube:t('三维体渲染','Volume rendering')};
  const layout=k=>btn('layout',k,{value:k,key:hotkeys[k],on:selected===k,size:16,txt:layoutNames[k],tip:layoutTips[k]});
  const views=[['front',t('前','Front')],['side',t('侧','Side')],['back',t('后','Back')],['top',t('上','Top')]];
  const orbit=s.layout==='cube'?'<div class="orbit">'+views.map(([k,n])=>btn('pose3',null,{value:k,txt:n,tip:n})).join('')+btn('reset3','reset',{tip:label('reset')})+'</div>':'';
  $('#tools').innerHTML=orbit+'<div class="mini-case">'+btn('shelf','series',{txt:shortName,more:true,tip:label('series')})+'</div>'+
    '<div class="tools-scroll"><div class="collapsed-menu">'+btn('shelf','series')+rule+'</div>'+
    tool('cursor')+tool('pan')+tool('zoom')+rule+'<div class="pair-tool">'+tool('window')+
      btn('windowMenu','chevron',{tip:t('窗位预设','Window presets'),cls:'split-btn',size:13})+'</div>'+
    rule+tool('ruler')+tool('roi')+rule+
    (!s.v.single?btn('lines','lines',{key:'H',on:s.cross,cls:'cross-btn'}):'')+
    btn('reset','reset',{key:'R',txt:label('reset'),cls:'tool'})+
    btn('more','more',{tip:t('更多显示选项','More display options'),cls:'compact-more'})+'</div>'+
    (!s.v.single?'<div class="layouts">'+layout('one')+layout('mpr')+layout('quad')+layout('cube')+'</div>':'');
}
export function planes(s) {
  if (s.v.single) return [2];
  if (s.layout==='cube'||s.layout==='one'||compact())return [s.active];
  if (s.layout==='quad')return [2,1,0,3];
  return [s.primary,...[2,1,0].filter(k=>k!==s.primary)];
}
export function grid(s) {
  const list=planes(s);
  const root=$('#image-grid');
  root.setAttribute('aria-label',t('图像观察区','Image viewports'));
  root.className=list.length===1?'one':list.length===3?'mpr':'quad';
  const large=list.length===1||list.length===3;
  root.innerHTML=list.map((k,index)=>{
    const name=planeName(k,s.v);
    const expanded=list.length===1;
    return '<section class="port'+(k===s.active?' active':'')+(index===0&&large?' hero':'')+'" style="--plane:'+colors[k]+'" data-plane="'+k+'" aria-label="'+esc(name)+'">'+
      '<canvas tabindex="0" class="scan" data-k="'+k+'" role="img" aria-label="'+esc(name)+'"></canvas>'+
      '<div class="port-tl"><button class="plane-name" data-do="planeMenu" data-val="'+k+'" '+(s.v.single?'disabled':'')+'><i></i>'+esc(name)+(s.v.single?'':icon('chevron',13))+'</button>'+
      '<span class="slice-label"></span></div>'+
      '<div class="port-tr">'+(k===3?btn('style3d','settings',{tip:label('settings'),size:17}):'')+
      (!s.v.single?btn('expand',expanded?'minimize':'maximize',{value:k,size:17,cls:'expand',key:'F'}):'')+'</div>'+
      '<div class="port-bl"></div>'+(k!==3&&!s.v.single?'<div class="scrub" aria-hidden="true"><i></i></div>':'')+
      (k===3?'<div class="volume-badge"></div>':'')+'</section>';
  }).join('');
}
export function transport(s,playing) {
  const is3=s.active===3;
  $('#transport').innerHTML=(!s.v.single?'<div class="plane-switch">'+[2,1,0,3].map(k=>btn('plane',k===3?'cube':null,{
    value:k,txt:k===3?'3D':planeName(k,s.v),tip:planeName(k,s.v),on:s.active===k,size:15
  })).join('')+'</div>':'')+
    (is3?'<div class="volume-controls">'+btn('style3d','settings',{txt:label(s.camera.style),more:true})+
      '<label>'+t('切除','Clip')+'<input type="range" min="0" max="95" value="'+s.camera.clip+'" data-range="clip" aria-label="'+t('前部裁剪','Clip front')+'"></label></div>':
      s.v.single?'<div class="single-text">'+t('单层影像','Single slice')+' · '+s.v.d.slice(0,2).join(' × ')+'</div>':
      '<div class="cine">'+btn('play',playing?'pause':'play',{size:15,cls:'cine-toggle',key:'Space'})+
      '<button class="speed" data-do="speed" aria-label="'+t('播放速度','Frame rate')+'">'+s.cineFPS+' fps</button>'+
      btn('step','back',{value:-1,size:16,key:'←'})+
      '<input id="slice" type="range" min="0" max="'+(s.v.d[s.active]-1)+'" step="1" value="'+s.cursor[s.active]+'" aria-label="'+t('切片位置','Slice position')+'">'+
      btn('step','next',{value:1,size:16,key:'→'})+
      '<span id="slice-count"></span></div>')+
      '<div class="zoom-state">'+btn('zoomStep','minus',{value:-1,size:15,tip:t('缩小','Zoom out')})+
      '<button id="zoom-level" data-do="zoomReset" aria-label="'+t('适配视窗','Fit viewport')+'"></button>'+
      btn('zoomStep','plus',{value:1,size:15,tip:t('放大','Zoom in')})+'</div>';
}
export function status(s) {
  $('#status').innerHTML='<div class="privacy">'+icon('lock',14)+'<span>'+t('本地处理','On device')+'</span></div>'+
    '<div class="status-meta"><span class="source-title">'+esc(titleOf(s.c))+'</span><span class="format">'+esc(s.c.series)+'</span>'+
      '<span id="physical"></span><span id="probe"></span></div>'+
    '<button data-do="help" class="disclaimer">'+t('仅限科研与教学','Research use only')+'</button>';
}
export function updateLabels(s) {
  const {v,cursor}=s;
  for(const p of $$('.port')) {
    const k=Number(p.dataset.plane), axial=k<3;
    p.classList.toggle('active',k===s.active);
    const index=axial&&!v.single?(cursor[k]+1)+' / '+v.d[k]:'';
    p.querySelector('.slice-label').textContent=index;
    const meta=p.querySelector('.port-bl');
    const text=axial?'W '+fmt(s.win[0],1)+'   L '+fmt(s.win[1],1):label(s.camera.style);
    const layer=s.mode!=='reg'&&s.showMask&& (s.maskView==='reference'?s.ref:s.mask);
    const overlay=!axial?'':layer&&s.opacity>0?label(s.maskView):s.mode==='reg'&&s.reg?label(s.reg.display):'';
    const lines=[...(overlay?[overlay]:[]),text];
    meta.textContent=lines.join('\n');
    meta.classList.toggle('layer-info',!!overlay);
    if(axial&&!v.single)p.querySelector('.scrub i').style.top=100*cursor[k]/(v.d[k]-1)+'%';
    if(axial)p.querySelector('canvas').setAttribute('aria-label',planeName(k,v)+' '+index+' '+text);
  }
  if($('#slice')&&s.active<3){
    const n=v.d[s.active], k=cursor[s.active];
    $('#slice').max=n-1;$('#slice').value=k;$('#slice').style.setProperty('--fraction',100*k/(n-1)+'%');
    $('#slice-count').textContent=(k+1)+' / '+n;
  }
  if($('#zoom-level'))$('#zoom-level').textContent=Math.round(100*s.zoom[s.active])+'%';
  if($('#physical')){
    $('#physical').textContent=v.spatial?'RAS  '+apply(v.a,cursor).map(n=>n.toFixed(1)).join('  ')+' mm':'IJK  '+cursor.join('  ');
    $('#probe').textContent=fmt(v.data[at(v.d,cursor)],2)+' '+intensity(v);
  }
  $$('.plane-switch button').forEach(b=>{
    const on=Number(b.dataset.val)===s.active;
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
  });
  $('#image-grid').dataset.tool=s.tool;
}
export function windowChoices(s) {
  return windowsFor(s).map(k=>item('preset',null,k==='dicom'?'DICOM':label(k),k,s.preset===k)).join('');
}
