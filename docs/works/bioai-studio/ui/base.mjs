let lng='zh'
export const t=(zh,en)=>lng==='zh'?zh:en
export const setLang=v=>{lng=v==='en'?'en':'zh';document.documentElement.lang=t('zh-CN','en')}
export const $=(s,parent=document)=>parent.querySelector(s)
export const $$=(s,parent=document)=>[...parent.querySelectorAll(s)]
export const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
export const pad=n=>String(n).padStart(2,'0')
export const percent=(v,d=1)=>(100*v).toFixed(d)+'%'
export const signed=(v,d=3)=>(v>0?'+':'')+v.toFixed(d)
export const fmtTime=s=>pad(Math.floor(s/60))+':'+pad(Math.floor(s)%60)+'.'+Math.floor(s*10)%10
export const mb=n=>(n/1048576).toFixed(1)+' MiB'
export const short=s=>s?s.slice(0,8)+'…'+s.slice(-4):'—'
const paths={
  scope:'M3 12h4l3-7 4 14 3-7h4 M4 7V4h3 M20 7V4h-3 M4 17v3h3 M20 17v3h-3',
  capture:'M4 7h4l2-3h4l2 3h4q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  history:'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5 M12 7v5l4 2',
  bench:'M4 20V4m0 16h17M8 16v-5m5 5V6m5 10V9',
  info:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 11v5m0-9v.4',
  globe:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M3 12h18M12 3Q4 12 12 21Q20 12 12 3',
  local:'M4 4h16v12H4zM2 20h20',
  save:'M3 14v5q0 2 2 2h14q2 0 2-2v-5 M12 3v12m-4-4 4 4 4-4',
  file:'M6 3h8l5 5v13H6z M14 3v5h5 M9 13h7M9 17h5',
  upload:'M3 14v5q0 2 2 2h14q2 0 2-2v-5 M12 16V3m-4 4 4-4 4 4',
  layers:'M2 8l10-5 10 5-10 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  play:'M7 4l13 8-13 8z',pause:'M7 5h3v14H7zM14 5h3v14h-3z',
  prev:'M5 5v14m13 0L8 12l10-7z',next:'M19 5v14M6 5l10 7-10 7z',
  clock:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0m-9-5v5l3 2',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  eye:'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  check:'m5 12 4 4L19 6',
  plus:'M4 12h16M12 4v16',minus:'M4 12h16',
  reset:'M4 9a8.5 8.5 0 1 1 0 6 M4 4v5h5',
  zoom:'M18 10a8 8 0 1 0-16 0 8 8 0 1 0 16 0M16 16l5 5M6 10h8m-4-4v8',
  trace:'M3 4h6v5H3zM15 15h6v5h-6zM6 9v8h9M12 6h6v6',
  chip:'M5 5h14v14H5zM9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3 M19 9h3m-3 6h3',
  cross:'M7 3H4v4m13-4h3v4M7 21H4v-4m13 4h3v-4M12 7v10M7 12h10',
  settings:'M4 7h4m4 0h8M4 17h8m4 0h4 M8 4v6h4V4z M12 14v6h4v-6z',
  close:'M5 5l14 14M5 19 19 5',
  chevron:'m7 10 5 5 5-5',
  code:'M8 6l-6 6 6 6 M16 6l6 6-6 6M14 4l-4 16',
  database:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  flag:'M5 21V4m0 0q3-3 7 0t7 0v10q-3 3-7 0t-7 0',
  search:'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0m-2 5 6 6',
  lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2 M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  alert:'M12 3 2 20h20L12 3zM12 9v5m0 3v.2',
  expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  copy:'M8 8h12v13H8zM4 15H3V3h12v1',
  list:'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10',
  dot:'M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0M14 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
  stop:'M6 6h12v12H6z'
}
export const icon=(name,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" aria-hidden="true" fill="'+(['play','pause','stop'].includes(name)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[name]||paths.dot)+'"/></svg>'
export const btn=(id,glyph,label,cls='icon-btn')=>'<button type="button" class="'+cls+'" id="'+id+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+icon(glyph)+'</button>'
export const option=(v,label,sel)=>'<option value="'+esc(v)+'" '+(v===sel?'selected':'')+'>'+esc(label)+'</option>'
export const select=(id,label,items,sel,cls='')=>'<label class="select '+cls+'"><select id="'+id+'" aria-label="'+esc(label)+'">'+items.map(([v,k])=>option(v,k,sel)).join('')+'</select>'+icon('chevron',16)+'</label>'
export const modelName=k=>({fusion:t('多模态融合','Fusion'),neural:t('神经信号','Neural'),speed:t('仅跑速','Speed only'),population:t('群体统计','Population'),spatial:t('空间配准','Registration'),focus:t('清晰度','Focus'),auto:t('自动调度','Auto'),constant:t('恒定输出','Constant'),misaligned:t('时间错配','Misaligned')})[k]||k
export const toolName=x=>({classify_task:t('解析指令','Route intent'),inspect_record:t('核验时间与来源','Validate clock'),inspect_alignment:t('检查图像配准','Inspect masks'),extract_window:t('提取信号响应','Extract signals'),decode_trial:t('解码刺激','Decode contrast'),compare_decoders:t('运行模型对照','Compare models'),find_patterns:t('检索相似试次','Find matches'),reference:t('核对原始标签','Check reference')})[x]||x
export const statusLabel=v=>({PASS:t('通过','Passed'),REVIEW:t('待复核','Review'),HOLD:t('已拦截','Held')})[v]||v
export const modeName=x=>({native:'ONNX CPU',portable:t('浏览器 CPU','Browser CPU'),wasm:'ONNX Web',mcp:'MCP stdio'})[x]||x
export const taskName=x=>({decode:t('解码','Decode'),match:t('相似检索','Match'),rank:t('响应排序','Rank'),compare:t('模型对照','Compare'),align:t('配准','Align'),audit:t('质控','Audit'),reject:t('未识别','Declined')})[x]||x
export const phrase=x=>({decode:t('解码当前刺激并定位主要贡献细胞','Decode the current stimulus and locate key cells'),rank:t('找出响应最强的细胞','Rank the most active cells'),align:t('核对空间配准','Verify spatial registration'),match:t('检索相似试次','Find similar trials'),compare:t('比较四种解码模型','Compare all models'),audit:t('核查时间戳和单位','Audit time units')})[x]||''
export const reason=x=>({
  COMPLETE:t('所有必要证据已引用','Required evidence linked'),
  LOW_MARGIN:t('分数接近分界，建议人工复核','Close to the decision boundary'),
  DISAGREEMENT:t('模型判断存在分歧','Models disagree'),
  MISMATCH:t('预测与实验标签不一致','Prediction differs from reference'),
  OUTSIDE_TARGET:t('中间对比度或空白，不计入二分类','Intermediate or blank trial, outside test labels'),
  UNIT_CONFLICT:t('按秒读取会超出原始时钟','Seconds would exceed the recording clock'),
  SPATIAL_GATE:t('掩膜位置已改变，停止解码','Mask geometry changed. Decoder stopped.'),
  CALL_BUDGET:t('调用次数达到上限','Tool-call limit reached'),
  MODEL_BUDGET:t('模型参数超出限额','Decoder is over budget'),
  INVALID_EVIDENCE:t('报告引用了不存在的证据','Missing evidence reference'),
  INTEGRITY_MISMATCH:t('文件摘要不符，已停止读取','Checksum mismatch. File rejected.'),
  INVALID_REPORT:t('请选择工作台导出的证据包','Choose an exported evidence JSON'),
  INVALID_PLAN:t('参数不在允许范围内','Unsupported plan parameters'),
  INVALID_CLOCK:t('时间戳必须严格递增','Time must increase strictly'),
  UNKNOWN_TRIAL:t('试次不在当前留出区间','Trial outside this held-out interval'),
  UNKNOWN_SESSION:t('未找到场次','Unknown recording'),
  TIMEOUT:t('调用超时','Timed out'),
  BODY_LIMIT:t('文件超出大小限制','File is too large'),
  WASM_UNAVAILABLE:t('ONNX Web 启动失败，请改用浏览器 CPU','ONNX Web unavailable. Use Browser CPU.'),
  OUT_OF_SCOPE:t('仅支持本地、只读的科研指令','Only local, read-only analysis is supported'),
  NO_DOMAIN_TERM:t('缺少任务关键词，请选一个示例','No task keyword. Try a preset.'),
  UNCERTAIN_INTENT:t('指令不明确，请改写或选示例','Unclear intent. Rephrase or select a preset.'),
  MISSING_ASSET:t('缺少运行文件，请重新加载','Missing asset. Reload the application.'),
  CAMERA_UNAVAILABLE:t('无法开启相机，可改用本地视频','Camera unavailable. Choose a local video.'),
  INVALID_FILE:t('文件格式或内容不符合要求','Invalid format or content'),
  INVALID_SENML:t('需要单通道 SenML 数值记录，检查时间、名称与单位','Expected one numeric SenML channel with consistent names and units'),
  INVALID_CSV:t('请使用 time_s,signal 两列数值','Expected two numeric columns, time_s,signal'),
  INVALID_IMAGE:t('需有效 PNG 或 JPEG，最大 1600 万像素','Valid PNG or JPEG required, up to 16 MP')
})[x]||String(x)
let toastTimer
export function toast(message){
  const node=$('#toast')
  node.textContent=message;node.classList.add('show');clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>node.classList.remove('show'),3600)
}
export function dialog(title,body,large=false){
  const d=$('#dialog')
  d.className=large?'large':''
  d.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2>'+btn('close-modal','close',t('关闭','Close'))+'</div><div class="dialog-body">'+body+'</div>'
  $('#close-modal').onclick=()=>d.close()
  d.onclick=e=>{if(e.target===d&&e.clientX<d.getBoundingClientRect().left)d.close()}
  if(!d.open)d.showModal()
  return d
}
export function save(name,text,type='application/json'){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}))
  a.download=name;a.href=url;document.body.appendChild(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),3000)
}
export function surface(canvas){
  let w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return null
  const scale=Math.min(2,devicePixelRatio||1)
  const ww=Math.round(w*scale),hh=Math.round(h*scale)
  if(canvas.width!==ww||canvas.height!==hh){canvas.width=ww;canvas.height=hh}
  const c=canvas.getContext('2d')
  c.setTransform(ww/w,0,0,hh/h,0,0);c.clearRect(0,0,w,h)
  return {c,w,h}
}
export function line(c,x,y,xx,yy,color,width=1){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke()
}
export function label(c,text,x,y,color='#91a2ab',align='left',font='12px Plex, monospace'){
  c.font=font;c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;c.fillText(text,x,y)
}

