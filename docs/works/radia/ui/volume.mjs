// Orthographic ray casting in physical space. The 2D source stays full precision.
// Runtime 3D textures are visualization-only. Numeric probes always read the original volume.
import {clamp,cross,dot} from '../lib/geometry.mjs';

const vs='#version 300 es\n'+
  'void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
const fs=String.raw`#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D tex;
uniform vec3 scaleBox, rightDir, upDir, eye;
uniform vec2 resolution, windowing;
uniform float viewMM, stride, level, frontCut, floorV, density;
uniform bool colored, inverted;
uniform int style;
out vec4 frag;
float sampleAt(vec3 pos) {
  vec3 t=pos/scaleBox+.5;
  if(any(lessThan(t,vec3(0.)))||any(greaterThan(t,vec3(1.))))return floorV;
  return texture(tex,t).r;
}
vec3 normalAt(vec3 p,float h){
  vec3 x=vec3(h,0.,0.), y=x.yxz, z=x.yzx;
  vec3 n=vec3(sampleAt(p-x)-sampleAt(p+x),sampleAt(p-y)-sampleAt(p+y),sampleAt(p-z)-sampleAt(p+z));
  return length(n)>.0001?normalize(n):eye;
}
float shadowAt(vec3 p,vec3 l,float h){
  float v=0.;
  for(int i=1;i<=9;++i){
    float u=float(i);
    v+=step(level,sampleAt(p+l*h*(1.+u*.8+u*u*.18)))*(1.-.065*u);
  }
  return exp(-.32*v);
}
void main(){
  vec2 st=(gl_FragCoord.xy-.5*resolution)/resolution.y;
  vec3 start=(rightDir*st.x+upDir*st.y)*viewMM+eye*length(scaleBox);
  vec3 ray=-eye;
  vec3 safeRay=ray+vec3(lessThan(abs(ray),vec3(.000001)))*.000001;
  vec3 a=(-scaleBox*.5-start)/safeRay,b=(scaleBox*.5-start)/safeRay;
  vec3 near3=min(a,b),far3=max(a,b);
  float t0=max(max(near3.x,near3.y),near3.z);
  float t1=min(min(far3.x,far3.y),far3.z);
  vec3 bg=vec3(.009,.016,.021);
  frag=vec4(bg,1.);
  if(t1<=t0)return;
  float t=mix(t0,t1,frontCut)+.1*stride;
  float peak=floorV;
  vec3 light=normalize(eye*.9-rightDir*.65+upDir*.88);
  vec3 stepV=scaleBox/vec3(textureSize(tex,0));
  float h=min(stepV.x,min(stepV.y,stepV.z));
  float extent=length(scaleBox);
  vec3 accum=vec3(0.);
  float transmit=1.;
  for(int i=0;i<1100;i++){
    if(t>t1)break;
    vec3 p=start+ray*t;
    float value=sampleAt(p);
    if(style==1){peak=max(peak,value);t+=stride;continue;}
    if(style==3){
      // CT transfer function. Beer-Lambert attenuation uses physical step size.
      // Integrated lighting affects the display only, never the source or an ROI.
      float q=value-level;
      if(q > -165.){
        float shell=smoothstep(-165.,-20.,q);
        float hard=smoothstep(-8.,260.,q);
        float extinction=.020*shell+.54*hard;
        float alpha=1.-exp(-density*extinction*stride);
        vec3 n=normalAt(p,h*.95);
        float blade=dot(n,eye);
        if(blade<0.)n=-n;
        float occlusion=.10*step(level,sampleAt(p+light*h*2.))+
                        .22*step(level,sampleAt(p+light*h*4.1))+
                        .17*step(level,sampleAt(p+light*h*8.2));
        float lambert=max(dot(n,light),0.);
        float diffuse=(.62*lambert+.25*abs(blade))*(1.-occlusion);
        float spec=pow(max(0.,dot(n,normalize(eye+light))),20.)*.28*hard;
        float z=clamp(dot(p,eye)/extent+.55,0.,1.);
        vec3 color=mix(vec3(.65,.285,.155),vec3(.99,.87,.705),smoothstep(-68.,160.,q));
        color=mix(color,vec3(.99,.99,.95),smoothstep(180.,450.,q));
        color=color*(.29+diffuse)+vec3(.18,.34,.55)*(.15+.24*max(0.,-dot(n,light)))+spec;
        color=mix(color,vec3(.06,.10,.16),.32*(1.-z))*(.65+.62*z);
        accum+=transmit*alpha*color;
        transmit*=1.-alpha;
        if(transmit<.015)break;
      }
      t+=stride;continue;
    }
    if(value>=level){
      float lo=max(t0,t-stride),hi=t;
      for(int j=0;j<5;j++){
        float tt=(lo+hi)*.5;
        if(sampleAt(start+ray*tt)>=level)hi=tt;
        else lo=tt;
      }
      p=start+ray*hi;
      vec3 n=normalize(normalAt(p,h*.62)+normalAt(p,h*1.22)*.58);
      if(dot(n,eye)<0.)n=-n;
      float visibility=shadowAt(p+n*h*.42,light,h);
      float edge=pow(1.-max(0.,dot(n,eye)),2.);
      float diffuse=pow(max(0.,dot(light,n)),.74);
      float shine=pow(max(0.,dot(n,normalize(light+eye))),23.)*.27;
      float fill=max(0.,dot(n,normalize(eye*.1+rightDir-upDir*.24)));
      float local=shadowAt(p,n,h*.74);
      float z=clamp(dot(p,eye)/extent+.55,0.,1.);
      vec3 albedo=colored?mix(vec3(.74,.46,.28),vec3(.99,.905,.783),
        smoothstep(190.,585.,sampleAt(p+ray*h*1.25))):vec3(.78,.82,.89);
      if(style==2)albedo=vec3(.28,.89,.77);
      vec3 color=albedo*(.16+.14*local+.85*diffuse*visibility)+
        vec3(.31,.46,.59)*fill*.32+vec3(.92,.99,1.)*(shine*visibility+.09*edge);
      color*=.45+.83*z;
      color=mix(color,vec3(.06,.12,.18),.23*pow(1.-z,1.7));
      frag=vec4(pow(max(color,vec3(0)),vec3(.91)),1.);
      return;
    }
    t+=stride;
  }
  if(style==3)frag=vec4(pow(max(accum+bg*transmit,vec3(0)),vec3(.90)),1.);
  if(style==1) {
    float grey=clamp(.5+(peak-windowing.y)/windowing.x,0.,1.);
    frag=vec4(vec3(inverted?1.-grey:grey),1.);
  }
}`;
let gpu=null, last='';
export function dispose(){
  gpu?.filter?.terminate();
  if(gpu?.gl){
    const {gl,program,texture}=gpu;
    gl.deleteTexture(texture);gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  gpu=null;last='';
}
function makeGL(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if(!gl)return null;
  const program=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D,texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
    gl.texParameteri(gl.TEXTURE_3D,wrap,gl.CLAMP_TO_EDGE);
  return {canvas,gl,program,texture};
}
function camera(s,aspect) {
  const {yaw,pitch}=s.camera;
  const eye=[Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)];
  const right=[-Math.cos(yaw),Math.sin(yaw),0],up=cross(eye,right);
  const dims=s.v.d.map((n,k)=>n*s.v.s[k]);
  const span=Math.max(dims[2],Math.max(dims[0],dims[1])/aspect)*1.27/s.zoom[3];
  return {eye,right,up,dims,span};
}
// One separable Gaussian-like pass, only for the surface display. No mask or
// quantitative value is derived from this buffer. Sampling error is visible at thin walls.
export function smooth3(data,d){
  let a=new Float32Array(data),b=new Float32Array(data.length);
  for(const [step,width] of [[1,d[0]],[d[0],d[1]],[d[0]*d[1],d[2]]]) {
    for(let block=0;block<a.length;block+=step*width) {
      for(let j=0;j<width;++j) {
        const base=block+j*step, prev=j===0?0:-step, next=j===width-1?0:step;
        for(let x=base;x<base+step;++x)b[x]=a[x]*.58+(a[x+prev]+a[x+next])*.21;
      }
    }
    [a,b]=[b,a];
  }
  return a;
}
function drawGL(g,s,cam,drag){
  const {gl,program,canvas}=g;
  const v=s.v, style=s.camera.style;
  const mask=style==='mask'&&s.mask;
  const data=mask||v.data;
  let smooth=(style==='surface'||style==='dvr')&&s.camera.smooth!==false&&data.length<=28*1024*1024;
  if(smooth&&!g.filtered&&!g.failed&&!g.filter){
    try{
      const w=g.filter=new Worker(new URL('./smooth-worker.mjs',import.meta.url),{type:'module'});
      w.onmessage=e=>{w.terminate();if(gpu!==g)return;g.filter=null;g.filtered=e.data;last='';render(canvas,s,false)};
      w.onerror=e=>{e.preventDefault();w.terminate();g.failed=true;g.filter=null};
      w.postMessage({arr:data,d:v.d});
    }catch{g.failed=true}
  }
  smooth=!!(smooth&&g.filtered);
  if(g.data!==data||g.smooth!==smooth||(mask&&s.paintCount!==g.rev)){
    gl.bindTexture(gl.TEXTURE_3D,g.texture);
    // Linear filtering of normalized 8-bit masks or half float intensities.
    if(mask){
      const bytes=new Uint8Array(mask.length);
      for(let i=0;i<mask.length;++i)bytes[i]=mask[i]?255:0;
      gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,...v.d,0,gl.RED,gl.UNSIGNED_BYTE,bytes);
    }else{
      const buf=smooth?g.filtered:data instanceof Float32Array?data:new Float32Array(data);
      gl.texImage3D(gl.TEXTURE_3D,0,gl.R16F,...v.d,0,gl.RED,gl.FLOAT,buf);
    }
    if(gl.getError()!==gl.NO_ERROR)throw new Error('3D texture unavailable');
    g.data=data;g.smooth=smooth;g.rev=s.paintCount;
  }
  const loc=k=>gl.getUniformLocation(program,k),f=(k,x)=>gl.uniform1f(loc(k),x);
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.uniform3fv(loc('scaleBox'),cam.dims);gl.uniform3fv(loc('rightDir'),cam.right);
  gl.uniform3fv(loc('upDir'),cam.up);gl.uniform3fv(loc('eye'),cam.eye);
  gl.uniform2f(loc('resolution'),canvas.width,canvas.height);
  gl.uniform2fv(loc('windowing'),s.win);
  gl.uniform1i(loc('style'),style==='mip'?1:mask?2:style==='dvr'?3:0);
  gl.uniform1i(loc('colored'),v.hu?1:0);gl.uniform1i(loc('inverted'),s.invert?1:0);
  f('density',(s.camera.density||100)/100);
  f('viewMM',cam.span);f('frontCut',s.camera.clip*.01);
  f('floorV',mask?0:v.valueRange[0]-1);
  f('stride',Math.max(Math.hypot(...cam.dims)/1050,Math.min(...v.s)*(drag?1.45:.48)));
  f('level',mask?.5:s.camera.threshold);
  gl.drawArrays(gl.TRIANGLES,0,3);
}

