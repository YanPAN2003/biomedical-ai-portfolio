// DICOM PS3.3 C.7.6.2. Only a classic, geometrically uniform monochrome series.
// Identifiers remain ephemeral and are never returned to the workspace or exporters.
import {volume,validateDims,requireThat,MAX_BYTES,close,cross,dot,norm,sub,unit} from './geometry.mjs';

import {fragment,decodeRle} from './rle.mjs';
const RLE='1.2.840.10008.1.2.5';
const LEE='1.2.840.10008.1.2.1', LEI='1.2.840.10008.1.2';
const asList = s => s?.split('\\').map(x => x.trim()?Number(x):NaN) || [];
function numeric(s, expected) {
  const a=asList(s);
  requireThat(a.length===expected && a.every(Number.isFinite),'dicomGeometry');
  return a;
}
function getPixelPlane(buf,parser) {
  const bytes=new Uint8Array(buf);
  requireThat(bytes.length>=140&&String.fromCharCode(...bytes.slice(128,132))==='DICM','dicom');
  let ds,ts;
  try {
    const header=parser.readPart10Header(bytes);
    ts=header.string('x00020010');
    requireThat(ts===LEE||ts===LEI||ts===RLE,'transfer');
    ds=parser.parseDicom(bytes,{untilTag:'x7fe00010'});
  } catch(e) {
    if(e?.code==='transfer') throw e;
    requireThat(false,'dicom');
  }
  const str=tag=>ds.string('x'+tag)?.trim()||'';
  const us=tag=>ds.uint16('x'+tag);
  requireThat(!str('00102210')||str('00102210')==='BIPED','dicomGeometry');
  const uid=str('0020000e'), frame=str('00200052');
  const w=us('00280011'),h=us('00280010');
  const photo=str('00280004'), mod=str('00080060');
  const modality=['CT','MR','PT','CR','DX','OT','MG','NM'].includes(mod)?mod:'DCM';
  const bits=us('00280100'), stored=us('00280101'), high=us('00280102'), sign=us('00280103');
  validateDims([w,h,1]);
  requireThat(uid&&uid.length<=64,'uid');
  requireThat((!str('00280008')||Number(str('00280008'))===1)&&!ds.elements.x52009230,'multiframe');
  requireThat((photo==='MONOCHROME2'||photo==='MONOCHROME1')&&us('00280002')===1,'color');
  requireThat([8,16].includes(bits)&&stored>0&&stored<=bits&&high===stored-1&&[0,1].includes(sign),'stored');
  requireThat(!ds.elements.x00283000&&!ds.elements.x00283010,'lut');
  const plane=ds.elements.x7fe00010;
  const n=w*h, size=n*bits/8;
  requireThat(plane,'truncated');
  let compressed=null;
  if(ts===RLE) {
    requireThat(plane.hadUndefinedLength,'rle');
    compressed=fragment(buf,plane.dataOffset);
  }else requireThat(!plane.encapsulatedPixelData&&plane.length===size+(size%2)&&
    plane.dataOffset+plane.length<=bytes.length,'truncated');
  const pix=numeric(str('00280030'),2);
  requireThat(pix.every(x=>x>0),'dicomGeometry');
  const v=numeric(str('00200037'),6),pos=numeric(str('00200032'),3);
  const r=v.slice(0,3), c=v.slice(3,6);
  requireThat(Math.abs(norm(r)-1)<1e-4&&Math.abs(norm(c)-1)<1e-4&&Math.abs(dot(r,c))<1e-4,'dicomGeometry');
  const slope=Number(str('00281053')||1),inter=Number(str('00281052')||0);
  requireThat(Number.isFinite(slope)&&slope!==0&&Number.isFinite(inter),'scaling');
  const wc=asList(str('00281050'))[0], ww=asList(str('00281051'))[0];
  const voi=str('00281056')||'LINEAR';
  requireThat(voi==='LINEAR'||voi==='LINEAR_EXACT','lut');
  const thick=Number(str('00180050'));
  return {uid,frame, sop:str('00080018'),pos, row:unit(r),column:unit(c),pix,w,h,modality,photo,
    bits,stored,sign,slope,inter,compressed, offset:plane.dataOffset,buf,thick,
    voi,win:Number.isFinite(wc)&&Number.isFinite(ww)&&(voi==='LINEAR'?ww>=1:ww>0)?[ww,wc]:null,
    hu:modality==='CT'&&['','HU'].includes(str('00281054'))&&str('00080008').split('\\')[2]!=='LOCALIZER',
    burned:str('00280301')==='YES'};
}

