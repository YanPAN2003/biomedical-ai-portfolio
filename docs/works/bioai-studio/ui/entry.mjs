import snapshot from '../snapshot.mjs'
const $=s=>document.querySelector(s), home=$('#observatory'),shell=$('#shell')
const txt=(a,b)=>document.documentElement.lang==='en'?b:a
const destinations=['lab','compare','align','capture','evaluation','journal']
const names=()=>[txt('显微视野','Microscope field'),txt('响应与融合','Response & fusion'),txt('配准核查','Registration'),txt('输入采集','Capture'),txt('模型评测','Evaluation'),txt('运行记录','Run history')]
const colors=['#c0b6ff','#ffbc72','#9687fd']
function spark(v,color,band=true){
 const mn=Math.min(...v),mx=Math.max(...v)
 const points=v.map((q,i)=>[(snapshot.time[i]+1)*120,55-(q-mn)/(mx-mn||1)*46])
 const line='M'+points.map(p=>p.join(',')).join(' L')
 return `<svg aria-hidden="true" viewBox="0 0 360 62" preserveAspectRatio="none">
 <path fill="${color}" opacity=".095" d="${line} L${points.at(-1)[0]},62 L${points[0][0]},62Z"/>
 <path fill="none" stroke="${color}" stroke-width="1.8" vector-effect="non-scaling-stroke" d="${line}"/>
 <circle cx="${points[17][0]}" cy="${points[17][1]}" r="3.3" fill="${color}"/></svg>`
}
const tag=i=>`<span class="destName">${names()[i]}<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5 3l5 5-5 5" stroke="currentColor" stroke-width="1.6"/></svg></span>`
const region=(i,body)=>`<a href="#${destinations[i]}" data-dest="${destinations[i]}" aria-label="${names()[i]}">${tag(i)}${body}</a>`

function draw(){
 const en=new URLSearchParams(location.search).get('lang')==='en'
 document.documentElement.lang=en?'en':'zh-CN'
 document.title='BioAI Studio · Multimodal Intelligence'
 const T=txt,n=names(),images=['entrance-art/field-neutral.png','entrance-art/response.svg','entrance-art/alignment.svg','entrance-art/capture.svg','entrance-art/evaluation.svg','entrance-art/journal-wide.svg'];
 const cards=destinations.map((dest,i)=>'<a class="bio-item" data-dest="'+dest+'" href="#'+dest+'" aria-label="'+n[i]+'"><img src="./'+images[i]+'" alt="" width="1000" height="1000" '+(i===0?'fetchpriority="high"':'')+'><span class="bio-item-label"><span>'+n[i]+'</span><span aria-hidden="true">↗</span></span></a>').join('');
 home.innerHTML='<header class="bio-nav wall-nav"><span>BIOAI STUDIO</span><aside class="bio-epigraph">'+T('若全身是眼，从哪里听声呢？若全身是耳，从哪里闻味呢？ <cite>— 《新约·哥林多前书》12:17</cite>','If the whole body were an eye, where were the hearing? If the whole were hearing, where were the smelling? <cite>— 1 Corinthians 12:17</cite>')+'</aside><div class="wall-actions"><a class="bio-launch" href="#lab">'+T('进入工作台','Enter workbench')+' <span aria-hidden="true">→</span></a><button id="lang" type="button">'+T('English','中文')+'</button></div></header><main class="bio-main atlas-cinema atlas-wall"><section class="bio-mosaic" aria-label="'+T('工作台入口','Workspace selection')+'">'+cards+'</section></main><footer class="bio-footer"><a href="https://doi.org/10.48324/dandi.000039/0.230223.1216" target="_blank" rel="noreferrer">Allen Institute · DANDI 000039 · CC BY 4.0</a></footer>'
 $('#lang').onclick=()=>{let u=new URL(location);u.searchParams.set('lang',en?'zh':'en');history.replaceState(null,'',u);draw();$('#lang').focus()}
 observer.disconnect()
}
function link(){
 if(home.hidden||!$('.lines'))return
 const frame=$('.landscape').getBoundingClientRect()
 const pt=(n,f=.5,g=.5)=>{const b=n.getBoundingClientRect();return [b.left+b.width*f-frame.left,b.top+b.height*g-frame.top]}
 $('.lines').innerHTML=Array.from(document.querySelectorAll('.wave svg'),(n,i)=>{
   const [x,y]=pt($('.pin'+i)),[a,b]=pt(n,0,.5)
   return `<path d="M${x+14} ${y} C${x+(a-x)*.68} ${y} ${a-95} ${b} ${a-42} ${b}" fill="none" stroke="${colors[i]}" stroke-width="1.2" opacity=".72"/>`
 }).join('')
}
const observer=new ResizeObserver(link)
let mod=null,turn=0,preload
function warm(){
 const sid=new URLSearchParams(location.search).get('session')
 const id=['701070416','788605284','793874958'].includes(sid)?sid:'701070416'
 const queue=new Map()
 for(const path of ['data/catalog.json','data/benchmark.json','model/router.json','data/'+id+'/record.json','model/'+id+'/weights.json','data/'+id+'/projection.u8','data/'+id+'/signals.f32']){
   queue.set(path,fetch(new URL('../'+path,import.meta.url)).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null))
 }
 let worker
 try{
   worker=new Worker(new URL('../core/process.mjs',import.meta.url),{type:'module'})
   worker.onerror=()=>{worker.terminate();worker=null}
   setTimeout(()=>{worker?.terminate();worker=null},12000)
 }catch{}
 return {take(){const w=worker;worker=null;return w},async get(path,fallback){
   const pending=queue.get(path)
   if(!pending)return fallback(path)
   queue.delete(path)
   const buf=await pending
   return buf?new Uint8Array(buf):fallback(path)
 }}
}
async function route(){
 const id=++turn,hash=location.hash.slice(1)
 const key=destinations.includes(hash)?hash:(!hash&&new URLSearchParams(location.search).has('session')?'lab':'home')
 const intro=key==='home'
 home.hidden=!intro;shell.hidden=intro
 window.scrollTo(0,0)
 if(intro){mod?.leave();const u=new URL(location);u.searchParams.delete('session');u.searchParams.delete('trial');history.replaceState(null,'',u);draw();return}
 observer.disconnect()
 try{
   const ready=import('./app.mjs')
   preload??=warm()
   mod=await ready
   if(id!==turn)return
   await mod.enter(key,preload)
   if(id===turn&&document.body.matches(':focus-within'))$('.brand')?.focus({preventScroll:true})
 }catch(e){
   console.error(e)
   $('#content').innerHTML=`<div class="wait">${txt('资源校验失败','Checksum mismatch')}<button class="primary" id="retry">${txt('重新加载','Reload')}</button><a href="#home">BioAI Studio</a></div>`
   $('#retry').onclick=()=>location.reload()
 }
}
window.addEventListener('hashchange',route)
route()
