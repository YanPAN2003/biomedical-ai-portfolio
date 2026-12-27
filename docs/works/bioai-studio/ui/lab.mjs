import {$,$$,esc,t,icon,btn,select,modelName,modeName,taskName,toolName,statusLabel,phrase,reason,toast,save,dialog,pad,fmtTime,signed,percent} from './base.mjs'
import {drawMap,drawTraces,drawTimeline,pickCell,hitTrace} from './optics.mjs'
import {outputFor,spatialPreview,target} from '../core/runtime.mjs'
import {average,clamp,TASKS} from '../core/math.mjs'

const region=n=>'R'+pad(n+1)
const highLabel=x=>x?t('高对比度','High contrast'):t('低对比度','Low contrast')
const badge=run=>`<span class="state ${run.status}">${icon(run.status==='PASS'?'check':'alert',15)}${statusLabel(run.status)}</span>`

function resultView(run,s){
  if(!run)return `<p class="hint">${t('运行指令后查看结果','Run a task for results')}</p>`
  const pred=outputFor(run,'decode_trial'),ref=outputFor(run,'reference'),a=outputFor(run,'inspect_alignment')
  const top=outputFor(run,'extract_window')?.top
  let main=''
  const cellList=(list,field)=>`<div class="rank-list">${list.map(row=>`<button class="rank-row" data-cell="${row.index}"><span>${region(row.index)}</span><span class="rank-value ${row[field]<0?'negative':'positive'}">${signed(row[field])}</span></button>`).join('')}</div>`
  if(run.status==='HOLD'){
    main=`<div class="held"><h3>${esc(reason(run.reason))}</h3><p>${t('保留已执行步骤，未放行结果。可检查每项输入和返回值。','Completed calls are retained. Results are withheld. Inspect their inputs and outputs.')}</p>${a&&run.reason==='SPATIAL_GATE'?`<p>${t('原位','Origin')} ${percent(a.reference)} · ${t('位移后','Shifted')} ${percent(a.mean)}</p>`:''}<button class="secondary" id="fix">${icon('reset',16)}${t('恢复并重跑','Reset and rerun')}</button></div>`
  }else if(pred){
    const raw=ref.contrast==null?t('空白','Blank'):ref.contrast+'%'
    main=`<div class="answer"><strong>${highLabel(pred.high)}</strong><small>${modelName(pred.route)}${pred.fallback?' · '+t('降级','Fallback'):''}</small></div>
      <div class="score-line"><span>${t('高对比度分数','High-contrast score')}</span><b>${pred.score.toFixed(3)}</b></div>
      <div class="gauge"><i style="width:${pred.score*100}%"></i><em></em><b style="left:${clamp(pred.score,.01,.99)*100}%"></b></div>
      <div class="truth"><span>${t('实验标签','Reference')} <b>${raw}${ref.direction==null?'':' · '+ref.direction+'°'}</b></span>
          <span class="${ref.target===null?'':run.decision.correct?'positive':'negative'}">${ref.target===null?t('范围外','Excluded'):run.decision.correct?t('与预测相符','Matched'):t('与预测不符','Mismatch')}</span></div>
      ${run.status==='REVIEW'?`<p class="review-note">${reason(run.reason)}</p>`:''}
      ${pred.top.length?`<div class="minor-heading">${t('主要细胞贡献','Cell contributions')}<small>logit</small></div>${cellList(pred.top.slice(0,3),'logit')}`:
        `<p class="hint">${t('该模型使用汇总量，未输出单细胞贡献。','This model uses pooled inputs. There are no individual cell terms.')}</p>`}`
  }else if(run.intent==='compare'){
    const rows=outputFor(run,'compare_decoders')
    main=`<h3>${t('各模型的高对比度分数','High-contrast scores')}</h3>${rows.outputs.map(r=>`<div class="cmp-row"><div class="score-line"><span>${modelName(r.route)}</span><b>${r.score.toFixed(3)}</b></div><div class="gauge"><i style="width:${r.score*100}%"></i></div></div>`).join('')}
      <p class="hint">${t('实验标签','Reference')} · ${ref.contrast??'—'}${ref.contrast!==null?'%':''} <br>${reason(run.reason)}</p>`
  }else if(run.intent==='match'){
    main=`<h3>${t('相近的活动模式','Similar activity patterns')}</h3><p class="hint">${t('响应向量余弦相似度，点选跳转。','Cosine similarity of response vectors. Select a match.')}</p>${run.decision.matches.map(x=>`<button class="match-row" data-trial="${x.trial}"><b>#${x.trial}</b><span>${fmtTime(s.data.trials[s.indices.get(x.trial)].onset)}</span><span>${x.cosine.toFixed(3)}</span></button>`).join('')}`
  }else if(run.intent==='rank'){
    main=`<h3>${t('细胞响应幅度','Cell response magnitude')}</h3><p class="hint">${t('刺激期均值减去刺激前均值，按绝对值排列。','Stimulus minus baseline ΔF/F, ranked by magnitude.')}</p>${cellList(top,'response')}`
  }else{
    const c=s.data.audit
    main=run.intent==='align'?`<h3>${t('原位匹配','Spatial match')} · ${percent(a.mean)}</h3><p>${a.accepted} / ${a.count} ROI ${t('高于分界','above threshold')}</p><p class="hint">${t('基于其他两场的原配对与人工平移训练。用下方控件改变掩膜位置。','Trained on original and translated masks from the other fields. Shift masks below.')}</p>`:
    `<h3>${t('时钟校验与修复','Clock validation')}</h3><p>${t('原始区间按秒读取会导致','Reading the raw bounds as seconds rejects')} <b>${c.rejectedAsSeconds} / ${c.count}</b> ${t('段越界。','epochs.')}</p>
    <p class="hint">${t('已按官方示例映射到帧号。保留时钟','Using source frame indices. Clock')} ${c.fps.toFixed(3)} Hz · ${t('额外尾时间戳','Extra timestamps')} ${c.trailingMotionTimestamps}</p>
    <p class="hint">${t('原始跑速缺失点','Missing speed samples')} ${c.rawRunMissing} · ${t('丢弃试次','Dropped trials')} ${c.dropped.length}</p>`
  }
  return `<div class="block-heading"><h2>${t('运行结果','Result')}</h2>${badge(run)}</div>${main}`
}
function timelineHTML(run){
  if(!run)return ''
  return `<div class="step-list">${run.trace.map((r,i)=>`<button class="step" data-evidence="${i}">
    <i class="step-marker ${r.status}">${icon(r.status==='ok'?'check':'alert',13)}</i>
    <span><b>${toolName(r.tool)}</b><small>${r.id} · ${r.tool}</small></span><code>${r.durationMs.toFixed(2)} ms</code>
  </button>`).join('')}</div><p class="hint">${esc(reason(run.reason))}</p>`
}
export function workbench(root,app){
  const {s,i,optics:o,config,run}=app,rec=s.data.trials[i],win=s.features[i]
  const validRun=run&&run.plan.trial===rec.trial&&run.plan.session===s.sid?run:null
  const prediction=outputFor(validRun,'decode_trial')
  const top=(prediction?.top.length?prediction.top:outputFor(validRun,'extract_window')?.top)?.map(r=>r.index)||
         win.response.map((_,j)=>j).sort((a,b)=>Math.abs(win.response[b])-Math.abs(win.response[a]))
  const v={i,roi:top[0],bin:17,zoom:1,cx:256,cy:256,raw:false,masks:true,order:top,dx:config.dx,dy:config.dy,route:config.route}
  const task=validRun?.intent, current=validRun?.plan
  let playing=false,speed=1,loopId=0,raf=0,drag=false,mode=app.timeline||'raster',activeTab='result'
  const selectSessions=select('session',t('切换成像场次','Switch recording'),
      app.ctx.catalog.sessions.map(x=>[x.session,x.line.split('_')[0]+' · '+x.session]),s.sid,'session-select')
  root.innerHTML=`<div class="page-heading studio-heading"><div class="title-group"><h1>${app.view==='compare'?t('响应与模型融合','Response & model fusion'):app.view==='align'?t('空间配准核查','Spatial registration'):t('显微视野与信号','Microscope & signal viewer')}</h1><div class="source-select">${icon('database',16)}${selectSessions}</div></div>
    <div class="actions"><button class="secondary" id="new-recording" aria-label="${t('采集与导入','Capture & import')}">${icon('capture')}${t('采集与导入','Capture & import')}</button><button class="secondary" id="export" aria-label="${t('导出证据','Export')}">${icon('save',17)}${t('导出证据','Export')}</button></div></div>
    ${validRun?`<button class="mobile-result" id="mobile-result"><span>${icon('trace',16)}${prediction&&validRun.status!=='HOLD'?highLabel(prediction.high):taskName(task)}<small>${prediction&&validRun.status!=='HOLD'?prediction.score.toFixed(3):''}</small></span><span>${badge(validRun)}${icon('chevron',15)}</span></button>`:''}
    <div class="studio-grid">
    <div class="main-column">
      <section class="panel viewer">
       <div class="bar"><div class="bar-title"><h2>${icon('layers')}${t('视野与信号','Field & signals')}</h2><small>${s.quality.length} ROI <i>·</i> ${s.data.audit.fps.toFixed(2)} Hz</small></div>
       <div class="actions compact"><div class="segments" id="image-mode">
        <button data-image="raw">${t('原图','Raw')}</button><button class="chosen" data-image="overlay">${t('叠加','Overlay')}</button></div>
        ${btn('zoom','zoom',t('放大选中细胞','Zoom into selected cell'))}${btn('expand','expand',t('专注视图','Focus view'))}</div></div>
       <div class="viewer-split"><aside class="layer-dock" aria-label="${t('图层与 ROI','Layers & ROI')}"><h3>${t('图层','Layers')}</h3><div class="layer-row"><span class="layer-symbol mono"></span><span>${t('最大强度投影','Max projection')}</span><small>512 × 512</small></div><div class="layer-row"><span class="layer-symbol roi"></span><span>${t('实测 ROI 掩膜','Measured ROI masks')}</span><button id="dock-mask" class="layer-toggle" aria-pressed="true">${t('显示','Shown')}</button></div><div class="layer-row"><span class="layer-symbol signal"></span><span>ΔF/F · ${t('荧光信号','Fluorescence')}</span></div><div class="layer-row"><span class="layer-symbol speed"></span><span>${t('跑速','Wheel speed')}</span><small>cm/s</small></div><label class="layer-picker"><span>${t('选择 ROI','Select ROI')}</span><select id="roi-select" aria-label="${t('选择 ROI','Select ROI')}">${s.data.rois.map((r,j)=>'<option value="'+j+'">R'+String(j+1).padStart(2,'0')+' · '+esc(r.id)+'</option>').join('')}</select></label><p id="layer-readout" class="layer-readout"></p></aside>
         <div class="map-box">
          <canvas id="map" role="img" aria-label="${t('最大投影与实测 ROI 活性，点击选择','Maximum projection with selectable ROI activity')}"></canvas>
          <span class="map-note">${icon('cross',14)} <span id="map-caption">512 × 512</span></span>
          <button id="toggle-mask" class="floating" aria-pressed="true">${icon('eye',15)} ROI</button>
         </div>
         <div class="traces"><canvas id="traces" role="img" aria-label="${t('分行自动缩放的荧光与跑速波形','Autoscaled ΔF/F and wheel speed traces')}"></canvas></div>
       </div>
       <div class="readout"><div class="channel"><span id="cell-name"></span><span id="cell-id"></span></div><span id="signal-number"></span><span id="speed-number"></span><span class="scale-info">${t('每行独立缩放','Per-row scale')}</span></div>
       <div class="transport"><div class="controls">${btn('previous','prev',t('上个试次','Previous trial'))}${btn('play','play',t('播放信号','Play signals'),'play')}${btn('next','next',t('下个试次','Next trial'))}</div>
         <button id="trial" class="trial-value" aria-label="${t('跳转试次','Jump to trial')}">#${rec.trial}${icon('chevron',14)}</button>
         <input type="range" min="0" max="29" value="17" id="scrub" aria-label="${t('回放时间','Playback time')}">
         <code id="time-value"></code><button id="tempo" title="${t('回放倍速','Playback speed')}">1×</button>
       </div>
      </section>
      <section class="panel overview">
       <div class="overview-top"><div class="bar-title"><h2>${t('试次概览','Trial overview')}</h2><small>${s.count} ${t('个留出试次','held out')}</small></div>
       <div class="segments" id="timeline-mode"><button data-lane="raster">${t('细胞响应','Responses')}</button><button data-lane="scores">${t('解码误差','Errors')}</button></div></div>
       <canvas id="overview" aria-label="${t('点击或拖动选择试次','Click or drag to select a trial')}"></canvas>
       <div class="meta-row"><span id="legend"></span><span id="trial-hint">${t('拖动定位 · 左右键切换','Scrub or use left and right keys')}</span></div>
      </section>
    </div>
    <aside class="panel inspector">
      <div class="bar"><h2>${icon('trace')}${t('推理工作流','Inference workflow')}</h2>${btn('options','settings',t('模型与预算','Models and limits'))}</div>
      <div class="prompt">
       <div class="chips">${TASKS.map(k=>`<button class="chip ${k===task?'chosen':''}" data-task="${k}">${taskName(k)}</button>`).join('')}</div>
       <label class="prompt-box"><textarea id="instruction" aria-label="${t('分析指令','Instruction')}" maxlength="160" rows="2" spellcheck="false">${esc(app.instruction)}</textarea></label>
       <div class="run-row"><button id="model-choice" class="plain">${icon('chip',17)}<span>${config.route==='auto'?t('自动','Auto')+' · '+modelName(s.auto):modelName(config.route)}</span>${icon('chevron',14)}</button>
         <button id="run" class="primary">${icon('play',15)}${t('运行','Run')}</button></div>
       <div id="shift-panel" ${task!=='align'&&!v.dx&&!v.dy?'hidden':''}>
         <div class="setting-line"><b>${t('掩膜水平位移','Horizontal shift')}</b><code id="offset-value"></code></div>
         <input id="shift" type="range" min="-24" max="24" value="${v.dx}" aria-label="${t('水平像素','Horizontal pixels')}">
         <div id="shift-preview" class="hint"></div>
       </div>
      </div>
      <div class="tabs"><button data-tab="result" class="selected">${t('结果','Result')}</button>
       <button data-tab="trace">${t('工具轨迹','Tool trace')} <code>${validRun?.trace.length||0}</code></button>
       <small>${validRun?.durationMs.toFixed(1)||'—'} ms</small></div>
      <div class="output"><div id="result">${resultView(validRun,s)}</div><div id="trace-list" hidden>${timelineHTML(validRun)}</div></div>
      <div class="inspector-foot"><button id="inspect" class="wide-link">${icon('file',17)}${t('查看完整记录','Inspect evidence')}</button><button id="faults" class="wide-link">${icon('flag',16)}${t('失败回放','Failure cases')}</button></div>
    </aside></div>`
  const map=$('#map'),traces=$('#traces'),lane=$('#overview'),scrub=$('#scrub')
  const draw=()=>{
    drawMap(map,s,v,o);drawTraces(traces,s,v)
    const roi=s.data.rois[v.roi],z=(i*30+v.bin)*s.channels
    $('#cell-name').textContent=region(v.roi)
    $('#roi-select').value=String(v.roi);$('#layer-readout').textContent=region(v.roi)+' · ['+Math.round(roi.x)+', '+Math.round(roi.y)+'] px'
    const visible=v.masks&&!v.raw;$('#dock-mask').setAttribute('aria-pressed',String(visible));$('#dock-mask').textContent=visible?t('显示','Shown'):t('隐藏','Hidden')
    $('#cell-id').textContent=roi.id
    $('#signal-number').textContent='ΔF/F  '+signed(s.f[z+4+v.roi])
    $('#speed-number').textContent=s.f[z+1].toFixed(2)+' cm/s'
    $('#time-value').textContent=fmtTime(rec.onset+s.f[z])
    scrub.value=v.bin;scrub.style.setProperty('--pc',v.bin/29*100+'%')
    $$('[data-cell]').forEach(b=>b.classList.toggle('selected',+b.dataset.cell===v.roi))
    $('#map-caption').textContent=v.zoom===1?'512 × 512':v.zoom+'× · '+region(v.roi)
  }
  const overview=()=>{
    drawTimeline(lane,s,v,o,mode)
    $$('[data-lane]').forEach(b=>b.classList.toggle('chosen',b.dataset.lane===mode))
    $('#legend').innerHTML=mode==='raster'?`<i class="swatch amber"></i>${t('负响应','Negative')} <i class="swatch mint"></i>${t('正响应','Positive')} <span>· ${t('逐行归一','Row-scaled')}</span>`:
    `<i class="swatch mint"></i>${t('正确','Match')} <i class="swatch amber"></i>${t('误判','Mismatch')} <i class="swatch muted"></i>${t('未计入','Excluded')}`
  }
  const showCell=j=>{
    if(j<0||j>=s.quality.length)return
    v.roi=j
    v.cx=s.data.rois[j].x;v.cy=s.data.rois[j].y
    draw();overview()
  }
  const togglePlay=(force)=>{
    playing=force??!playing;clearTimeout(loopId)
    $('#play').innerHTML=icon(playing?'pause':'play')
    $('#play').setAttribute('aria-label',playing?t('暂停','Pause'):t('播放信号','Play signals'))
    const step=()=>{
      if(!playing)return
      v.bin=(v.bin+1)%30;draw()
      const ts=s.tensor(i,0)
      loopId=setTimeout(step,Math.max(30,1000*(v.bin===29?.12:ts[v.bin+1]-ts[v.bin])/speed))
    }
    if(playing)step()
  }
  const stepTrial=delta=>{if(!app.busy)app.switchTrial((i+s.count+delta)%s.count)}
  $('#previous').onclick=()=>stepTrial(-1);$('#next').onclick=()=>stepTrial(1)
  $('#play').onclick=()=>togglePlay()
  $('#tempo').onclick=e=>{speed=speed===1?2:speed===2?.5:1;e.currentTarget.textContent=speed+'×'}
  scrub.oninput=()=>{togglePlay(false);v.bin=+scrub.value;draw()}
  $('#trial').onclick=()=>{
    togglePlay(false)
    const d=dialog(t('选择留出试次','Choose a held-out trial'),`<form id="jump" class="settings"><label>${t('试次编号','Trial number')} · ${s.data.trials[0].trial} – ${s.data.trials.at(-1).trial}<input type="number" id="jump-id" value="${rec.trial}" min="${s.data.trials[0].trial}" max="${s.data.trials.at(-1).trial}" required></label><button type="submit" class="primary">${t('载入试次','Load trial')}</button></form>`)
    $('#jump').onsubmit=e=>{e.preventDefault();const idx=s.indices.get(+$('#jump-id').value)
      if(idx==null){toast(reason('UNKNOWN_TRIAL'));return}d.close();app.switchTrial(idx)}
  }
  function keyboard(e){
    if($('#dialog').open||['INPUT','SELECT','TEXTAREA','BUTTON'].includes(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return
    if(e.code==='Space'){e.preventDefault();togglePlay()}
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();stepTrial(e.code==='ArrowLeft'?-1:1)}
    if(e.code==='Escape')root.classList.remove('focus')
  }
  document.addEventListener('keydown',keyboard)
  $('#roi-select').onchange=e=>showCell(+e.target.value);$('#dock-mask').onclick=()=>$('#toggle-mask').click()
  map.onclick=e=>{const cell=pickCell(map,s,v,e);if(cell>=0)showCell(cell)}
  map.onpointermove=e=>{const j=pickCell(map,s,v,e);map.title=j>=0?region(j)+' · ID '+s.data.rois[j].id:''}
  const traceClick=e=>{togglePlay(false);hitTrace(traces,s,v,e);showCell(v.roi)}
  traces.onclick=traceClick
  $('#zoom').onclick=()=>{v.zoom=v.zoom===1?2:v.zoom===2?4:1;showCell(v.roi)}
  $('#expand').onclick=()=>{root.classList.toggle('focus');$('.viewer').scrollIntoView({block:'nearest'})}
  $('#toggle-mask').onclick=e=>{v.masks=!v.masks;v.raw=false;e.currentTarget.setAttribute('aria-pressed',String(v.masks));draw()
    $$('[data-image]').forEach(b=>b.classList.toggle('chosen',b.dataset.image==='overlay'))}
  $$('[data-image]').forEach(b=>b.onclick=()=>{v.raw=b.dataset.image==='raw';v.masks=!v.raw;$('#toggle-mask').setAttribute('aria-pressed',String(v.masks))
    $$('[data-image]').forEach(item=>item.classList.toggle('chosen',item===b));draw()})
  $$('[data-lane]').forEach(b=>b.onclick=()=>{mode=b.dataset.lane;app.timeline=mode;overview()})
  const locate=e=>clamp(Math.floor((e.clientX-lane.getBoundingClientRect().left)/lane.clientWidth*s.count),0,s.count-1)
  lane.onpointerdown=e=>{drag=true;lane.setPointerCapture(e.pointerId)}
  lane.onpointermove=e=>{const k=locate(e);$('#trial-hint').textContent='#'+s.data.trials[k].trial+' · '+fmtTime(s.data.trials[k].onset)
    if(drag)drawTimeline(lane,s,{...v,i:k},o,mode)}
  lane.onpointerup=e=>{if(drag){drag=false;app.switchTrial(locate(e))}}
  lane.onpointercancel=()=>{drag=false;overview()}
  lane.onpointerleave=()=>{$('#trial-hint').textContent=t('拖动定位 · 左右键切换','Scrub or use left and right keys')}
  $('#session').onchange=e=>app.load(e.target.value)
  $('#new-recording').onclick=()=>app.go('capture')
  $('#export').onclick=()=>app.exportRun()
  if($('#mobile-result'))$('#mobile-result').onclick=()=>$('.inspector').scrollIntoView({block:'start',behavior:'smooth'})
  $('#options').onclick=$('#model-choice').onclick=app.settings
  $('#inspect').onclick=()=>validRun&&app.inspectRun(app,validRun)
  $('#faults').onclick=()=>app.go('journal')
  function refreshShift(){
    const q=spatialPreview(s,v.dx,v.dy).filter(x=>x!=null)
    $('#offset-value').textContent=signed(v.dx,0)+' px'
    $('#shift-preview').textContent=t('匹配分数','Match score')+'  '+average(s.quality).toFixed(3)+'   /   '+(q.length?average(q).toFixed(3):'—')+' · '+q.length+' ROI'
    draw()
  }
  $('#shift').oninput=e=>{v.dx=+e.target.value;refreshShift()}
  if(!$('#shift-panel').hidden)refreshShift()
  $('#run').onclick=()=>{
    const txt=$('#instruction').value.trim()
    if(!txt){toast(reason('INVALID_PLAN'));return}
    app.instruction=txt;app.config.dx=v.dx;app.config.dy=v.dy
    app.runNow()
  }
  $('#instruction').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#run').click()}}
  $('#instruction').oninput=()=>{$$('[data-task]').forEach(b=>b.classList.remove('chosen'))}
  $$('[data-task]').forEach(b=>b.onclick=()=>{
    app.config.dx=0;app.config.dy=0;app.config.fault='none'
    app.setTask(b.dataset.task);app.runNow()
  })
  $$('[data-cell]').forEach(b=>b.onclick=()=>showCell(+b.dataset.cell))
  $$('[data-trial]').forEach(b=>b.onclick=()=>app.switchTrial(s.indices.get(+b.dataset.trial)))
  $$('[data-tab]').forEach(b=>b.onclick=()=>{
    activeTab=b.dataset.tab;$$('[data-tab]').forEach(e=>e.classList.toggle('selected',e===b))
    $('#result').hidden=activeTab!=='result';$('#trace-list').hidden=activeTab!=='trace'
  })
  $$('[data-evidence]').forEach(b=>b.onclick=()=>app.inspectRun(app,validRun,+b.dataset.evidence))
  if($('#fix'))$('#fix').onclick=()=>app.replay(current,true)
  const resize=new ResizeObserver(()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{if(map.isConnected){draw();overview()}})})
  resize.observe(map);resize.observe(traces);resize.observe(lane);draw();overview()
  return ()=>{resize.disconnect();clearTimeout(loopId);cancelAnimationFrame(raf);document.removeEventListener('keydown',keyboard)}
}