export function decodeSeries(inputs, parser=globalThis.dicomParser) {
  requireThat(parser && inputs.length>0,'dicom');
  requireThat(inputs.length<=4096&&inputs.reduce((a,b)=>a+b.byteLength,0)<=MAX_BYTES,'budget');
  const frames=inputs.map(b=>getPixelPlane(b,parser)), f=frames[0];
  const seen=new Set(), [nx,ny,nz]=[f.w,f.h,frames.length], d=[nx,ny,nz];
  validateDims(d);
  const normal=unit(cross(f.row,f.column));
  for(const p of frames){
    requireThat(p.uid===f.uid&&p.frame===f.frame&&p.modality===f.modality,'mixedSeries');
    requireThat(p.w===nx&&p.h===ny&&p.photo===f.photo&&p.voi===f.voi&&p.bits===f.bits&&p.sign===f.sign&&p.stored===f.stored&&
      close(p.row,f.row,1e-5)&&close(p.column,f.column,1e-5)&&close(p.pix,f.pix,1e-5),'inconsistent');
    if(p.sop) {
      requireThat(!seen.has(p.sop),'duplicate'); seen.add(p.sop);
    }
    p.location=dot(normal,p.pos);
  }
  frames.sort((p,q)=>p.location-q.location);
  const first=frames[0], last=frames[nz-1];
  const step=nz>1?(last.location-first.location)/(nz-1):(f.thick>0&&Number.isFinite(f.thick)?f.thick:1);
  requireThat(step>1e-5,'duplicate');
  for(let k=1;k<nz;++k) {
    const p=frames[k], q=frames[k-1];
    const delta=p.location-q.location;
    requireThat(delta>1e-5,'duplicate');
    requireThat(Math.abs(delta-step)<=Math.max(.01,step*.005) &&
      Math.abs(p.location-first.location-k*step)<=Math.max(.03,step*.01),'gaps');
    const offset=sub(p.pos,first.pos);
    requireThat(norm(sub(offset,normal.map(v=>v*(p.location-first.location))))<.05,'tilt');
  }
  const a=[];
  for(let k=0;k<3;++k){
    const s=k===2?1:-1; // LPS to RAS
    a.push(s*f.row[k]*f.pix[1],s*f.column[k]*f.pix[0],s*normal[k]*step,s*first.pos[k]);
  }
  a.push(0,0,0,1);
  const out=new Float32Array(nx*ny*nz);
  let index=0;
  for(const p of frames) {
    const view=p.compressed?decodeRle(p.compressed,nx,ny,p.bits):new DataView(p.buf,p.offset), mask=2**p.stored-1, midpoint=2**(p.stored-1);
    for(let j=0;j<nx*ny;++j) {
      let raw=(p.bits===8?view.getUint8(j):view.getUint16(2*j,true))&mask;
      if(p.sign&&raw>=midpoint) raw-=mask+1;
      out[index++]=raw*p.slope+p.inter;
    }
  }
  return volume({d,a,data:out,form:'IPP / IOP',format:'DICOM',spatial:true,unit:'mm',
    compression:frames.some(p=>p.compressed)?'RLE Lossless':'none',modality:f.modality,hu:frames.every(p=>p.hu),win:first.win,voi:first.voi,invert:f.photo==='MONOCHROME1',
    warnings:[...(!f.frame?['noFrame']:[]),...(nz===1?['singleSlice']:[]),
      ...(frames.some(p=>p.burned)?['burned']:[])]});
}
export async function readSeries(files,progress,parser) {
  requireThat(files.length&&files.length<=4096&&files.reduce((sum,f)=>sum+f.size,0)<=MAX_BYTES,'budget');
  const buffers=[];
  for (let i=0;i<files.length;i+=12) {
    buffers.push(...await Promise.all(files.slice(i,i+12).map(f=>f.arrayBuffer())));
    progress?.(buffers.length/files.length);
  }
  return decodeSeries(buffers,parser);
}
