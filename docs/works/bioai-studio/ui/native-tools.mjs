import {$,t,esc} from './base.mjs'
const blobs={
 '701070416':'14e/9bd/14e9bdc8-cc74-4907-ae70-b9636b285384',
 '788605284':'4ca/a3d/4caa3da0-4e40-4dcb-9475-946fdc6bc104',
 '793874958':'991/cbf/991cbf37-db52-480b-b921-ae8ccfe5bbff'
}
const root='/processing/brain_observatory_pipeline/'
const item=(path,type)=>'neurodata-item:'+path+'|'+type
function sourceRoute(app){
 const key=app.view, sid=app.s.sid,trial=app.s.data.trials[app.i];const u=new URL('https://neurosift.app/nwb');
 u.searchParams.set('url','https://dandiarchive.s3.amazonaws.com/blobs/'+blobs[sid]);u.searchParams.set('dandisetId','000039');u.searchParams.set('dandisetVersion','0.230223.1216');
 const fields={lab:[item(root+'ImageSegmentation/PlaneSegmentation','PlaneSegmentation'),item(root+'max_project','TwoPhotonSeries')],compare:[item(root+'Fluorescence/DfOverF','RoiResponseSeries'),item(root+'RunningBehavior/running_speed','TimeSeries')],align:[item(root+'MotionCorrection','TimeSeries')],evaluation:[item(root+'Fluorescence/DfOverF','RoiResponseSeries')],journal:[item('/intervals/epochs','TimeIntervals')]};
 const v=fields[key]||fields.lab;u.searchParams.set('tab',(v.length>1?'neurodata-items:':'')+v.join('@'));
 if(trial&&['compare','align','evaluation'].includes(key)){const at=trial.onset;u.searchParams.set('tab-time',[at-1,at+2,at].join(','))}
 return u.href
}
function modelRoute(app,which){
 const m=['fusion','neural','population','speed','spatial','focus'].includes(which)?which:'fusion';
 const model=new URL('./model/'+app.s.sid+'/'+m+'.onnx',location.href).href;
 return new URL('./native/netron/index.html?url='+encodeURIComponent(model),location.href).href;
}
let mode='analysis';
export function clearNative(){mode='analysis';const pane=$('#native-dock'),toolbar=$('#native-toolbar'),main=$('#content');if(pane){pane.replaceChildren();pane.hidden=true}if(toolbar){toolbar.replaceChildren();toolbar.hidden=true}if(main)main.hidden=false}
export function nativeToolbar(app){
 const bar=$('#native-toolbar'),pane=$('#native-dock'),content=$('#content');if(!bar||!pane||!content||!app.s)return;
 // Camera/capture remains local. Never mount an external frame in this workspace.
 if(app.view==='capture'){clearNative();return}
 const model=app.config.route==='auto'?app.s.auto:app.config.route;
 const modelNames=['fusion','neural','population','speed','spatial','focus'];let selectedModel=modelNames.includes(model)?model:'fusion';
 bar.hidden=false;bar.innerHTML=`<div class="native-tabs" role="tablist" aria-label="${t('分析工具','Analysis tools')}"><button data-pane="analysis" role="tab" aria-selected="true">${t('计算与证据','Analysis & evidence')}</button><button data-pane="source" role="tab" aria-selected="false">${t('原始 NWB · Neurosift','Original NWB · Neurosift')}</button><button data-pane="model" role="tab" aria-selected="false">${t('ONNX 图 · Netron','ONNX graph · Netron')}</button></div><div class="native-context"><span>${esc(app.s.sid)} · #${app.s.data.trials[app.i].trial}</span><a href="./native/exports/native-handoff.zip" download>${t('Fiji / PlotJuggler 桌面文件','Fiji / PlotJuggler files')}</a></div>`;
 function mount(which){
  mode=which;for(const b of bar.querySelectorAll('[data-pane]'))b.setAttribute('aria-selected',String(b.dataset.pane===which));
  if(which==='analysis'){pane.replaceChildren();pane.hidden=true;content.hidden=false;requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));return}
  content.hidden=true;pane.hidden=false;const isModel=which==='model';const uri=isModel?modelRoute(app,selectedModel):sourceRoute(app);
  pane.innerHTML=`<header class="native-panel-head"><div><strong>${isModel?'Netron 9.4.2':'Neurosift'}</strong><span>${isModel?t('本地模型图，不是推理评测','Local model graph, not a benchmark'):t('公开原始数据，非用户上传','Public source data, not uploaded media')}</span></div><div class="native-panel-actions">${isModel?`<label>${t('模型','Model')} <select id="native-model-choice">${modelNames.map(x=>`<option value="${x}" ${x===selectedModel?'selected':''}>${x}</option>`).join('')}</select></label>`:''}<a class="native-full" href="${esc(uri)}" target="_blank" rel="noopener noreferrer">${t('独立窗口','Separate window')}</a></div></header><iframe id="native-frame" title="${isModel?'Netron ONNX graph':'Neurosift NWB viewer'}" referrerpolicy="no-referrer" ${isModel?'':'sandbox="allow-scripts allow-same-origin allow-downloads allow-popups"'} src="${esc(uri)}"></iframe>`;
  const choice=$('#native-model-choice');if(choice)choice.onchange=()=>{selectedModel=choice.value;mount('model')};
 }
 bar.querySelectorAll('[data-pane]').forEach(b=>b.onclick=()=>mount(b.dataset.pane));
 mount(mode);
}
