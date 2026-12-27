import {$,$$,t,setLang,esc,icon,btn,select,modelName,modeName,phrase,reason,toast,save,dialog,short,fmtTime} from './base.mjs'
import {openStudio,openSession,execute,cleanPlan,outputFor,importRun,envelope,grab,decodeJSON} from '../core/runtime.mjs'
import {optics} from './optics.mjs'
import {workbench} from './lab.mjs'
import {journal,inspectRun} from './journal.mjs'
import {evaluation} from './evaluation.mjs'
import {capture} from './capture.mjs'
import {nativeToolbar,clearNative} from './native-tools.mjs'

const params=new URLSearchParams(location.search)
setLang(params.get('lang')==='en'?'en':'zh')
const config={route:'auto',max_parameters:1024,max_calls:8,timeout_ms:5000,top:5,dx:0,dy:0,fault:'none'}
const app={view:'lab',config:{...config},mode:'portable',history:[],run:null,local:false,
           instruction:phrase('decode'),busy:false,inspectRun,go,runNow,load,switchTrial,exportRun,settings,openReport,
           setTask,choose,reset:()=>{app.config={...config}},replay,rerender:render,updateBar,language:t('zh','en')}
let cleanup=()=>{},renderId=0,loadId=0,lastRun=0
const nav=()=>[['lab','scope',t('显微视野','Microscope')],['compare','pulse',t('响应融合','Response')],['align','cross',t('配准核查','Registration')],['capture','capture',t('采集','Capture')],['evaluation','bench',t('模型评测','Evaluation')],['journal','history',t('运行记录','Runs')]]
function shell(){
  $('#header').innerHTML=`<a class="brand" href="#home" aria-label="${t('返回观测台','Back to observatory')}"><span class="home-text">← ${t('观测台','Observatory')}</span></a>
    <nav aria-label="${t('工作区','Workspace')}">${nav().map(([key,glyph,name])=>`<button class="nav-item ${key===app.view?'active':''}" data-nav="${key}" aria-current="${key===app.view?'page':'false'}">${icon(glyph,19)}<span>${name}</span></button>`).join('')}</nav>
    <div class="top-actions"><button id="mode-indicator" class="device">${icon('local',17)}<span>${modeName(app.mode)}</span></button>
    <button id="language" class="quiet" aria-label="${t('Switch to English','切换为中文')}">${icon('globe',17)}${t('EN','中')}</button>${btn('about','info',t('数据来源与帮助','Methods and help'))}</div>`
  $('#footer').innerHTML=`<span>${icon('lock',14)}${t('本地处理 · 仅供非商业研究','Local processing · Non-commercial research')}</span>
   <button class="text-button" id="sources">Allen Institute <i>·</i> DANDI 000039 <i>·</i> CC BY 4.0</button>
   <span>${t('数据校验 · SHA-256','Data verification · SHA-256')}</span>`
  $$('.nav-item').forEach(b=>b.onclick=()=>go(b.dataset.nav,true))
  $('.brand').title=t('返回观测台','Back to observatory')
  $('#language').onclick=()=>{
    const old=app.run?.intent,known=old&&app.instruction===phrase(old)
    app.language=t('en','zh');setLang(app.language)
    if(known)app.instruction=phrase(old)
    const url=new URL(location.href);url.searchParams.set('lang',app.language)
    history.replaceState(null,'',url);render()
  }
  $('#sources').onclick=$('#about').onclick=about
  $('#mode-indicator').onclick=settings
  document.title=t('多模态数据分析','Multimodal data analysis')
}
function about(){
  dialog(t('数据、方法与边界','Data, methods and limits'),`<article class="article">
  <h3>${t('从视野追到一次推理','Follow a prediction back to its source')}</h3>
  <p>${t('点选细胞查看荧光变化，拖动时间轴定位刺激前后。点击试次概览可以跳转，键盘左、右键切换试次，空格键播放或暂停。波形分行自动缩放，右侧给出光标位置的数值。','Select a cell, scrub the time axis or jump to a trial in the overview. Left and right keys step between trials. Space toggles playback. Each trace is autoscaled. Values at the cursor are shown on the right.')}</p>
  <p>${t('图像是全场最大强度投影，经过分位数拉伸和灰度显示。轮廓取自原始掩膜，填色随实测 ΔF/F 变化。这里只回放信号，没有原始显微录像。R 编号是本场顺序，细胞 ID 见下方详情。','The image is a whole-session maximum projection with percentile stretching and a grayscale transfer function. Mask fill follows measured ΔF/F. Playback shows signals superimposed on a static projection. R labels are local indices. The underlying cell ID is shown below.')}</p>
  <h3>${t('怎样阅读结果','How to read the result')}</h3>
  <p>${t('解码器在每场前半段校准，后半段测试。低对比度为 5% 或 10%，高对比度为 60% 或 80%。20%、40% 与空白只供探索。高对比度分数是模型的 sigmoid 输出，并未单独做概率校准。0.38 到 0.62、预测不符或标签在范围外均需复核。','The first half of each recording calibrates its decoder. The second half is held out. Low means 5% or 10% and high means 60% or 80%. Middle contrasts and blanks are exploratory. The sigmoid is an uncalibrated score. Scores between 0.38 and 0.62, label mismatches and non-target trials require review.')}</p>
  <p>${t('模型根据留出前的验证集选取。空间模型在另外两场拟合原位与人工位移。最大投影汇总整场信息，解码是回顾性分析。没有跨动物零样本能力或临床用途。','Routing uses a validation interval before the test set. Spatial models use original and artificially translated masks from the other two recordings. The projection spans a full recording. Decoding is retrospective, session-specific and non-clinical.')}</p>
  <h3>${t('来源与转换','Source and transformations')}</h3>
  <p>Dan Millman &amp; Saskia de Vries (2023). <a href="https://doi.org/10.48324/dandi.000039/0.230223.1216" target="_blank" rel="noopener noreferrer">Allen Institute – Contrast tuning in mouse visual cortex with calcium imaging</a>. DANDI 000039 · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · <a href="https://alleninstitute.org/legal/terms-of-use" target="_blank" rel="noopener noreferrer">Allen Institute terms</a>.</p>
  <p>${t('依据官方示例，将刺激区间按成像帧号解释。起点前 30 帧取 10 个均值，刺激期取 20 个均值，保留真实采样时钟。只分发派生数据、会话标识与校验摘要。','Following the source example, epoch bounds are imaging frame indices. Thirty preceding frames become ten means and each stimulus interval becomes twenty. Measured timestamps are retained. Distributed assets are derivatives with source IDs and digests.')}</p>
  <div class="links"><a href="https://docs.dandiarchive.org/example-notebooks/000039/AllenInstitute/Contrast_analysis/" target="_blank" rel="noreferrer">DANDI notebook</a><a href="./data/sources.json" download>${t('来源清单','Source manifest')}</a><a href="./vendor/LICENSE.txt" target="_blank">ONNX Runtime</a><a href="./vendor/ThirdPartyNotices.txt" target="_blank">Notices</a></div>
  <h3>${t('本地与隐私','Runtime and privacy')}</h3>
  <p>${t('浏览器只加载本站资源，摄像头需手动开启。录入内容随页面离开清除。导出前检查指令文本，请勿输入患者资料。浏览器可运行本地权重或 ONNX Web。真实 MCP 与 FastAPI 需要源码包的本地服务，云端只展示已经采集的 MCP 轨迹。','Browser inference uses assets from this site. Camera access is opt-in. Media is discarded on leaving Capture. Review instruction text before export and keep patient data out. Browser CPU and ONNX Web run here. Live MCP and FastAPI use the local package. The hosted edition includes recorded stdio traces.')}</p>
  </article>`,true)
}
function updateBar(){
  if($('#mode-indicator span'))$('#mode-indicator span').textContent=modeName(app.mode)
  if($('#runtime-option'))$('#runtime-option').textContent=modeName(app.mode)
}
function settings(){
  if(app.busy)return
  const c=app.config
  const entry=(name,body,description='')=>`<div class="setting"><div><strong>${name}</strong><small>${description}</small></div>${body}</div>`
  const options=['portable','wasm',...(app.local?['native','mcp']:[])].map(k=>[k,modeName(k)])
  const d=dialog(t('推理设置','Inference settings'),`<div class="settings">
      ${entry(t('运行位置','Runtime'),select('engine','Runtime',options,app.mode),
        app.local?t('可调用本机 FastAPI 和 MCP','Includes local FastAPI and MCP'):t('ONNX Web 首次加载约 14.2 MiB','ONNX Web loads about 14.2 MiB once'))}
      ${entry(t('解码模型','Decoder'),select('route','Decoder',['auto','fusion','neural','population','speed'].map(k=>[k,modelName(k)]),c.route),t('自动模式按校准期验证分数选择','Auto uses the calibration validation split'))}
      ${entry(t('单个解码器参数上限','Decoder parameter cap'),select('params','Parameters',[1024,128,64,5,0].map(x=>[x,String(x)]),c.max_parameters),t('总数包含偏置项。自动模式可退回群体统计。','Includes bias. Auto can fall back to population statistics.'))}
      ${entry(t('工具次数上限','Tool-call limit'),select('calls','Calls',[8,6,4,2,12].map(v=>[v,String(v)]),c.max_calls),t('重试也计入调用次数','Retries count as calls'))}
      ${entry(t('检索条数','Result count'),select('top','Results',[3,5,10].map(v=>[v,String(v)]),c.top))}
      <p class="hint">${t('当前选择仅在本次页面会话中有效。点击应用会使用新设置重跑当前试次。','Settings stay in this tab. Apply runs the current trial with the new settings.')}</p>
      <div class="actions end"><button id="restore" class="secondary">${t('恢复默认','Reset')}</button><button id="apply" class="primary">${t('应用并运行','Apply and run')}</button></div></div>`)
  $('#restore').onclick=()=>{app.mode='portable';app.reset();d.close();updateBar();go('lab');runNow()}
  $('#apply').onclick=()=>{
    app.mode=$('#engine').value
    app.config={...c,route:$('#route').value,max_parameters:+$('#params').value,max_calls:+$('#calls').value,top:+$('#top').value}
    d.close();go('lab');runNow()
  }
}
async function load(sid,trial,rerun=true,paint=true){
  const token=++loadId
  if(sid!==app.s?.sid){
    cleanup();cleanup=()=>{};app.busy=true
    $('#content').innerHTML=`<div class="wait" role="status">${t('核验数据与模型','Verifying data and models')}<span>${sid} · SHA-256</span></div>`
    let s
    try{s=await openSession(app.ctx,sid)}catch(e){
      if(!app.s){app.busy=false;throw e}
      if(token===loadId){app.busy=false;render();toast(reason(e.message))}
      return false
    }
    if(token!==loadId)return false
    if(app.s)for(const x of app.s.runtimes.values())x.release().catch(()=>{})
    app.s=s;app.optics=optics(s);app.run=null
  }
  app.i=app.s.indices.get(trial??app.s.entry.preview)??app.s.indices.get(app.s.entry.preview)
  if(app.run?.plan.trial!==app.s.data.trials[app.i].trial)app.run=null
  app.busy=false
  if(rerun){app.reset();app.instruction=phrase('decode');await runNow(false)}
  if(paint)render()
}
function setTask(task){app.instruction=phrase(task)}
function choose(sid,trial,task='decode'){
  app.reset();app.view='lab';app.instruction=phrase(task)
  history.replaceState(null,'','#lab')
  return load(sid,trial,false).then(ok=>ok===false?null:runNow())
}
async function switchTrial(i,rerun=true){
  if(app.busy||i<0||i>=app.s.count||!Number.isInteger(i))return
  app.i=i
  if(rerun)await runNow()
}
async function runNow(redraw=true){
  if(!app.s||app.busy)return
  const token=++lastRun
  app.busy=true
  try{
    let p={...app.config,session:app.s.sid,trial:app.s.data.trials[app.i].trial,instruction:app.instruction.trim()}
    if(!p.instruction)throw Error('INVALID_PLAN')
    if($('#run')){$('#run').disabled=true;$('#run').textContent=t('运行中…','Running…')}
    const result=await execute(app.s,p,app.mode,rows=>{
      if($('#run')&&app.busy)$('#run').textContent=t('运行中','Running')+' · '+rows.length
    })
    if(token!==lastRun)return
    app.run=result
    app.history.unshift(result);app.history=app.history.slice(0,60)
    if(result.status==='HOLD')toast(reason(result.reason))
    return result
  }catch(e){toast(reason(e.message));app.run=null}
  finally{
    if(token===lastRun){app.busy=false;if(redraw)render()}
  }
}
async function replay(plan,fix=false,expected){
  if(app.busy)return
  const p=cleanPlan(plan)
  const record=app.ctx.catalog.sessions.find(x=>x.session===p.session)
  // The public packages contain the entire second half in original trial numbering.
  if(!record||p.trial<record.trials||p.trial>=2*record.trials){toast(reason('UNKNOWN_TRIAL'));return}
  app.config=fix?{...config}:Object.fromEntries(Object.keys(config).map(k=>[k,p[k]]))
  app.instruction=fix&&['reject'].includes(app.run?.intent)?phrase('decode'):p.instruction
  app.view='lab';history.replaceState(null,'','#lab')
  if(await load(p.session,p.trial,false)===false)return
  if(app.s.data.trials[app.i].trial!==p.trial){toast(reason('UNKNOWN_TRIAL'));return}
  const result=await runNow()
  if(expected&&result)toast(result.resultSHA256===expected?t('复跑摘要完全一致','Replay digest matched'):t('摘要不同，请核对运行时与参数','Digest differs. Check engine and settings.'))
}
async function exportRun(run=app.run){
  if(!run)return
  save('BioAI-'+run.plan.session+'-T'+run.plan.trial+'-'+run.traceId.slice(0,6)+'.json',JSON.stringify(await envelope(run),null,2))
  toast(t('已生成证据包，包含指令、步骤与引用','Evidence package includes the instruction, steps and references'))
}
function openReport(){$('#report-file').click()}
$('#report-file').onchange=async e=>{
  const media=e.target.files[0];e.target.value=''
  if(!media)return
  try{
    if(media.size>128000)throw Error('BODY_LIMIT')
    const {plan,expected,mode}=await importRun(await media.text())
    if(app.busy)return
    const d=dialog(t('导入运行参数','Import plan'),`<div class="article"><p>${t('摘要校验通过。只恢复允许的参数，在当前引擎重新计算。文件内容未经身份认证。','Checksum passed. Only approved parameters will be recomputed on this engine. The file is not authenticated.')}</p><pre>${esc(JSON.stringify(plan,null,2))}</pre><button class="primary" id="confirm-restore">${t('重跑参数','Replay plan')}</button></div>`)
    $('#confirm-restore').onclick=()=>{d.close();replay(plan,false,mode===app.mode?expected:null)}
  }catch(e){toast(reason(e.message))}
}
async function go(name,selectTask=false){
  if(!nav().some(([k])=>k===name)||app.busy)return
  if(name==='journal'&&!app.frozen){try{await archive()}catch{toast(reason('MISSING_ASSET'));return}}
  if($('#shell').hidden)return
  app.showArchive=false
  clearNative();
  app.view=name;history.replaceState(null,'','#'+name);if(selectTask&&['lab','compare','align'].includes(name)){app.reset();app.instruction=phrase(name==='lab'?'decode':name);await runNow()}else render();window.scrollTo({top:0,behavior:'instant'})
}
function render(){
  if(!app.s||$("#shell").hidden)return
  renderId++;cleanup();cleanup=()=>{}
  shell()
  const content=$('#content');content.className='view-'+app.view
  const views={lab:workbench,compare:workbench,align:workbench,capture,journal,evaluation}
  cleanup=views[app.view](content,app)||(()=>{})
  nativeToolbar(app)
}
let initial,sequence=0
async function archive(){app.frozen??=decodeJSON(await grab('data/stdio-traces.json'))}
async function init(preload){
 if(['localhost','127.0.0.1'].includes(location.hostname)){
  fetch('/api/health',{signal:AbortSignal.timeout(1000)}).then(async r=>{app.local=r.ok&&(await r.json()).app==='BioAI Studio'}).catch(()=>{})
 }
 app.ctx=await openStudio(path=>preload.get(path,grab))
 app.ctx.worker=preload.take()
}
export function leave(){clearNative();sequence++;lastRun++;loadId++;app.busy=false;cleanup();cleanup=()=>{};$('#content').replaceChildren();$('#dialog').close()}
export async function enter(key,preload){
 const serial=++sequence
 const query=new URLSearchParams(location.search)
 app.language=query.get('lang')==='en'?'en':'zh';setLang(app.language)
 const task=['align','compare'].includes(key)?key:'decode'
 clearNative();
 app.view=key
 app.showArchive=key==='journal'
 shell()
 await Promise.all([initial??=init(preload),key==='journal'?archive():null])
 if(serial!==sequence)return
 const sid=app.ctx.catalog.sessions.find(r=>r.session===query.get('session'))?.session||app.ctx.catalog.sessions[0].session
 app.reset();app.instruction=phrase(task)
 if(await load(sid,query.has('trial')?Number(query.get('trial')):undefined,false,false)===false||serial!==sequence)return
 await runNow()
 if(task!=='decode'&&innerWidth<=700)document.querySelector('.inspector')?.scrollIntoView()
}