// Nearest-sample MIP/first-hit fallback on hosts without WebGL2.
function drawCPU(canvas,s,cam) {
  const ctx=canvas.getContext('2d',{alpha:false}),w=canvas.width,h=canvas.height;
  const frame=ctx.createImageData(w,h),{dims,span,eye,right,up}=cam;
  const [nx,ny,nz]=s.v.d,mask=s.camera.style==='mask'&&s.mask,arr=mask||s.v.data;
  const step=Math.max(Math.min(...s.v.s),Math.hypot(...dims)/480);
  const mip=s.camera.style==='mip',dvr=s.camera.style==='dvr';
  const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
  const offset=s.camera.clip/100;
  for(let j=0;j<h;++j)for(let i=0;i<w;++i){
    const u=(i-w*.5)*span/h,v=(h*.5-j)*span/h;
    let lo=-Infinity,hi=Infinity;
    const p=right.map((d,k)=>d*u+up[k]*v);
    for(let k=0;k<3;k++){
      const a=(p[k]-dims[k]*.5)/(eye[k]||1e-12),b=(p[k]+dims[k]*.5)/(eye[k]||1e-12);
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
    }
    const pixel=4*(j*w+i);frame.data[pixel+3]=255;
    if(lo>hi)continue;
    let peak=-Infinity,lum=0,transmit=1,red=0,green=0,blue=0;
    for(let t=lo+(hi-lo)*offset;t<=hi;t+=step){
      const x=Math.floor((p[0]-eye[0]*t)/s.v.s[0]+nx*.5);
      const y=Math.floor((p[1]-eye[1]*t)/s.v.s[1]+ny*.5);
      const z=Math.floor((p[2]-eye[2]*t)/s.v.s[2]+nz*.5);
      if(x<0||x>=nx||y<0||y>=ny||z<0||z>=nz)continue;
      const val=arr[x+nx*(y+ny*z)];
      if(dvr){
        const q=val-s.camera.threshold;
        if(q<=-165)continue;
        const opacity=1-Math.exp(-step*(s.camera.density||100)/100*(.020*ease(-165,-20,q)+.54*ease(-8,260,q)));
        const intensity=transmit*opacity*clamp(.67-t/Math.max(...dims),.2,1);
        const hard=ease(-68,160,q);red+=intensity*(164+91*hard);green+=intensity*(74+150*hard);blue+=intensity*(44+150*hard);
        transmit*=1-opacity;if(transmit<.015)break;
      }else if(mip)peak=Math.max(peak,val);
      else if(val>=(mask?.5:s.camera.threshold)){lum=clamp(.62-t/Math.max(...dims),.1,1);break}
    }
    if(mip){lum=clamp((peak-s.win[1])/s.win[0]+.5,0,1);if(s.invert)lum=1-lum}
    if(dvr){frame.data[pixel]=red;frame.data[pixel+1]=green;frame.data[pixel+2]=blue;continue}
    const rgb=mip?[255,255,255]:mask?[82,229,202]:[246,210,163];
    for(let k=0;k<3;k++)frame.data[pixel+k]=lum*rgb[k];
  }
  ctx.putImageData(frame,0,0);
}
export function render(canvas,s,drag=false) {
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  let target=canvas;
  if(!gpu||gpu.canvas!==canvas){
    dispose();
    try {gpu=makeGL(canvas)}catch {gpu=null}
    if(!gpu)gpu={canvas,cpu:true};
  }
  const badge=canvas.closest('.port').querySelector('.volume-badge');
  const hash=[w,h,drag,JSON.stringify(s.camera),s.win,s.zoom[3],s.invert,s.paintCount,s.audit.length].join(':');
  if(last===hash&&gpu.data===(s.camera.style==='mask'&&s.mask||s.v.data))return;
  const setSize=cpu=>{
    const ratio=Math.min(devicePixelRatio||1,(cpu?(drag?145:410):(drag?(w<600?360:550):(w<600?830:1550)))/Math.max(w,h));
    const x=Math.max(1,Math.round(w*ratio)),y=Math.max(1,Math.round(h*ratio));
    if(canvas.width!==x||canvas.height!==y){canvas.width=x;canvas.height=y}
  };
  const cam=camera(s,w/h);
  if(!gpu.cpu){
    try{
      if(gpu.gl.isContextLost()||s.v.d.some(n=>n>gpu.gl.getParameter(gpu.gl.MAX_3D_TEXTURE_SIZE))||
         s.v.valueRange.some(n=>Math.abs(n)>65504))throw new Error('Use CPU');
      setSize(false);drawGL(gpu,s,cam,drag);last=hash;badge.textContent=gpu.smooth?'WebGL 2 · σ 0.65 vx':'WebGL 2';return}
    catch{gpu.cpu=true}
  }
  if(!gpu.backup)gpu.backup=document.createElement('canvas');
  setSize(true);
  target=gpu.backup;target.width=canvas.width;target.height=canvas.height;
  drawCPU(target,s,cam);
  // A canvas already bound to WebGL cannot switch to a 2D context. Replace it
  // so the fallback is visible, participates in input events and exports to PNG.
  if(!canvas.getContext('2d')){
    const replacement=canvas.cloneNode(false);
    canvas.replaceWith(replacement);canvas=replacement;
    dispose();gpu={canvas,cpu:true,backup:target};
  }
  canvas.getContext('2d').drawImage(target,0,0);
  gpu.data=s.camera.style==='mask'&&s.mask||s.v.data;last=hash;badge.textContent='CPU';
}
