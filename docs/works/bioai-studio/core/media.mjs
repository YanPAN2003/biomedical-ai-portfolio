// Numeric-only CSV, bounded media headers, no formulas, links, metadata export or file names.
import {average,sd,clamp,q} from './math.mjs'
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d{1,3})?$/
export function csv(text){
  if(text.length>1024*1024)throw Error('BODY_LIMIT')
  const rows=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/)
  if(rows.length<9||rows.length>20001||rows.shift().trim()!=='time_s,signal')throw Error('INVALID_CSV')
  const times=[],values=[]
  for(const line of rows){
    const parts=line.split(',').map(x=>x.trim())
    if(parts.length!==2||!parts.every(v=>v.length<=36&&decimal.test(v)&&Number.isFinite(Number(v))))throw Error('INVALID_CSV')
    const [x,y]=parts.map(Number)
    if(Math.abs(x)>1e7||Math.abs(y)>1e6)throw Error('INVALID_CSV')
    if(times.length&&x<=times.at(-1))throw Error('INVALID_CLOCK')
    times.push(x);values.push(y)
  }
  if(times.at(-1)-times[0]>86400)throw Error('INVALID_CLOCK')
  return {times,values}
}
export function imageHeader(bytes){
  if(bytes.length>8*1024*1024)throw Error('BODY_LIMIT')
  if(bytes.length<32)throw Error('INVALID_IMAGE')
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let width=0,height=0,type
  if(v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&v.getUint32(12)===0x49484452){
    width=v.getUint32(16);height=v.getUint32(20);type='image/png'
  }else if(v.getUint16(0)===0xffd8){
    type='image/jpeg'
    for(let i=2;i+10<bytes.length;){
      if(bytes[i++]!==255)break
      while(bytes[i]===255)i++
      const marker=bytes[i++]
      if(marker===217||marker===218||i+7>=bytes.length)break
      const length=v.getUint16(i)
      if(length<2||i+length>bytes.length)break
      if([192,193,194].includes(marker)){width=v.getUint16(i+5);height=v.getUint16(i+3);break}
      i+=length
    }
  }
  if(!width||!height||width>8192||height>8192||width*height>16000000)throw Error('INVALID_IMAGE')
  return {width,height,type}
}
export function mediaKind(a){
  const v=new DataView(a.buffer,a.byteOffset,a.byteLength)
  if(a.length>12&&v.getUint32(4)===0x66747970)return 'video/mp4'
  if(a.length>12&&v.getUint32(0)===0x1a45dfa3)return 'video/webm'
  throw Error('INVALID_FILE')
}
export function summarize(trace){
  const {times,values}=trace
  if(values.length<2)return null
  const gaps=times.slice(1).map((x,i)=>x-times[i]).sort((a,b)=>a-b)
  const dt=q(gaps,.5)
  return {n:values.length,duration:times.at(-1)-times[0],rate:1/dt,mean:average(values),std:sd(values),
          gaps:gaps.filter(x=>x>1.8*dt).length,min:Math.min(...values),max:Math.max(...values)}
}
export function correlate(a,b){
  // Time origin must have been aligned explicitly. Never extrapolate past either series.
  const x=[],y=[]
  let j=0
  const stats=summarize(b)
  if(!stats)return null
  for(let i=0;i<a.times.length;i++){
    const t=a.times[i]
    if(t<b.times[0]||t>b.times.at(-1))continue
    while(j+2<b.times.length&&b.times[j+1]<t)j++
    const h=b.times[j+1]-b.times[j]
    if(h<=0||h>1.8/stats.rate)continue
    const u=(t-b.times[j])/h
    x.push(a.values[i]);y.push(b.values[j]*(1-u)+b.values[j+1]*u)
  }
  if(x.length<8||sd(x)<1e-10||sd(y)<1e-10)return null
  const pearson=(a,b)=>{
    const ma=average(a),mb=average(b)
    return clamp(a.reduce((v,p,i)=>v+(p-ma)*(b[i]-mb),0)/a.length/sd(a)/sd(b),-1,1)
  }
  return {n:x.length,r:pearson(x,y),rho:pearson(ranks(x),ranks(y))}
}
export function frameGray(rgba){
  const gray=new Uint8Array(rgba.length/4)
  for(let k=0;k<gray.length;k++)gray[k]=Math.round(rgba[k*4]*.2126+rgba[k*4+1]*.7152+rgba[k*4+2]*.0722)
  return gray
}

function ranks(a){
 const order=a.map((v,i)=>i).sort((i,j)=>a[i]-a[j]),r=[]
 for(let i=0,j;i<a.length;i=j){
   j=i+1
   while(j<a.length&&a[order[j]]===a[order[i]])j++
   for(let k=i;k<j;k++)r[order[k]]=(i+j+1)/2
 }
 return r
}
// RFC 8428 bounded profile: one numeric stream, one optional base on row 0.
export function sensor(text){
 if(text.length>1048576)throw Error('BODY_LIMIT')
 if(!text.trimStart().startsWith('['))return {...csv(text),format:'CSV'}
 const bad=()=>{throw Error('INVALID_SENML')}
 let rows
 try{rows=JSON.parse(text)}catch{bad()}
 if(!Array.isArray(rows)||rows.length<8||rows.length>20000)bad()
 let bn='',bt=0,bu='',unit,name
 const times=[],values=[]
 for(const [i,p] of rows.entries()){
   if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!(i?['n','u','t','v']:['bn','bt','bu','n','u','t','v']).includes(k)))bad()
   if(!i){
    bn=p.bn===undefined?'':p.bn;bt=p.bt===undefined?0:p.bt;bu=p.bu===undefined?'':p.bu
    if(typeof bn!=='string'||typeof bu!=='string'||!Number.isFinite(bt)||Math.abs(bt)>1e11)bad()
   }
   if(('n' in p&&typeof p.n!=='string')||('u' in p&&typeof p.u!=='string'))bad()
   const id=bn+(p.n??''),u=p.u??bu
   if(!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,126}$/.test(id)||!['','m/s','V','Hz','K','%','1','Cel','lx','Pa','s'].includes(u))bad()
   if(i&&(id!==name||unit!==u))bad()
   unit=u;name=id
   if(!Number.isFinite(p.v)||Math.abs(p.v)>1e6||!Number.isFinite(p.t)||Math.abs(p.t)>1e11)bad()
   const t=bt+p.t
   if(i&&(t<=times.at(-1)||t-times[0]>86400))throw Error('INVALID_CLOCK')
   times.push(t);values.push(p.v)
 }
 return {times,values,format:'SenML',unit}
}
