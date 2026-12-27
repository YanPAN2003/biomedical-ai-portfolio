import {t,surface,label,line,pad,fmtTime,signed,percent} from './base.mjs'
import {clamp,average,sd,q} from '../core/math.mjs'
import {target} from '../core/runtime.mjs'

const mint='#9cc2c2', amber='#eac18b', grey='#a2a9ab'
const region=j=>'R'+pad(j+1)
function box(c,x,y,w,h,r,fill,stroke){
  c.beginPath();c.roundRect(x,y,w,h,r)
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke()}
}
function marker(c,x,y,txt,color){
  c.font='12px Plex,monospace'
  const w=Math.ceil(c.measureText(txt).width)+12
  box(c,x-w/2,y-10,w,20,4,'#17191bed',color+'99')
  label(c,txt,x,y,color,'center')
}
function maskPaths(roi){
  const area=new Path2D(),edge=new Path2D(),inside=new Set()
  for(let k=0;k<roi.runs.length;k+=2){
    const p=roi.runs[k],n=roi.runs[k+1]
    area.rect(p%512,p>>9,n,1)
    for(let i=0;i<n;i++)inside.add(p+i)
  }
  for(const p of inside){
    const x=p%512,y=p>>9
    if(!inside.has(p-512)){edge.moveTo(x,y);edge.lineTo(x+1,y)}
    if(!inside.has(p+512)){edge.moveTo(x,y+1);edge.lineTo(x+1,y+1)}
    if(!x||!inside.has(p-1)){edge.moveTo(x,y);edge.lineTo(x,y+1)}
    if(x===511||!inside.has(p+1)){edge.moveTo(x+1,y);edge.lineTo(x+1,y+1)}
  }
  return {area,edge}
}
export function projection(gray,boost=true){
  const layer=document.createElement('canvas')
  layer.width=layer.height=512
  const c=layer.getContext('2d'),pixels=c.createImageData(512,512)
  const hist=gray.slice().sort(),low=q(hist,.025),high=q(hist,.998)
  for(let i=0;i<gray.length;i++){
    const f=clamp((gray[i]-low)/(high-low||1))**.8
    const val=boost?Math.round(13+242*f):gray[i];const rgb=[val,val,val]
    pixels.data.set([...rgb,255],4*i)
  }
  c.putImageData(pixels,0,0)
  return layer
}
export function optics(s){
  const paths=s.data.rois.map(maskPaths)
  const scales=s.data.rois.map((r,k)=>{
    const z=s.features.map(f=>Math.abs(f.response[k])).sort((a,b)=>a-b)
    return Math.max(1e-5,q(z,.93))
  })
  const map=projection(s.gray),raw=projection(s.gray,false)
  const matrix=document.createElement('canvas')
  matrix.width=s.count;matrix.height=s.quality.length
  const ctx=matrix.getContext('2d'),data=ctx.createImageData(matrix.width,matrix.height)
  for(let y=0;y<matrix.height;y++)for(let x=0;x<matrix.width;x++){
    const r=s.features[x].response[y]/scales[y]
    const v=Math.min(1,Math.abs(r))**1.2
    const col=r>0?[24+119*v,24+169*v,24+170*v]:[24+211*v,24+142*v,24+55*v]
    data.data.set([...col,255],(y*matrix.width+x)*4)
  }
  ctx.putImageData(data,0,0)
  return {map,raw,matrix,paths,scales}
}
function coordinates(view,w,h){
  const z=view.zoom,scale=Math.min(w,h)*z/512
  return {scale,ox:w/2-clamp(view.cx,256/z,512-256/z)*scale,
          oy:h/2-clamp(view.cy,256/z,512-256/z)*scale}
}
export function pickCell(canvas,s,view,e){
  const b=canvas.getBoundingClientRect()
  const {scale,ox,oy}=coordinates(view,b.width,b.height)
  const x=(e.clientX-b.left-ox)/scale-view.dx,y=(e.clientY-b.top-oy)/scale-view.dy
  const nearest=s.data.rois.map((p,i)=>[Math.hypot(x-p.x,y-p.y),i]).sort((a,b)=>a[0]-b[0])[0]
  return nearest[0]*scale<Math.max(22,scale*20)?nearest[1]:-1
}
export function drawMap(canvas,s,v,o){
  const surfaceInfo=surface(canvas);if(!surfaceInfo)return
  const {c,w,h}=surfaceInfo, {scale,ox,oy}=coordinates(v,w,h)
  const selected=s.data.rois[v.roi]
  const px=r=>ox+(r.x+v.dx)*scale,py=r=>oy+(r.y+v.dy)*scale
  const x=px(selected),y=py(selected)
  c.fillStyle='#181a1b';c.fillRect(0,0,w,h)
  c.save();c.translate(ox,oy);c.scale(scale,scale)
  c.imageSmoothingEnabled=v.zoom<2
  c.drawImage(v.raw?o.raw:o.map,0,0)
  if(!v.raw&&v.masks){
    c.translate(v.dx,v.dy)
    for(let i=0;i<s.quality.length;i++){
      const active=i===v.roi
      const val=s.f[(v.i*30+v.bin)*s.channels+i+4]
      const frac=clamp((val-s.tensor(v.i,i+4)[0])/(2*o.scales[i]),0,1)
      const col=active?amber:(v.dx||v.dy?'#f19678':mint)
      c.fillStyle=col;c.globalAlpha=active?.38:.08+frac*.72;c.fill(o.paths[i].area)
      c.strokeStyle=col;c.globalAlpha=active?1:.48+frac*.48;c.lineWidth=(active?1.7:1.0)/scale
      c.stroke(o.paths[i].edge)
    }
  }
  c.restore()
  if(!v.raw&&v.masks){
    const r=clamp((Math.sqrt(selected.area/Math.PI)+8)*scale,16,68)
    c.strokeStyle=amber;c.lineWidth=1.4
    for(let k=0;k<4;k++){
      c.beginPath();c.arc(x,y,r,k*Math.PI/2+.21,k*Math.PI/2+1.36);c.stroke()
    }
    const tx=x>w*.58?x-r-32:x+r+32,ty=y<62?y+27:y-27
    line(c,x+(tx>x?r:-r)*.8,y+(ty>y?r:-r)*.6,tx,ty,amber,1)
    marker(c,clamp(tx,32,w-32),clamp(ty,20,h-20),region(v.roi),amber)
  }
  const vignette=c.createLinearGradient(0,h-55,0,h)
  vignette.addColorStop(0,'#08101600');vignette.addColorStop(1,'#061018df')
  c.fillStyle=vignette;c.fillRect(0,h-55,w,55)
  const units=v.zoom===1?50:25
  line(c,16,h-17,16+units*scale,h-17,'#edfaff',2)
  label(c,units+' px',16,h-33,'#ecf6fc')
  label(c,v.raw?t('原始最大投影','Raw projection'):v.masks?t('最大投影 · 信号叠加','Projection · ΔF/F overlay'):t('增强最大投影','Enhanced projection'),w-14,h-20,'#daebe9','right','12px Manrope,sans-serif')
}
export function traceOrder(s,v,n=6){
  const a=s.features[v.i].response
  let ranked=a.map((r,k)=>k).sort((i,j)=>Math.abs(a[j])-Math.abs(a[i]))
  const top=v.order?.length?v.order:ranked
  return [...new Set([v.roi,...top,...ranked])].slice(0,n)
}
export function chartRows(h){return Math.min(6,Math.max(4,Math.floor((h-52)/55)-1))}
export function drawTraces(canvas,s,v){
  const area=surface(canvas);if(!area)return
  const {c,w,h}=area,n=chartRows(h),rows=traceOrder(s,v,n)
  const left=44,right=w>390?56:43,start=31,stop=h-30,width=w-left-right,step=(stop-start)/(n+1)
  const at=k=>left+width*(k+.5)/30
  const onset=left+width/3
  c.fillStyle='#2e3537';c.fillRect(onset,start,width*2/3,stop-start)
  for(let i=0;i<=6;i++){
    const x=left+width*i/6
    line(c,x,start,x,stop,i===2?'#9fadaf':i%2?'#33383b':'#464c4e')
    if(i%2===0)label(c,['−1 s','0','+1','+2 s'][i/2],x,h-14,grey,'center')
  }
  label(c,'ΔF/F',5,15,grey)
  label(c,t('刺激期','Stimulus'),onset+7,15,mint,'left','12px Manrope,sans-serif')
  const time=s.tensor(v.i,0)[v.bin]
  label(c,signed(time,2)+' s',w-8,15,'#cfdfdf','right')
  for(let i=0;i<=n;i++){
    const speed=i===n,row=rows[i],y=start+i*step
    const key=speed?1:row+4,a=s.tensor(v.i,key)
    const m=average(a),amp=Math.max(.002,...a.map(z=>Math.abs(z-m)))
    const pt=k=>y+step*.5-(a[k]-m)/amp*(step*.36)
    const color=i===0?amber:speed?'#b0b9c2':mint
    if(!i){c.fillStyle='#ffc27e09';c.fillRect(0,y,w,step)}
    line(c,0,y,w,y,'#233034')
    label(c,speed?'cm/s':region(row),5,y+step/2,i===0||speed?color:'#b0cac7')
    c.beginPath();c.strokeStyle=color;c.lineWidth=i===0?2:1.55;c.lineJoin='round'
    for(let j=0;j<30;j++)j?c.lineTo(at(j),pt(j)):c.moveTo(at(j),pt(j))
    c.stroke()
    c.lineTo(at(29),y+step*.94);c.lineTo(at(0),y+step*.94);c.closePath()
    const gradient=c.createLinearGradient(0,y,0,y+step)
    gradient.addColorStop(0,color+'30');gradient.addColorStop(1,color+'00')
    c.fillStyle=gradient;c.fill()
    const cy=pt(v.bin)
    c.beginPath();c.fillStyle=color;c.arc(at(v.bin),cy,i===0?3.6:2.7,0,2*Math.PI);c.fill()
    c.strokeStyle='#0d181b';c.lineWidth=1;c.stroke()
    label(c,a[v.bin].toFixed(Math.abs(a[v.bin])>=10?1:2),w-5,y+step/2,color,'right')
  }
  line(c,at(v.bin),start,at(v.bin),stop,'#e4f6ec9e',1)
  line(c,0,stop,w,stop,'#29373a')
}
export function hitTrace(canvas,s,v,e){
  const b=canvas.getBoundingClientRect(),n=chartRows(b.height)
  const left=44,width=b.width-left-(b.width>390?56:43),y=e.clientY-b.top
  const row=Math.floor((y-31)/(b.height-61)*(n+1))
  if(row>=0&&row<n)v.roi=traceOrder(s,v,n)[row]
  v.bin=clamp(Math.floor((e.clientX-b.left-left)/width*30),0,29)
}
export function drawTimeline(canvas,s,v,o,mode){
  const area=surface(canvas);if(!area)return
  const {c,w,h}=area,L=0,W=w,top=6,H=h-29,x=i=>L+W*(i+.5)/s.count
  c.imageSmoothingEnabled=false
  if(mode==='raster'){
    c.drawImage(o.matrix,L,top,W,H)
    line(c,0,top+(v.roi+.5)*H/s.quality.length,w,top+(v.roi+.5)*H/s.quality.length,'#fff4d650')
  }else{
    c.fillStyle='#171a1c';c.fillRect(0,top,W,H)
    const route=v.route==='auto'?s.auto:v.route
    s.scores[route].forEach((score,i)=>{
      const y=target(s.data.trials[i].contrast)
      const a=x(i);const color=y==null?'#445258':(y===Number(score>=.5)?mint:'#f6a480')
      line(c,a,top+H*.5,a,top+H*(1-score),color,Math.max(.7,W/s.count*.8))
    })
    line(c,0,top+H*.5,w,top+H*.5,'#91a2ab55')
  }
  const pos=x(v.i)
  c.fillStyle='#ffcb8033';c.fillRect(pos-6,top,12,H)
  line(c,pos,top-3,pos,top+H+2,amber,1.5)
  c.beginPath();c.fillStyle=amber;c.moveTo(pos-5,0);c.lineTo(pos+5,0);c.lineTo(pos,7);c.fill()
  const ticks=w>600?7:4
  for(let j=0;j<ticks;j++){
    const idx=Math.round((s.count-1)*j/(ticks-1))
    label(c,'#'+s.data.trials[idx].trial,x(idx),h-9,'#92a4ad',j===0?'left':j===ticks-1?'right':'center')
  }
}
export function plotSignal(canvas,channels,opts={}){
  const a=surface(canvas);if(!a)return
  const {c,w,h}=a
  const left=48,right=w-10,y0=12,y1=h-24
  const signals=channels.flatMap(z=>z.values)
  if(!signals.length)return
  const lo=Math.min(...signals),hi=Math.max(...signals),span=hi-lo||1
  for(let k=0;k<=4;k++){
    const y=y0+(y1-y0)*k/4
    line(c,left,y,right,y,'#26343a')
    label(c,(hi-(hi-lo)*k/4).toFixed(2),left-8,y,grey,'right')
  }
  for(let k=0;k<=4;k++){
    const x=left+(right-left)*k/4
    line(c,x,y0,x,y1,'#26343a')
    label(c,((opts.duration||0)*k/4).toFixed(1)+'s',x,h-8,grey,k===4?'right':k===0?'left':'center')
  }
  for(let {values,color,times} of channels){
    c.strokeStyle=color;c.lineWidth=1.6;c.beginPath()
    values.forEach((z,i)=>{
      const frac=times?(times[i]-times[0])/(times.at(-1)-times[0]||1):i/(values.length-1||1)
      const x=left+(right-left)*frac,y=hi===lo?(y0+y1)/2:y1-(y1-y0)*(z-lo)/span
      i?c.lineTo(x,y):c.moveTo(x,y)
    })
    c.stroke()
  }
}

