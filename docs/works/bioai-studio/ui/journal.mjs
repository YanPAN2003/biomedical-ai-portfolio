import {$,$$,t,esc,icon,select,dialog,reason,taskName,toolName,modeName,statusLabel,short,toast} from './base.mjs'
import {verify} from '../core/runtime.mjs'

function stepSummary(row){
  const x=row.output
  if(!x)return reason(row.error)
  switch(row.tool){
    case 'classify_task':return taskName(x.intent)+' · '+x.score.toFixed(3)
    case 'inspect_record':return x.roiCount+' ROI · '+x.clock.fps.toFixed(2)+' Hz'
    case 'inspect_alignment':return 'Δ ('+x.shift.join(', ')+') px · '+x.mean.toFixed(3)
    case 'extract_window':return x.bins+' bins · '+x.speed.toFixed(2)+' cm/s'
    case 'decode_trial':return x.route+' · '+x.score.toFixed(4)
    case 'compare_decoders':return x.outputs.length+' '+t('个模型','models')
    case 'reference':return x.contrast==null?t('空白','Blank'):x.contrast+'% · '+x.direction+'°'
    case 'find_patterns':return x.searched+' '+t('个候选','candidates')
  }
  return row.tool
}
function titleRun(r){
  return `<div class="view-title"><h2>${taskName(r.intent)} · #${r.plan.trial}</h2><span class="state ${r.status}">${statusLabel(r.status)}</span></div>
    <div class="run-tags"><span>${r.plan.session}</span><span>${modeName(r.transport.mode)}</span>${r.transport.protocol?`<span>${r.transport.protocol}</span>`:''}<span>${r.durationMs.toFixed(2)} ms</span></div>`
}
function traceBody(r,open){
  const linked=verify(r.trace,r.refs,r.intent)
  return `<div class="trace-body">
    <p class="instruction">${esc(r.plan.instruction)}</p>
    <div class="trace-verdict ${r.status}">${icon(r.status==='PASS'?'check':'alert',17)}${esc(reason(r.reason))}</div>
    <div class="run-meta">
     <span>${t('工具调用','Tool calls')} <b>${r.trace.length} / ${r.plan.max_calls}</b></span>
     <span>${t('证据链','Evidence')} <b>${linked?t('完整','Verified'):t('未闭合','Incomplete')}</b></span>
     <span>${t('解码参数上限','Decoder cap')} <b>${r.plan.max_parameters}</b></span>
    </div>
    <section class="trace-table">${r.trace.map((row,i)=>`<details ${i===open?'open':''}>
     <summary><span class="trace-id ${row.status}">${row.id}</span><div><b>${toolName(row.tool)}</b><small>${esc(row.tool)} · ${t('第 '+row.attempt+' 次','Attempt '+row.attempt)}${row.injected?' · '+t('故障注入','Injected'):''}</small></div>
       <span>${esc(stepSummary(row))}</span><code>${row.durationMs.toFixed(2)} ms</code>${icon('chevron',15)}</summary>
       <pre>${esc(JSON.stringify({args:row.args,output:row.output,error:row.error,detail:row.detail},null,2))}</pre></details>`).join('')}</section>
    <details class="raw-details"><summary>${icon('code',17)} ${t('运行参数和结果摘要','Plan and digest')} ${icon('chevron',15)}</summary>
      <pre>${esc(JSON.stringify({plan:r.plan,decision:r.decision,refs:r.refs,resultSHA256:r.resultSHA256,traceId:r.traceId,transport:r.transport},null,2))}</pre></details>
    <p class="hint">${t('摘要绑定参数与结果，排除时延和随机编号。不同运行时存在舍入差异，跨引擎请核对分数与证据。','The digest excludes timing and random IDs. Across engines, compare values and evidence because rounding can differ.')}</p>
    <div class="actions end"><button data-action="export" class="secondary">${icon('save',16)}${t('导出','Export')}</button>${r.status==='HOLD'?`<button class="secondary" data-action="fix">${t('修复重跑','Reset & run')}</button>`:''}
     <button data-action="rerun" class="primary">${icon('reset',16)}${t('按原参数重跑','Rerun plan')}</button></div>
   </div>`
}
function attach(host,app,r,close){
  $$('[data-action]',host).forEach(b=>b.onclick=()=>{
    if(b.dataset.action==='export')return app.exportRun(r)
    close?.()
    const fix=b.dataset.action==='fix'
    app.replay(r.plan,fix,!fix&&app.mode===r.transport.mode?r.resultSHA256:null)
  })
}
export function inspectRun(app,r,i=-1){
  const d=dialog(t('证据记录','Evidence record'),titleRun(r)+traceBody(r,i),true)
  attach(d,app,r,()=>d.close())
  if(i>=0)$('details[open]',d)?.scrollIntoView({block:'nearest'})
}
export function journal(root,app){
  let origin=app.showArchive?'mcp':'live',index=0,filter='all'
  const cases={
    timeout_once:[t('工具超时','Timeout'),t('保留错误，限重试一次','Retain the error and retry once'),{fault:'timeout_once'}],
    strict_seconds:[t('单位冲突','Clock units'),t('按原声明将帧号读作秒','Treat raw frame indices as seconds'),{fault:'strict_seconds'}],
    shift:[t('掩膜错位','Misregistration'),t('水平平移 12 像素','Shift masks 12 pixels'),{dx:12}],
    bad_reference:[t('无效引用','Broken citation'),t('在报告中注入 E999','Inject E999 into the report'),{fault:'bad_reference'}],
    budget:[t('调用超限','Call limit'),t('仅允许两次工具调用','Allow two tool calls only'),{max_calls:2}],
    fallback:[t('模型降级','Fallback'),t('限制为五个解码参数','Cap the decoder at 5 parameters'),{max_parameters:5}]
  }
  root.innerHTML=`<div class="page-heading"><div><h1>${t('运行记录','Run history')}</h1><p>${t('对照每次调用的参数、返回值与引用，或注入故障检查恢复路径。','Inspect arguments, results and references, or inject a fault to test recovery.')}</p></div><button id="import" class="secondary">${icon('upload',17)}${t('导入证据包','Import evidence')}</button></div>
    <div class="case-strip">${Object.entries(cases).map(([key,[title,desc]])=>`<button class="case" data-case="${key}">${icon(key==='timeout_once'?'clock':key==='shift'?'layers':key==='budget'?'list':key==='fallback'?'chip':'flag',19)}<b>${title}</b><small>${desc}</small></button>`).join('')}</div>
    <section class="panel log-panel">
      <div class="bar"><div class="segments"><button data-origin="live" class="${origin==='live'?'chosen':''}">${t('本次会话','This tab')} · ${app.history.length}</button>
       <button data-origin="mcp" class="${origin==='mcp'?'chosen':''}">${t('MCP 实测回放','MCP recordings')} · ${app.frozen.length}</button></div>
       ${select('filter','Filter',[['all',t('全部状态','All')],...['PASS','REVIEW','HOLD'].map(k=>[k,statusLabel(k)])],'all')}</div>
      <div class="log-split"><div><div class="source-info" id="origin-info"></div><div id="log-list"></div></div><article id="log-details"></article></div>
    </section>`
  const draw=()=>{
    const records=(origin==='live'?app.history:app.frozen.map(v=>v.result)).filter(r=>filter==='all'||r.status===filter)
    const r=records[index]
    $('#origin-info').textContent=origin==='live'?t('仅保留本标签页最近 60 次运行，刷新后清空。','Last 60 runs in this tab. Cleared on refresh.'):
      t('本地 Python SDK 2.4.0 实际采集。按原参数重跑使用当前引擎。','Captured with Python SDK 2.4.0. Replay uses the current engine.')
    $('#log-list').innerHTML=records.map((v,j)=>`<button class="record ${index===j?'selected':''}" data-index="${j}">
      <div><b>${taskName(v.intent)} · #${v.plan.trial}</b><span class="state ${v.status}">${statusLabel(v.status)}</span></div>
      <small>${esc(reason(v.reason))}${v.plan.fault==='timeout_once'?' · '+t('已重试','Retried'):''}</small>
      <code>${short(v.resultSHA256)} · ${v.durationMs.toFixed(1)} ms</code>
      </button>`).join('')
    const detail=$('#log-details')
    detail.innerHTML=r?titleRun(r)+traceBody(r,r.trace.findIndex(x=>x.status==='error')):
       `<p class="hint">${t('没有符合该条件的运行。','No runs match this filter.')}</p>`
    if(r)attach(detail,app,r)
    $$('[data-index]').forEach(b=>b.onclick=()=>{index=+b.dataset.index;draw()
      if(innerWidth<760)detail.scrollIntoView({block:'start'})})
  }
  $('#import').onclick=app.openReport
  $('#filter').onchange=e=>{filter=e.target.value;index=0;draw()}
  $$('[data-origin]').forEach(b=>b.onclick=()=>{
    origin=b.dataset.origin;index=0;$$('[data-origin]').forEach(x=>x.classList.toggle('chosen',x===b));draw()
  })
  $$('[data-case]').forEach(b=>b.onclick=()=>{
    const r=app.run
    const plan={...r.plan,instruction:t('解码当前试次的刺激对比度','Decode this trial'),route:'auto',
                max_parameters:1024,max_calls:8,dx:0,dy:0,fault:'none',...cases[b.dataset.case][2]}
    app.replay(plan)
  })
  draw()
}

