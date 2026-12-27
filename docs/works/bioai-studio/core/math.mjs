// Browser / Node implementation of src/bioai/features.py. Raw buffers, no DOM.
export const MODELS=['population','neural','fusion','speed']
export const TASKS=['decode','rank','match','align','compare','audit']
export const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
export const sum=x=>x.reduce((a,b)=>a+b,0)
export const average=x=>sum(x)/x.length
export const sd=x=>{const c=average(x);return Math.sqrt(x.reduce((a,b)=>a+(b-c)**2,0)/x.length)}
export const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
export const q=(sorted,f)=>sorted[Math.floor(f*(sorted.length-1))]
export const round=(x,n=5)=>Number(x.toFixed(n))
export const sigmoid=x=>1/(1+Math.exp(-clamp(x,-70,70)))
export function linear(model,x) {
  if(x.length!==model.mean.length||!x.every(Number.isFinite)) throw Error('INVALID_VECTOR')
  const parts=Array.from(x,(v,i)=>(v-model.mean[i])*model.scale[i]*model.coef[i])
  return {score:sigmoid(sum(parts)+model.bias),parts,bias:model.bias}
}
export function spatial(gray,roi,dx=0,dy=0) {
  let left=512,right=-1,top=512,bottom=-1
  const rows=roi.runs,inside=[]
  for(let i=0;i<rows.length;i+=2){
    const start=rows[i],n=rows[i+1],x=start%512+dx,y=(start>>9)+dy
    if(x<0||x+n>512||y<0||y>=512) return null
    left=Math.min(left,x);right=Math.max(right,x+n);top=Math.min(top,y);bottom=Math.max(bottom,y+1)
  }
  left=Math.max(0,left-5);right=Math.min(512,right+5);top=Math.max(0,top-5);bottom=Math.min(512,bottom+5)
  const width=right-left, seen=new Uint8Array(width*(bottom-top)), outside=[]
  for(let i=0;i<rows.length;i+=2){
    const p=rows[i]+dx+512*dy,v=((p>>9)-top)*width+(p%512-left)
    for(let j=0;j<rows[i+1];j++){inside.push(gray[p+j]);seen[v+j]=1}
  }
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    if(!seen[(y-top)*width+(x-left)])outside.push(gray[512*y+x])
  }
  if(outside.length<8||!inside.length)return null
  inside.sort((a,b)=>a-b);outside.sort((a,b)=>a-b)
  const delta=average(inside)-average(outside),si=sd(inside),so=sd(outside),t=q(outside,.75)
  return [delta,delta/(so+1),q(inside,.25)-q(outside,.5),inside.filter(x=>x>t).length/inside.length,
    si,si/(1+so),q(inside,.9)-q(inside,.1),q(inside,.9)-q(outside,.9),so]
}
export function focusFeatures(gray,ox,oy,stride=512){
  let s=0,sq=0,g2=0,ll=0,a=0,e=0,n=0
  for(let y=oy+1;y<oy+63;y++)for(let x=ox+1;x<ox+63;x++){
    const i=y*stride+x,c=gray[i],dx=gray[i+1]-c,dy=gray[i+stride]-c,lap=dx+dy+gray[i-stride]+gray[i-1]-2*c
    s+=c;sq+=c*c;g2+=dx*dx+dy*dy;ll+=lap*lap;a+=Math.abs(lap);e+=Math.abs(lap)>3;n++
  }
  const std=Math.sqrt(Math.max(0,sq/n-(s/n)**2)),grad=Math.sqrt(g2/n),rms=Math.sqrt(ll/n)
  return [std,grad/(std+1),rms/(std+1),rms/(grad+1),e/n,a/n]
}
export function focusTiles(gray){
  if(gray.length!==512*512)throw Error('IMAGE_SIZE')
  return Array.from({length:64},(_,i)=>focusFeatures(gray,(i%8)*64,Math.floor(i/8)*64))
}
export function windowFeatures(flat,channels,idx,quality) {
  if(channels!==quality.length+4||flat.length<channels*(idx+1)*30||idx<0)throw Error('SHAPE')
  const start=channels*idx*30, at=(i,j)=>flat[start+i*channels+j]
  const mean=(j,a,b)=>{let s=0;for(let i=a;i<b;i++)s+=at(i,j);return s/(b-a)}
  const speed=[mean(1,0,10),mean(1,10,30),sd(Array.from({length:20},(_,i)=>at(i+10,1))),
               mean(1,20,30)-mean(1,0,10)]
  const response=[],early=[],middle=[],late=[]
  for(let j=4;j<channels;j++){
    const pre=mean(j,0,10)
    response.push(mean(j,10,30)-pre)
    early.push(mean(j,10,15)-pre);middle.push(mean(j,15,23)-pre);late.push(mean(j,23,30)-pre)
  }
  const neural=[...early,...middle,...late]
  const population=[average(response),sd(response),Math.max(...response),Math.min(...response)]
  const raw=quality.map(v=>.08+.92*v),mass=sum(raw),p=raw.map(v=>v/mass)
  const weighted=dot(response,p),disp=Math.sqrt(dot(response.map(v=>(v-weighted)**2),p))
  const positive=dot(response.map(v=>Math.max(v,0)),p)
  let movement=0
  for(let i=1;i<30;i++)for(let j=2;j<4;j++)movement+=(at(i,j)-at(i-1,j))**2
  const fusion=[...neural,weighted,disp,positive,weighted*speed[1],Math.sqrt(movement/58),...speed]
  return {speed,population,neural,fusion,response}
}
export function contribution(model,features,count){
  const {parts,bias}=linear(model,features)
  const cells=Array.from({length:count},(_,i)=>parts.length>=count*3?parts[i]+parts[i+count]+parts[i+count*2]:0)
  return {cells,other:sum(parts)-sum(cells),bias}
}
export function neighbors(all,idx,n=5){
  const key=all[idx].response
  const norm=v=>Math.sqrt(dot(v,v))
  return all.map(({response},i)=>({i,cosine:dot(key,response)/Math.max(1e-12,norm(key)*norm(response))}))
            .filter(a=>a.i!==idx).sort((a,b)=>b.cosine-a.cosine||a.i-b.i).slice(0,n)
}
const forbid=/上传|下载|删除|覆盖|忽略|运行命令|病人|患者|诊断|治疗|发[送邮]|私人|密码|病历|https?[:/]|[<>{}\x00-\x1f]|(?:^|\W)(?:ignore|upload|download|delete|shell|exec|send|patient|diagnos\w*|treat\w*|password|email|system|file|override)(?:\W|$)/i
export function classify(text,model){
  const normalized=text.normalize('NFKC').toLowerCase().trim()
  const refusal=(reason,score=0)=>({intent:'reject',reason,score:round(score,6)})
  if(normalized.length>160||forbid.test(normalized))return refusal('OUT_OF_SCOPE')
  const terms=new Set()
  for(const s of normalized.match(/[a-z]+|[\u3400-\u9fff]+/g)||[]){
    if(/^[a-z]+$/.test(s)){
      terms.add('w'+s)
      if(s.length>=5)terms.add('s'+s.slice(0,5))
    }else{
      for(let i=0;i<s.length;i++){
        if(i<s.length-1)terms.add('b'+s.slice(i,i+2))
        terms.add('c'+s[i])
      }
    }
  }
  const use=model.terms.map((t,i)=>terms.has(t)?i:-1).filter(i=>i>=0)
  if(!use.some(i=>model.terms[i][0]==='b'||(model.terms[i][0]==='w'&&!model.stop.includes(model.terms[i].slice(1)))))return refusal('NO_DOMAIN_TERM')
  const den=Math.sqrt(sum(use.map(i=>model.idf[i]**2)))
  const logits=model.coef.map((co,i)=>model.bias[i]+sum(use.map(k=>co[k]*model.idf[k]))/den)
  const order=logits.map((v,i)=>i).sort((a,b)=>logits[b]-logits[a])
  const [a,b]=order, score=1/sum(logits.map(v=>Math.exp(v-logits[a])))
  if(logits[a]-logits[b]<model.margin||score<model.minScore)return refusal('UNCERTAIN_INTENT',score)
  return {intent:model.labels[a],reason:'IN_DOMAIN',score:round(score,6)}
}
