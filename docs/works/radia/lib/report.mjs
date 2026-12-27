import {apply,at,det,nativeBuffer} from './geometry.mjs';

export const BUILD='1.0.0-rc.3';
export function buildReport(s,issues=[]) {
  const v=s.v, r=s.reg;
  const copy=r?{
    movingSource:r.source,movingShape:r.moving.d,movingVoxelToRAS:r.moving.a,
    injectedTranslationMm:r.inject?.slice(0,3)||null,estimated:r.result,
    residualMm:r.residual,elapsedMs:r.elapsed,
    interpolation:'trilinear',outOfField:r.moving.valueRange[0],
    transformConvention:'Moving RAS mm to fixed RAS mm. Parameters in mm, XYZ angles in degrees, rotation applied as Rz Ry Rx about moving centre.'
  }:null;
  return {application:'RADIA',schema:'imaging-studio.session/1',version:BUILD,createdUTC:new Date().toISOString(),
    purpose:'Engineering, research and education only. Not for diagnosis or patient care.',
    input:{origin:s.c.kind,publicSample:s.c.custom?null:s.c.series,
      contrast:s.c.id==='mri'?s.contrast:null,format:v.format,compression:v.compression,modality:v.modality,
      sourceShape:v.native.d,workingShape:v.d,voxelUnits:v.spatial?'mm':'index',
      matrixConvention:'row-major, zero-based voxel centres',
      sourceVoxelToRAS:v.spatial?v.native.a:null,displayVoxelToRAS:v.spatial?v.a:null,
      displayToSourceIndex:v.native.map,spacing:v.spatial?v.s:null,affineSource:v.form,
      intensityUnits:v.hu?'HU':'source intensity',valueRange:v.valueRange,
      voxelVolumeMm3:v.spatial&&!v.single?Math.abs(det(v.a)):null,
      loadMs:s.opened,flags:v.warnings},
    viewport:{activePlane:['sagittal','coronal','axial','3D'][s.active],
      layout:s.layout,sliceIndexBasis:0,displayIJK:s.cursor,sourceIJK:apply(v.native.map,s.cursor),
      rasMm:v.spatial?apply(v.a,s.cursor):null,value:v.data[at(v.d,s.cursor)],
      widthLevel:s.win,voi:v.voi||'LINEAR_EXACT',invert:s.invert,zoom:s.zoom,pan:s.pan,overlay:s.mode==='reg'&&r?r.display:s.active===3?s.camera.style:s.showMask&&(s.mask||s.maskView==='reference')?s.maskView:'source',
      overlayOpacity:s.mode==='reg'&&r?r.alpha:s.opacity,
      camera:s.camera},
    segmentation:s.mask?{generation:s.record,current:s.summary,
      reference:s.ref?(s.localRef?'local binary':{sample:s.c.id,label:s.refId}):null,
      support:'Counts on the entire displayed volume including out-of-crop background.',
      alternatives:s.sensitivity||[],uncertaintyNote:s.band?'Threshold sensitivity of the initial prediction only. Not calibrated risk.':null}:null,
    measurements:s.measurements,registration:copy,
    quality:{sampleCount:s.stats.n,bins:128,p005:s.stats.lo,p995:s.stats.hi,
      entropyBits:s.stats.entropy,issues},
    humanReview:s.review,events:s.audit};
}
export function measurementCsv(s) {
  const cols=['row','kind','normal_axis','slice_0_based','length','area','unit','pixels','mean','population_sd','min','max',
    'i1','j1','k1','i2','j2','k2','R1_mm','A1_mm','S1_mm','R2_mm','A2_mm','S2_mm'];
  const rows=s.measurements.map((m,j)=>[j+1,m.tool,['i','j','k'][m.plane],m.slice,m.length,m.area,
    m.tool==='ruler'?m.unit:m.unit+'^2',m.n,m.mean,m.sd,m.min,m.max,...m.p,...m.q,...(m.ras?.flat()||Array(6).fill(null))]);
  return [cols,...rows].map(item=>item.join(',')).join('\r\n')+'\r\n';
}

// A portable store-only ZIP. PNG and NIfTI.gz members are already compressed.
const table=new Uint32Array(256);
for(let i=0;i<256;i++){
  let n=i;
  for(let j=0;j<8;++j)n=n&1?(n>>>1)^0xedb88320:n>>>1;
  table[i]=n>>>0;
}
export function crc32(data){
  let c=0xffffffff;
  for(let i=0;i<data.length;++i)c=table[(c^data[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
export async function zip(entries){
  const encoder=new TextEncoder(),blocks=[],directory=[];
  let offset=0, dirSize=0;
  for(const [name,blob] of entries){
    if(!/^[a-zA-Z0-9._-]+$/.test(name)||name.includes('..'))throw new Error('unsafe name');
    const bytes=new Uint8Array(await blob.arrayBuffer()), title=encoder.encode(name), crc=crc32(bytes);
    const local=new Uint8Array(30+title.length), remote=new Uint8Array(46+title.length);
    const a=new DataView(local.buffer),b=new DataView(remote.buffer);
    a.setUint32(0,0x04034b50,true);b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);
    for(const [v,k] of [[a,4],[b,6]]){
      v.setUint16(k,20,true);v.setUint16(k+2,0x800,true);
      v.setUint16(k+8,33,true);
      v.setUint32(k+10,crc,true);v.setUint32(k+14,bytes.length,true);v.setUint32(k+18,bytes.length,true);
      v.setUint16(k+22,title.length,true);
    }
    local.set(title,30);remote.set(title,46);
    b.setUint32(42,offset,true);
    blocks.push(local,blob);directory.push(remote);
    offset+=local.length+blob.size;dirSize+=remote.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);
  v.setUint32(12,dirSize,true);v.setUint32(16,offset,true);
  return new Blob([...blocks,...directory,end],{type:'application/zip'});
}
