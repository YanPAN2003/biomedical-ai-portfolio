import {axes,col,orientation,unit,clamp,strides,apply} from '../lib/geometry.mjs';
import {fmt,t,mm} from './text.mjs';

export const colors=['#f6b882','#88b7ff','#63dfc5','#c8b6f9'];
const ink={mask:[55,228,188],reference:[255,185,86],diff:[255,105,111],band:[240,118,221]};
const scratch=new Map();
export function fit(canvas){
  const ratio=Math.min(devicePixelRatio||1,2);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return null;
  const W=Math.round(w*ratio),H=Math.round(h*ratio);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
  return {w,h,r:ratio};
}
export function geometry(s,k,w,h,thumb=false) {
  const [u,v]=axes[k],vol=s.v;
  const nx=vol.d[u],ny=vol.d[v];
  const small=h<310||w<360;
  const mx=thumb?0:small?13:23, my=thumb?0:small?22:28;
  const scale=Math.min(Math.max(10,w-2*mx)/(nx*vol.s[u]), Math.max(10,h-2*my)/(ny*vol.s[v]))*(thumb?1:s.zoom[k]);
  const dx=vol.s[u]*scale,dy=vol.s[v]*scale,a=nx*dx,b=ny*dy;
  const x=(w-a)/2+(thumb?0:s.pan[k][0]),y=(h-b)/2+(thumb?0:s.pan[k][1]);
  return {u,v,nx,ny,w,h,dx,dy,x,y,a,b,scale,flipped:vol.spatial||vol.form==='sform'||vol.form==='qform'};
}
export function project(g,p) {
  const i=g.flipped?g.nx-1-p[g.u]:p[g.u], j=g.flipped?g.ny-1-p[g.v]:p[g.v];
  return [g.x+(i+.5)*g.dx,g.y+(j+.5)*g.dy];
}
export function unproject(g,s,x,y,round=true,restrict=false) {
  const p=s.cursor.slice();
  const i=(x-g.x)/g.dx-.5,j=(y-g.y)/g.dy-.5;
  if(restrict&&(i<-.5||i>g.nx-.5||j<-.5||j>g.ny-.5))return null;
  p[g.u]=clamp(g.flipped?g.nx-1-i:i,0,g.nx-1);
  p[g.v]=clamp(g.flipped?g.ny-1-j:j,0,g.ny-1);
  return round?p.map(Math.round):p;
}
export function screenPoint(s,canvas,k,e,round=true,restrict=false) {
  const rect=canvas.getBoundingClientRect();
  return unproject(geometry(s,k,rect.width,rect.height),s,e.clientX-rect.left,e.clientY-rect.top,round,restrict);
}
// PS3.3 C.11.2.1.2. LINEAR has half-unit centre and a width-one step.
export function displayRamp(v,win) {
  const linear=v?.voi==='LINEAR', width=linear?Math.max(1,win[0])-1:win[0];
  const center=linear?win[1]-.5:win[1];
  const slope=255/Math.max(1e-12,width);
  return {slope,off:127.5-center*slope,step:width===0?center:null};
}
export function screenBytes(s,k,g,pixels,plain=false) {
  const v=s.v, [nx,ny]=[g.nx,g.ny], [ww,wc]=s.win;
  const {slope,off,step:binary}=displayRamp(v,s.win);
  const step=strides(v.d), du=step[g.u]*(g.flipped?-1:1),dv=step[g.v]*(g.flipped?-1:1);
  const base=s.cursor[k]*step[k]+(g.flipped?((1-nx)*du+(1-ny)*dv):0);
  const show=s.showMask&&!plain&&s.mode!=='reg';
  const layer=s.maskView, ref=s.ref;
  const buffer=layer==='reference'?ref:layer==='original'?s.baseline:layer==='band'?s.band:s.mask;
  const compare=layer==='diff'&&ref&&s.mask;
  const reg=s.mode==='reg'&&!plain?s.reg:null;
  const overlay=reg?.resliced, movingRamp=overlay?displayRamp(reg.moving,reg.window):null;
  const alpha=s.opacity;
  const micro=v.modality==='FL';
  let n=0;
  for(let y=0;y<ny;++y) {
    let i=base+y*dv;
    for(let x=0;x<nx;++x,i+=du){
      let value=binary===null?clamp(v.data[i]*slope+off,0,255):v.data[i]<=binary?0:255;
      if(s.invert)value=255-value;
      let r=micro?value*.67:value,b=micro?Math.min(value*1.36,255):value,g0=micro?value*.88:value;
      if (overlay && Number.isFinite(overlay[i])) {
        let m=movingRamp.step===null?clamp(overlay[i]*movingRamp.slope+movingRamp.off,0,255):overlay[i]<=movingRamp.step?0:255;
        if(reg.moving.invert)m=255-m;
        if(reg.display==='checker'){
          if(((x>>4)+(y>>4))%2)r=g0=b=m;
        } else if(reg.display==='difference'){
          r=g0=b=Math.abs(m-value);
        } else if(reg.display==='moving') r=g0=b=m;
        else if(reg.display==='blend') {
          const a=reg.alpha;
          r=value*(1-a)+m*a;g0=value*(1-a)+m*.48*a;b=value*(1-a)+m*.19*a;
        }
      }
      if(show && buffer && (buffer[i]||(compare&&ref[i]))) {
        const color=compare?(ref[i]?(buffer[i]?ink.mask:ink.reference):ink.diff):ink[layer]||ink.mask;
        const border=x===0||x===nx-1||y===0||y===ny-1||
          buffer[i-du]!==buffer[i]||buffer[i+du]!==buffer[i]||buffer[i-dv]!==buffer[i]||buffer[i+dv]!==buffer[i];
        const a=border?Math.min(1,alpha*1.85):alpha;
        r+=a*(color[0]-r);g0+=a*(color[1]-g0);b+=a*(color[2]-b);
      }
      pixels[n++]=r;pixels[n++]=g0;pixels[n++]=b;pixels[n++]=255;
    }
  }
}
export function planeCanvas(s,k,plain=false) {
  const g=geometry(s,k,180,140,true);
  let item=scratch.get(k);
  if(!item||item.canvas.width!==g.nx||item.canvas.height!==g.ny){
    const canvas=document.createElement('canvas');
    canvas.width=g.nx;canvas.height=g.ny;
    const ctx=canvas.getContext('2d',{alpha:false});
    item={canvas,ctx,frame:ctx.createImageData(g.nx,g.ny)};scratch.set(k,item);
  }
  // Cache the intensity plane only. Crosshairs, measurements and masks remain live.
  const cacheable=!s.mask&&!s.reg&&!s.showBox&&s.maskView!=='reference';
  const key=[s.cursor[k],...s.win,s.invert,plain].join('|');
  if(cacheable&&item.key===key&&item.owner?.deref()===s.v)return item.canvas;
  item.key=cacheable?key:null;
  item.owner=typeof WeakRef==='function'?new WeakRef(s.v):null;
  screenBytes(s,k,g,item.frame.data,plain);
  item.ctx.putImageData(item.frame,0,0);
  return item.canvas;
}
function segment(ctx,x1,y1,x2,y2) {
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
}
function drawText(ctx,x,y,content,align='center',color='#e4edf1') {
  ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';
  ctx.strokeStyle='#030608e8';ctx.lineWidth=3;ctx.lineJoin='round';
  ctx.strokeText(content,x,y);ctx.fillText(content,x,y);
}
function pin(ctx,x,y,color,rad=3.5) {
  ctx.fillStyle=color;ctx.lineWidth=1.6;ctx.strokeStyle='#061014';
  ctx.beginPath();ctx.arc(x,y,rad,0,Math.PI*2);ctx.fill();ctx.stroke();
}
export function paintSlice(canvas,s,k,preview=null) {
  const size=fit(canvas);
  if(!size)return;
  const {w,h,r}=size,ctx=canvas.getContext('2d',{alpha:false});
  const g=geometry(s,k,w,h),vol=s.v;
  ctx.setTransform(r,0,0,r,0,0);
  ctx.fillStyle='#020405';ctx.fillRect(0,0,w,h);
  const src=planeCanvas(s,k);
  ctx.imageSmoothingEnabled=s.zoom[k]<3.5;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(src,g.x,g.y,g.a,g.b);
  const [px,py]=project(g,s.cursor);
  if(s.cross&&!vol.single){
    ctx.save();
    ctx.globalAlpha=.68;ctx.lineWidth=1;
    const gap=Math.min(13,.027*w);
    const X=Math.round(px)+.5,Y=Math.round(py)+.5;
    ctx.strokeStyle=colors[g.u];segment(ctx,X,0,X,Y-gap);segment(ctx,X,Y+gap,X,h);
    ctx.strokeStyle=colors[g.v];segment(ctx,0,Y,X-gap,Y);segment(ctx,X+gap,Y,w,Y);
    ctx.restore();
  }
  if(s.mode==='seg'&&s.showBox&&s.roi){
    const {origin,step=[1,1,1]}=s.roi;
    const inside=s.cursor[k]>=origin[k]-.5*step[k]&&s.cursor[k]<origin[k]+127.5*step[k];
    const a=project(g,origin.map((x,i)=>x-.5*step[i])),b=project(g,origin.map((x,i)=>x+127.5*step[i]));
    ctx.save();ctx.setLineDash([5,4]);ctx.strokeStyle=inside?'#82d9d3':'#f2a563';ctx.lineWidth=1;
    ctx.strokeRect(a[0],a[1],b[0]-a[0],b[1]-a[1]);ctx.restore();
  }
  if(s.mode==='seg'&&s.showMask&&s.opacity>0){
    for(const hint of s.points){
      if(hint.p[k]!==s.cursor[k])continue;
      const [x,y]=project(g,hint.p);
      pin(ctx,x,y,hint.positive?'#41eabe':'#ff776d',6);
      ctx.strokeStyle='#112322';ctx.lineWidth=1.7;segment(ctx,x-3,y,x+3,y);
      if(hint.positive)segment(ctx,x,y-3,x,y+3);
    }
  }
  ctx.font='600 12px "Segoe UI",sans-serif';
  for(const m of preview?[...s.measurements,preview]:s.measurements){
    if(m.plane!==k||m.slice!==s.cursor[k])continue;
    const [a,b]=project(g,m.p),[c,d]=project(g,m.q);
    ctx.save();ctx.strokeStyle='#facc77';ctx.lineWidth=1.55;
    const ruler=m.tool==='ruler';
    if(ruler)segment(ctx,a,b,c,d);
    else {
      ctx.beginPath();ctx.ellipse((a+c)/2,(b+d)/2,Math.abs(c-a)/2,Math.abs(d-b)/2,0,0,Math.PI*2);ctx.stroke();
    }
    pin(ctx,a,b,'#ffcb66');pin(ctx,c,d,'#ffcb66');
    const line=ruler?fmt(m.length,2)+' '+m.unit:fmt(m.area,1)+' '+m.unit+'²   μ '+fmt(m.mean,1);
    const tw=ctx.measureText(line).width;
    drawText(ctx,clamp(ruler?(a+c)/2:Math.max(a,c),tw/2+5,w-tw/2-5),
      clamp(ruler?(b+d)/2-15:Math.min(b,d)-13,45,h-34),line,'center','#ffda95');
    ctx.restore();
  }
  if(s.annotations) {
    ctx.font='500 12px "Segoe UI", sans-serif';
    if(vol.spatial||vol.form==='sform'||vol.form==='qform'){
      const L=unit(col(vol.a,g.u)),U=unit(col(vol.a,g.v));
      const opp=u=>orientation(u.map(x=>-x));
      drawText(ctx,14,h/2,orientation(L));drawText(ctx,w-16,h/2,opp(L));
      drawText(ctx,w/2,18,orientation(U));drawText(ctx,w/2,h-17,opp(U));
    }
    const length=[.01,.05,.1,.2,.5,1,2,5,10,20,25,50,100,200,500,1000].filter(n=>n*g.scale<w*.195).pop();
    if(length&&w>235&&h>180){
      const x=w-22,y=h-14,len=length*g.scale;
      ctx.strokeStyle='#d4dbe0';ctx.lineWidth=1;
      segment(ctx,x-len,y,x,y);segment(ctx,x-len,y-5,x-len,y+1);segment(ctx,x,y-5,x,y+1);
      for(let i=1;i<5;++i)segment(ctx,x-i*len/5,y-2,x-i*len/5,y);
      drawText(ctx,x-len/2,y-15,length+' '+mm(vol),'center','#c7d2db');
    }
  }
}
export function drawThumb(canvas,s) {
  const ctx=canvas.getContext('2d',{alpha:false}), src=planeCanvas(s,2,true);
  const a=src.width*s.v.s[0]/(src.height*s.v.s[1]);
  const h=Math.min(canvas.height,canvas.width/a),w=h*a;
  ctx.fillStyle='#020405';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingQuality='high';ctx.drawImage(src,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
}
