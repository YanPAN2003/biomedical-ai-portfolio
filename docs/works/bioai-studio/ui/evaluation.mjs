import {$,$$,t,esc,icon,select,modelName,modeName,percent,signed,dialog,save,toast,reason,short,mb} from './base.mjs'
import {predictBatch,target,decodeJSON,grab} from '../core/runtime.mjs'
import {MODELS,q} from '../core/math.mjs'

function auc(y,p){
  let a=0,n=0
  for(let i=0;i<y.length;i++)if(y[i])for(let j=0;j<y.length;j++)if(!y[j]){
    a+=(p[i]>p[j]?1:p[i]===p[j]?.5:0);n++
  }
  return a/n
}
export function evaluation(root,app){
  const s=app.s,stats=s.stats,rep=stats.trial,rt=app.ctx.benchmark.runtime,sessions=app.ctx.catalog.sessions
  const eligible=s.data.trials.map((r,i)=>({i,trial:r.trial,y:target(r.contrast),ct:r.contrast})).filter(r=>r.y!==null)
  const selected=s.auto
  let model=selected,live=false,alive=true,deviceResults=null
  const format=n=>n.toFixed(3)
  const interval=k=>'['+rep.intervals[k].map(format).join(', ')+']'
  const rows=['constant','speed','population','neural','fusion','misaligned']
  root.innerHTML=`<div class="page-heading"><div><h1>${t('模型评测','Model evaluation')}</h1><p>${t('每场前半段校准、后半段测试。三只小鼠，三场记录，1,021 个高低对比度留出试次。','First half for calibration, second half for testing. Three mice, three recordings, 1,021 eligible held-out trials.')}</p></div>
    <button id="download-benchmark" class="secondary">${icon('save')}${t('下载基准','Save benchmark')}</button></div>
    <div class="eval-sessions">${sessions.map(r=>{
      const x=app.ctx.benchmark.sessions[r.session].trial
      return `<button data-sid="${r.session}" class="eval-select ${s.sid===r.session?'selected':''}">
        <span>${r.line.split('_')[0]} <code>${r.session}</code></span><small>${r.count} ROI · n = ${r.eligible}</small>
        <div><b>${modelName(x.selection)}</b><span>AUROC <strong>${format(x.test[x.selection].auc)}</strong></span></div>
        </button>`}).join('')}</div>
    <div class="eval-layout">
      <section class="panel eval-table">
        <div class="bar"><h2>${icon('bench')}${t('刺激对比度解码','Contrast decoding')}</h2><small>${t('留出','Test')} n = ${eligible.length}</small></div>
        <div class="table-wrap"><table><thead><tr><th>${t('对照','Method')}</th><th>AUROC</th><th>${t('平衡准确率','Bal. acc.')}</th><th>Brier</th><th>FP / FN</th></tr></thead>
        <tbody>${rows.map(k=>{
          const z=rep.test[k]
          return `<tr class="${k===selected?'marked':''}"><td>${modelName(k)} ${k===selected?`<span class="tag">${t('自动','Auto')}</span>`:''}</td><td><b>${format(z.auc)}</b></td><td>${format(z.balanced)}</td><td>${format(z.brier)}</td><td>${z.fp} / ${z.fn}</td></tr>`
        }).join('')}</tbody></table></div>
        <div class="eval-copy">
          <p><b>${t('融合减神经模型','Fusion minus neural')} · ΔAUROC ${signed(rep.test.fusion.auc-rep.test.neural.auc)}</b> <code>95% ${interval('fusion-neural')}</code></p>
          <p class="hint">${rep.intervals['fusion-neural'][0]>0?t('本场存在正向差异，其他场次不一定复现。','Positive in this recording, not consistent across sessions.'):t('区间跨零，本场没有稳定的融合优势。','The interval includes zero. There is no clear gain from fusion here.')}</p>
          <details><summary>${t('拆分、选模与不确定性','Split, selection and uncertainty')} ${icon('chevron',15)}</summary>
            <p>${t('前半段含','The first half contains')} ${rep.calibration} ${t('个二分类试次，末 30% 用于向前验证。按验证 AUROC 在群体、神经和融合中选择，最终重拟合完整前半段。','eligible trials. The final 30% validate population, neural and fusion models. The validation AUROC selects a decoder, refit on the first half.')}</p>
            <p>${['population','neural','fusion'].map(k=>modelName(k)+' '+format(rep.validationScores[k].auc)).join(' · ')}</p>
            <p>${t('对留出序列按 16 个相邻合格试次循环成块抽样 1,000 次，区间为配对差值百分位。时间错配对照将整个测试段的融合特征循环移位三分之一。','1,000 circular block resamples of 16 adjacent eligible trials. The interval uses paired percentiles. Misalignment rolls fusion features by a third of the whole test period.')}</p>
            <p>${t('输入为刺激前三十帧和刺激期内的荧光，融合加入投影匹配权重、跑速与位移。全场投影包含后段信息，仅评估回顾性场内分类。','Input covers thirty pre-stimulus frames and the stimulus response. Fusion adds projection weights, speed and motion. The full-session projection includes test-period information. This is retrospective within-session decoding.')}</p>
          </details>
        </div>
      </section>
      <section class="panel wrong-list">
       <div class="bar"><h2>${icon('flag')}${t('误判复核','Inspect errors')}</h2>${select('mistake-model','Model',MODELS.map(k=>[k,modelName(k)]),model)}</div>
       <div id="wrong-items"></div>
       <div class="eval-copy"><p class="hint">${t('按预测与标签的绝对差降序，选择任一试次回到视野。','Ranked by absolute error. Select a trial to inspect the original field.')}</p><button id="scores-csv" class="text-button">${icon('save',16)}${t('导出本场逐试次分数','Export per-trial scores')}</button></div>
      </section>
    </div>
    <section class="panel eval-table device-test">
      <div class="bar"><h2>${icon('chip')}${t('本机复测','Device test')}</h2><div class="actions">${select('device-engine','Runtime',[['portable',modeName('portable')],['wasm','ONNX Web']],app.mode==='wasm'?'wasm':'portable')}<button class="primary" id="run-bench">${icon('play',15)}${t('复测','Run test')}</button></div></div>
      <div id="live-result" aria-live="polite"></div>
      <div class="eval-copy"><p class="hint">${t('在此设备重算本场四个解码器，对照当前版本的参考分数。加载器与特征提取不计入热推理。ONNX Web 首次需约 14.2 MiB。','Recompute all four decoders on this device against the reference scores. Warm timing excludes loading and feature extraction. ONNX Web downloads about 14.2 MiB once.')} ${t('已读取数据与权重','Loaded data and weights')} ${mb(s.bytes)}.</p></div>
      <details class="eval-details"><summary>${t('开发机实测 · ONNX CPU','Recorded on the build CPU · ONNX')} ${icon('chevron',15)}</summary>
        <div class="table-wrap"><table><thead><tr><th>${t('模型','Model')}</th><th>${t('参数','Params')}</th><th>Bytes</th><th>${t('首跑 ms','First ms')}</th><th>p50 µs</th><th>p95 µs</th><th>Max |Δ|</th></tr></thead>
          <tbody>${Object.entries(stats.deploy).map(([k,z])=>`<tr><td>${modelName(k)}</td><td>${z.parameters}</td><td>${z.bytes}</td><td>${z.coldMs.toFixed(2)}</td><td>${z.medianUs.toFixed(2)}</td><td>${z.p95Us.toFixed(2)}</td><td>${z.maxAbs.toExponential(1)}</td></tr>`).join('')}</tbody></table></div>
        <div class="eval-copy"><p class="hint">${rt.architecture} · Python ${rt.python} · ORT ${rt.ort} · 1 ${t('线程，预热 15 次后测量 300 次单样本调用。首跑包括创建会话。训练评测进程末端 RSS','thread. 15 warm-ups, 300 single-vector calls. First includes session creation. Training/evaluation process ending RSS')} ${rt.endRssMiB} MiB.</p></div>
      </details>
    </section>
    <div class="eval-layout">
    <section class="panel eval-table">
      <div class="bar"><h2>${icon('layers')}${t('跨视野错位核查','Cross-field registration')}</h2></div>
      <div class="table-wrap"><table><thead><tr><th>${t('位移','Shift')}</th><th>${t('亮度差','Intensity')}</th><th>${t('模型 AUROC','Model AUROC')}</th><th>${t('平衡准确率','Bal. acc.')}</th></tr></thead><tbody>
        ${Object.entries(stats.visual.registration).map(([r,k])=>`<tr><td>${r} px</td><td>${format(k.brightnessAUC)}</td><td>${format(k.model.auc)}</td><td>${format(k.model.balanced)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="eval-copy"><p class="hint">${t('另两场训练，原始掩膜与人工平移成对测试。裁边样本排除。亮度差是独立排序基线。高 AUROC 不保证 0.5 阈值适用。','Trained on the other fields. Paired original vs shifted masks, clipped regions excluded. The intensity gap is a ranking baseline. A high AUROC does not ensure a usable 0.5 cutoff.')}</p>
      <details><summary>${t('清晰度实验','Focus control')} ${icon('chevron',15)}</summary>
      ${Object.entries(stats.visual.focus).map(([r,k])=>`<p>σ ${r} px · AUROC ${format(k.model.auc)} · ${t('平衡准确率','Bal. acc.')} ${format(k.model.balanced)}</p>`).join('')}
      <p>${t('每个条件比较 64 个原图块与同位置的高斯模糊块。未在真实镜头故障上验证。','Each condition pairs 64 original tiles with Gaussian-blurred copies. Real lens faults have not been validated.')}</p></details></div>
    </section>
    <section class="panel router-results"><div class="bar"><h2>${icon('trace')}${t('受限指令路由','Intent routing')}</h2></div>
     <div class="eval-copy"><h3>${t('初版 62 / 64','Initial 62 / 64')}</h3><p>${t('两个无关问题被误分到质控与检索。加入领域词检查后，回归 64 / 64，新措辞 32 / 32。','Two unrelated requests were routed to audit and search. With domain-word gating, 64 / 64 regressions and 32 / 32 new examples passed.')}</p>
     <p class="hint">${t('120 条自编中英训练语句，词项加权与多类逻辑回归。只选择六个只读工作流，不生成脚本。测试由开发者编写，不能代表任意自然语言。','120 authored examples, weighted terms and multinomial logistic regression. Six read-only workflows. No generated code. These authored tests do not measure general language ability.')}</p>
     <a class="text-button" href="./data/router-checks.json" download>${icon('save',16)}${t('查看 96 条检查','Get 96 checks')}</a></div>
    </section></div>`
  function wrong(){
    const scores=s.scores[model]
    const error=eligible.filter(r=>Number(scores[r.i]>=.5)!==r.y)
      .sort((a,b)=>Math.abs(scores[b.i]-b.y)-Math.abs(scores[a.i]-a.y))
    $('#wrong-items').innerHTML=`<div class="error-caption"><b>${error.length} / ${eligible.length}</b> ${t('个试次','trials')}</div>
      <div class="wrong-line head"><span>${t('试次','Trial')}</span><span>${t('分数','Score')}</span><span>${t('真实对比度','Reference')}</span></div>
      ${error.slice(0,5).map(x=>`<button class="wrong-line" data-jump="${x.trial}"><b>#${x.trial}</b><code>${scores[x.i].toFixed(3)}</code><span>${x.ct}%</span></button>`).join('')}`
    $$('[data-jump]').forEach(b=>b.onclick=()=>app.replay({session:s.sid,trial:+b.dataset.jump,instruction:t('解码这个片段','Decode this trial'),route:model}))
  }
  $('#mistake-model').onchange=e=>{model=e.target.value;wrong()}
  $('#download-benchmark').onclick=()=>save('BioAI-benchmark.json',JSON.stringify(app.ctx.benchmark,null,2))
  $('#scores-csv').onclick=()=>save('BioAI-'+s.sid+'-scores.csv',
    ['session,trial,contrast_pct,target,'+MODELS.join(','),...eligible.map(r=>[s.sid,r.trial,r.ct,r.y,...MODELS.map(k=>s.scores[k][r.i].toFixed(8))].join(','))].join('\r\n'),'text/csv')
  $$('[data-sid]').forEach(b=>b.onclick=()=>{if(!live)app.load(b.dataset.sid)})
  $('#run-bench').onclick=async()=>{
    if(live)return
    const mode=$('#device-engine').value,holder=$('#live-result'),b=$('#run-bench')
    live=true;b.disabled=true
    try{
      const rows=[]
      for(let k of MODELS){
        if(!alive)return
        holder.textContent=t('正在复测 · ','Computing · ')+modelName(k)
        await new Promise(resolve=>requestAnimationFrame(resolve))
        const matrix=eligible.map(r=>s.features[r.i][k])
        const start=performance.now()
        const measured=await predictBatch(s,k,matrix,mode)
        const cold=performance.now()-start
        let samples=[]
        for(let j=0;j<12;j++){
          const before=performance.now()
          await predictBatch(s,k,matrix,mode)
          samples.push(performance.now()-before)
        }
        samples=samples.slice(2).sort((a,b)=>a-b)
        rows.push({key:k,auc:auc(eligible.map(v=>v.y),measured),
          maxError:Math.max(...measured.map((v,i)=>Math.abs(v-s.scores[k][eligible[i].i]))),
          firstBatchMs:cold,medianBatchMs:(samples[4]+samples[5])/2,allTimesMs:samples})
      }
      if(!alive)return
      deviceResults={session:s.sid,mode,n:eligible.length,rows}
      holder.innerHTML=`<div class="table-wrap"><table><thead><tr><th>${modeName(mode)} · ${eligible.length}</th><th>AUROC</th><th>Max |Δ|</th><th>${t('首批 ms','First ms')}</th><th>${t('整批中位 ms','Batch p50 ms')}</th></tr></thead><tbody>
        ${rows.map(r=>`<tr><td>${modelName(r.key)}</td><td>${r.auc.toFixed(5)}</td><td>${r.maxError.toExponential(1)}</td><td>${r.firstBatchMs.toFixed(2)}</td><td>${r.medianBatchMs.toFixed(2)}</td></tr>`).join('')}</tbody></table></div>
        <div class="eval-copy"><button class="text-button" id="save-live">${icon('save',16)}${t('保存设备复测数据','Save device measurements')}</button><p class="hint">${t('预热两批后测十批。每批为全部合格试次，浏览器计时分辨率有限。','Ten batches after two warm-ups. Each batch covers all eligible trials. Browser timer precision is limited.')}</p></div>`
      $('#save-live').onclick=()=>save('BioAI-device-'+s.sid+'.json',JSON.stringify(deviceResults,null,2))
    }catch(e){console.error(e);holder.textContent=reason(mode==='wasm'?'WASM_UNAVAILABLE':e.message)}
    finally{b.disabled=false;live=false}
  }
  wrong()
  return ()=>{alive=false}
}

