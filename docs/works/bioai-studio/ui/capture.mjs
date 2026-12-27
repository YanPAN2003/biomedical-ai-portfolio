import {$,$$,esc,t,icon,btn,select,reason,save,toast,percent,signed} from './base.mjs'
import {focusTiles,average,linear,clamp,round} from '../core/math.mjs'
import {sensor,imageHeader,mediaKind,summarize,correlate,frameGray} from '../core/media.mjs'
import {projection,plotSignal} from './optics.mjs'

export function capture(root,app){
  const {s}=app,once=s.features[app.i]
  let roi=27,seq=0,video=null,stream=null,localURL=null,lastTick=-1,frameHandle=0,active=true,live=false
  let source='sample',held=false,recorded={times:[],values:[]},ref=null,showGrid=true,sync=false,buffer=null,stats=null
  const sampleCell=once.response.map((_,i)=>i).sort((a,b)=>Math.abs(once.response[b])-Math.abs(once.response[a]))[0]
  const sample={times:s.tensor(app.i,0),values:s.tensor(app.i,sampleCell+4)}
  const draft=document.createElement('canvas');draft.width=draft.height=512
  const image=draft.getContext('2d',{willReadFrequently:true})
  root.innerHTML=`<div class="page-heading"><div><h1>${t('现场采集','Live capture')}</h1><p>${t('从本地画面提取亮度信号，用时间戳核对独立传感器记录。','Extract a brightness trace and align it to an independent sensor recording.')}</p></div>
    <button class="secondary" id="save-summary">${icon('save')}${t('导出数值摘要','Save summary')}</button></div>
    <div class="capture-grid">
     <section class="panel">
       <div class="bar"><h2>${icon('capture')}${t('图像输入','Image input')}</h2><div class="actions compact"><button class="quiet" id="example">${t('公开样例','Example')}</button>
       <button class="secondary" id="open-media">${icon('upload',16)}${t('本地文件','Open file')}</button>
       <button class="primary" id="camera">${icon('capture',16)}${t('开启相机','Camera')}</button></div></div>
       <div class="capture-stage"><canvas id="source" width="512" height="512" aria-label="${t('点击选择采样区域','Select a sampling tile')}"></canvas>
       <div class="sample-title" id="source-label"></div><button id="grid" class="floating">${icon('layers',16)}${t('网格','Grid')}</button></div>
       <div class="capture-bar"><button class="secondary" id="stop" hidden>${icon('stop',15)}${t('停止输入','Stop input')}</button><button class="secondary" id="replay-media" hidden>${icon('reset',16)}${t('重播','Replay')}</button>
        <div id="camera-state" role="status"></div></div>
       <div class="eval-copy"><p class="hint">${t('PNG / JPEG ≤ 8 MiB 或 MP4 / WebM ≤ 48 MiB、≤ 180 秒。保留中心正方形并采样至 512 × 512。只在点击后请求相机，无麦克风。','PNG / JPEG ≤ 8 MiB or MP4 / WebM ≤ 48 MiB, up to 180 seconds. The center square is sampled at 512 × 512. Camera access is opt-in, without audio.')}</p>
       <p class="hint">${t('不导入患者或身份资料。输入仅留在本标签页，离开本页释放相机并清空数据。','Do not import patient or identifying material. Media stays in this tab. Leaving the page clears it and releases the camera.')}</p></div>
      </section>
      <div class="capture-right">
        <section class="panel"><div class="bar"><h2>${icon('chip')}${t('实时图像质控','Image quality')}</h2><small>64 tiles · CPU</small></div>
          <div class="readings" id="reading"></div>
          <div class="eval-copy"><p class="hint">${t('模型只学过公开显微投影与人工高斯模糊的差别。普通相机和其他来源均属域外，只作工程演示。','The model distinguishes public microscope projections from Gaussian-blurred copies. A webcam or other source is out of domain. Use for demonstration only.')}</p></div>
        </section>
        <section class="panel"><div class="bar"><h2 id="signal-title">${t('亮度信号','Brightness')}</h2><button id="save-trace" class="text-button">${icon('save',15)} CSV</button></div>
         <div class="signal-wrap"><canvas id="capture-signal"></canvas></div><div class="eval-copy"><p id="light-info" class="hint"></p></div></section>
        <section class="panel sensor-panel"><div class="bar"><h2>${icon('pulse')}${t('独立传感器','Sensor input')}</h2><div class="actions compact"><button class="quiet" id="template">${t('样例','Example')}</button><button id="csv" class="secondary">${icon('upload',16)} CSV / JSON</button></div></div>
         <div class="eval-copy" id="sensor-body">
         <p class="hint" id="csv-info">${t('CSV 表头 time_s,signal 或单通道 SenML JSON（n, t, v）。8–20,000 个数值点，时间严格递增，最大 1 MiB。','CSV time_s,signal or one SenML JSON stream (n, t, v). 8–20,000 numeric rows, strictly increasing time, up to 1 MiB.')}</p>
         <canvas id="sensor" hidden></canvas>
         <label class="check" id="align-csv" hidden><input id="agree" type="checkbox">${t('确认两路的起点代表同一时刻','I confirm both streams have the same start time')}</label>
         <p id="paired" class="hint"></p>
         </div>
        </section>
      </div></div><input type="file" id="media" hidden accept="image/png,image/jpeg,video/mp4,video/webm"><input type="file" id="numbers" hidden accept=".json,.csv,text/csv,application/senml+json,application/json">`
  const canvas=$('#source'),ctx=canvas.getContext('2d'),signal=$('#capture-signal')
  const labels=()=>({sample:t('公开最大投影','Public projection'),photo:t('本地图像','Local image'),camera:t('相机 · 本地','Camera · local'),video:t('本地视频','Local video')})
  function dispose(){
    seq++;live=false;cancelAnimationFrame(frameHandle)
    if(video){video.onended=video.onerror=null;video.pause();video.srcObject=null;video.removeAttribute('src');video.load();video=null}
    if(stream){for(const track of stream.getTracks())track.stop();stream=null}
    if(localURL){URL.revokeObjectURL(localURL);localURL=null}
  }
  function clearTrace(){
    recorded={times:[],values:[]};lastTick=-1;sync=false;$('#agree').checked=false
  }
  function paint(){
    if(!buffer)return
    ctx.drawImage(draft,0,0)
    if(showGrid){
      for(let j=0;j<64;j++){
        const x=(j%8)*64,y=(j>>3)*64
        ctx.lineWidth=1;ctx.strokeStyle='#d2eceb47';ctx.strokeRect(x+.5,y+.5,63,63)
        if(buffer.focus[j]>.5){ctx.fillStyle='rgba(255,174,100,'+(.12*buffer.focus[j])+')';ctx.fillRect(x,y,64,64)}
      }
    }
    const x=roi%8*64,y=(roi>>3)*64
    ctx.strokeStyle='#ffd195';ctx.lineWidth=2.5;ctx.strokeRect(x+2,y+2,60,60)
    ctx.fillStyle='#ffe0a34d';ctx.fillRect(x,y,64,64)
  }
  function readings(){
    const x=roi%8*64,y=(roi>>3)*64
    let value=0
    for(let v=y;v<y+64;v++)for(let u=x;u<x+64;u++)value+=buffer.gray[v*512+u]
    value/=4096
    stats={tile:roi+1,mean:round(value,4),blur:round(buffer.focus[roi],4),ms:buffer.cost}
    const names=[[t('选区亮度','Tile mean'),value.toFixed(1)],[t('模糊分数','Blur score'),buffer.focus[roi].toFixed(3)],[t('特征与推理','Features + ML'),buffer.cost.toFixed(1)+' ms']]
    $('#reading').innerHTML=names.map(([a,b])=>`<div><small>${a}</small><b>${b}</b></div>`).join('')
    $('#source-label').textContent=labels()[source]+' · '+t('选区','Tile')+' '+(roi+1)
    $('#camera-state').textContent=source==='sample'?t('样例使用原始像素计算，显示已增强。','Display enhanced. Scores use original pixels.'):
      (live?t('正在采样','Sampling'):held?t('已停止，保留最后一帧','Stopped at last frame'):t('点选网格检查局部','Select a tile to inspect'))
    return value
  }
  function updateSensor(){
    if(!ref)return
    const m=summarize(ref)
    $('#sensor').hidden=false
    $('#csv-info').textContent=ref.format+' '+(ref.unit||'')+' · '+m.n+' '+t('个采样点','samples')+' · '+m.rate.toFixed(2)+' Hz · '+t('时间间隙','Gaps')+' '+m.gaps+' · σ '+m.std.toFixed(3)
    plotSignal($('#sensor'),[{...ref,color:'#b0b9c2'}],m)
    $('#align-csv').hidden=!['camera','video'].includes(source)||!recorded.times.length
    const pair=sync?correlate(recorded,ref):null
    $('#paired').textContent=!sync?'':pair?'Pearson r = '+signed(pair.r)+' · Spearman ρ = '+signed(pair.rho)+' · n = '+pair.n+' · '+t('线性插值，不外推','Interpolated, no extrapolation'):t('对应点不足或方差为零','Too few matches or no variance')
  }
  function plot(){
    const trace=source==='sample'?sample:recorded,m=summarize(trace)
    $('#signal-title').textContent=source==='sample'?'ΔF/F · ROI '+(sampleCell+1):t('选区亮度','Tile brightness')
    $('#save-trace').disabled=trace.times.length<8
    plotSignal(signal,[{...trace,color:'#9cc2c2'}],m||{})
    $('#light-info').textContent=source==='sample'?t('本场高响应细胞的真实信号，非静态投影提取。','Measured response of an active cell. It is independent of the displayed tile.'):
      (m?m.n+' '+t('点','samples')+' · '+m.rate.toFixed(1)+' Hz · '+m.duration.toFixed(2)+' s · '+t('间隙','Gaps')+' '+m.gaps:t('视频或相机输入时记录亮度。切换网格后重新计时。','Choose video or camera to record brightness. Changing tile resets the clock.'))
    updateSensor()
  }
  function process(gray){
    const start=performance.now()
    const focus=focusTiles(gray).map(x=>linear(s.models.focus,x).score)
    buffer={gray,focus,cost:round(performance.now()-start,3)}
    paint()
    return readings()
  }
  function frame(source,w,h){
    const d=Math.min(w,h)
    if(!d||w*h>16000000)throw Error('INVALID_IMAGE')
    image.fillStyle='#000';image.fillRect(0,0,512,512)
    image.drawImage(source,(w-d)/2,(h-d)/2,d,d,0,0,512,512)
    const rgba=image.getImageData(0,0,512,512)
    return process(frameGray(rgba.data))
  }
  function stop(){
    if(!active)return
    held=true;dispose()
    $('#stop').hidden=true;$('#replay-media').hidden=source!=='video'
    if(buffer){readings();plot()}
  }
  function sampleMode(){
    dispose();clearTrace();replayFile=null;source='sample';held=false;$('#stop').hidden=true;$('#replay-media').hidden=true
    image.drawImage(app.optics.map,0,0);process(s.gray);plot()
  }
  function tick(now){
    if(!active||!live||!video)return
    if(video.readyState>=2){
      const t0=source==='camera'?now/1000:video.currentTime
      if(lastTick<0||t0-lastTick>=.09){
        const start=recorded.origin??t0;recorded.origin=start;lastTick=t0
        try{
          const value=frame(video,video.videoWidth,video.videoHeight)
          recorded.times.push(t0-start);recorded.values.push(value)
          if(recorded.times.length>1800){recorded.times.shift();recorded.values.shift()}
          plot()
        }catch(e){stop();toast(reason(e.message));return}
      }
    }
    frameHandle=requestAnimationFrame(tick)
  }
  let replayFile=null
  async function openVideo(file=null){
    dispose();clearTrace()
    const my=seq;held=false
    try{
      const v=document.createElement('video');video=v;v.muted=true;v.playsInline=true
      if(file){
        const type=mediaKind(new Uint8Array(await file.slice(0,32).arrayBuffer()))
        if(!active||my!==seq)return
        localURL=URL.createObjectURL(new Blob([file],{type}));v.src=localURL;source='video';replayFile=file
      }else{
        if(!navigator.mediaDevices?.getUserMedia)throw Error('CAMERA_UNAVAILABLE')
        const feed=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:720},facingMode:{ideal:'environment'}},audio:false})
        if(!active||document.hidden||my!==seq){feed.getTracks().forEach(t=>t.stop());return}
        stream=feed;v.srcObject=feed;source='camera';replayFile=null
        for(const track of stream.getTracks())track.onended=()=>{if(my===seq)stop()}
      }
      await v.play()
      if(!active||my!==seq)return
      if(file&&(!Number.isFinite(v.duration)||v.duration>180))throw Error('INVALID_FILE')
      v.onended=()=>{if(my===seq)stop()};v.onerror=()=>{if(my===seq)stop()}
      live=true;$('#stop').hidden=false;$('#replay-media').hidden=true
      tick(performance.now())
    }catch(e){
      if(!active||my!==seq)return
      sampleMode()
      const message=reason(file?'INVALID_FILE':'CAMERA_UNAVAILABLE')
      $('#camera-state').textContent=message;toast(message)
    }
  }
  canvas.onclick=e=>{
    const b=canvas.getBoundingClientRect()
    roi=clamp(Math.floor(8*(e.clientX-b.left)/b.width),0,7)+8*clamp(Math.floor(8*(e.clientY-b.top)/b.height),0,7)
    clearTrace();paint();readings();plot()
  }
  $('#camera').onclick=()=>openVideo()
  $('#stop').onclick=stop
  $('#example').onclick=sampleMode
  $('#replay-media').onclick=()=>replayFile&&openVideo(replayFile)
  $('#grid').onclick=()=>{showGrid=!showGrid;paint()}
  $('#open-media').onclick=()=>$('#media').click()
  $('#media').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    try{
      if(f.size>48*1024**2)throw Error('BODY_LIMIT')
      if(f.type.startsWith('video/')||/\.(mp4|webm)$/i.test(f.name))return openVideo(f)
      if(f.size>8*1024**2)throw Error('BODY_LIMIT')
      const before=seq,bytes=new Uint8Array(await f.arrayBuffer()),header=imageHeader(bytes)
      if(!active||before!==seq)return
      dispose();clearTrace();const my=seq
      const bitmap=await createImageBitmap(new Blob([bytes],{type:header.type}))
      try{
        if(!active||my!==seq)return
        replayFile=null;source='photo';held=false;$('#stop').hidden=true;$('#replay-media').hidden=true
        frame(bitmap,bitmap.width,bitmap.height);plot()
      }finally{bitmap.close()}
    }catch(err){toast(reason(err.name==='Error'?err.message:'INVALID_IMAGE'))}
  }
  $('#csv').onclick=()=>$('#numbers').click()
  $('#numbers').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    try{
      if(f.size>1024*1024)throw Error('BODY_LIMIT')
      const parsed=sensor(await f.text());if(!active)return
      const t0=parsed.times[0]
      ref={...parsed,times:parsed.times.map(x=>x-t0),values:parsed.values}
      sync=false;$('#agree').checked=false;updateSensor()
    }catch(error){toast(reason(error.message))}
  }
  $('#agree').onchange=e=>{sync=e.target.checked;updateSensor()}
  const saveCsv=(name,trace)=>save('BioAI-'+name+'.csv',['time_s,signal',...trace.times.map((v,i)=>[v.toFixed(6),trace.values[i].toFixed(7)].join(','))].join('\r\n'),'text/csv')
  $('#template').onclick=()=>saveCsv('example-wheel',{times:sample.times,values:s.tensor(app.i,1)})
  $('#save-trace').onclick=()=>saveCsv(source==='sample'?'example-dff':'brightness',source==='sample'?sample:recorded)
  $('#save-summary').onclick=()=>save('BioAI-capture-summary.json',JSON.stringify({
    schema:'bioai.capture/1',source,sessionModel:s.sid,sample:source==='sample'?{session:s.sid,trial:s.data.trials[app.i].trial,roi:sampleCell+1,signal:'dff'}:null,
    traceKind:source==='sample'?'dff':source==='photo'?null:'brightness',quality:stats,modelSHA256:s.stats.deploy.focus.sha256,
    traceSummary:summarize(source==='sample'?sample:recorded),sensor:ref?{...summarize(ref),format:ref.format,unit:ref.unit||null}:null,
    alignment:sync&&ref?correlate(recorded,ref):null,rawMedia:false
  },null,2))
  function hidden(){if(document.hidden&&(live||stream||video))stop()}
  document.addEventListener('visibilitychange',hidden)
  window.addEventListener('pagehide',stop)
  sampleMode()
  const observer=new ResizeObserver(()=>{if(active)plot()});observer.observe(signal)
  return ()=>{active=false;dispose();observer.disconnect();document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',stop);replayFile=buffer=ref=null}
}

