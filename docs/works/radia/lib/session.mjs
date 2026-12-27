import {requireThat,sameGrid,center} from './geometry.mjs';
import {autoWindow,distribution,phantom,referenceMask} from './analysis.mjs';
import {readNifti,readStream} from './nifti.mjs';
import {readSeries} from './dicom.mjs';

export const CASES=[
 {id:'mri',modality:'MR',kind:'atlas',series:'ICBM 152',dims:[193,229,193],preset:'t1',
  center:[96,114,89],refIds:[1],algorithm:'grow',threshold:[125,255]},
 {id:'nuclei',modality:'FL',kind:'cultured',series:'BBBC039',dims:[696,520,1],preset:'auto',
  center:[348,260,0],refIds:[1],algorithm:'threshold',threshold:[370,4095]},
 {id:'phantom',modality:'SIM',kind:'synthetic',series:'R20',dims:[160,146,96],preset:'wide',
  center:[60,65,48],refIds:[1],algorithm:'grow',threshold:[280,320]}
];
export const presets={lung:[1500,-350],soft:[390,55],bone:[1750,400],brain:[80,40],t1:[245,126],t2:[214,100]};
export const windowFor=(s,key)=>{
  if (presets[key])return [...presets[key]];
  const [a,b]=s.v.valueRange;
  if(key==='wide')return [Math.max(1,b-a),(a+b)/2];
  if(key==='dicom'&&s.v.win)return s.v.win.slice();
  if(s.c.id==='nuclei')return [s.stats.p998-s.stats.p01,(s.stats.p998+s.stats.p01)/2];
  return autoWindow(s.stats,[a,b]);
};
export const windowsFor=s=>[...(s.v.win?['dicom']:[]),'auto','wide',...(s.v.hu?['lung','soft','bone','brain']:[]),...(s.c.id==='mri'?['t1','t2']:[])];

export async function getAsset(rel,signal,progress) {
  const r=await fetch(new URL('../'+rel,import.meta.url),{signal,credentials:'same-origin',cache:rel.startsWith('data/')?'force-cache':'default'});
  requireThat(r.ok,'network');
  const total=Number(r.headers.get('Content-Length'))||0;
  if(!r.body) return r.arrayBuffer();
  return readStream(r.body,undefined,n=>progress?.(total?Math.min(1,n/total):null,n));
}
export async function sampleData(c,signal,progress,contrast='t1',initial=null) {
  if(c.id==='phantom')return phantom();
  if(c.custom)return {vol:c.vol,labels:c.labels||null};
  const name=c.id==='mri'?contrast:c.id, ref=c.id==='mri'?'brain':c.id;
  const config={modality:c.modality,hu:c.modality==='CT',pixelGrid:c.modality==='FL'};
  const [vol,labels]=await Promise.all([
    (initial?Promise.resolve(initial):getAsset('data/'+name+'.nii.gz',signal,progress)).then(b=>readNifti(b,config)),
    getAsset('data/'+ref+'-ref.nii.gz',signal).then(b=>readNifti(b,{pixelGrid:config.pixelGrid}))
  ]);
  requireThat(sameGrid(vol,labels)&&vol.d.every((v,i)=>v===c.dims[i]),'grid');
  return {vol,labels:labels.data};
}
export async function fromFiles(files,progress) {
  requireThat(files.length>0,'badFormat');
  const isNifti=f=>/\.nii(\.gz)?$/i.test(f.name);
  if(files.some(isNifti)) {
    requireThat(files.length===1,'badFormat');
    requireThat(files[0].size<=300*1024*1024,'budget');
    return readNifti(await files[0].arrayBuffer());
  }
  return readSeries(files,progress);
}
export function localCase(vol,number) {
  const id='local';
  return {custom:true,id,number,vol,modality:vol.modality,kind:'local',series:'LOCAL '+number,
    dims:vol.d,preset:vol.win?'dicom':vol.hu?'soft':'auto',refIds:[],targets:[],
    algorithm:'threshold'};
}
export function session(c,v,labels,contrast='t1',prepared=null) {
  const stats=prepared?.stats??distribution(v.data,v.single?2e6:300000);
  const cursor=c.center?.slice()||center(v.d);
  const refId=c.refIds?.[0]||1;
  const s={c,v,labels,contrast,cursor,stats,refId,ref:prepared?.ref??referenceMask(labels,refId),preset:c.id==='mri'?contrast:c.preset,
    zoom:[1,1,1,1],pan:[[0,0],[0,0],[0,0]],invert:!!v.invert,cross:!v.single,annotations:true,
    mode:'read',layout:v.single?'one':'mpr',tool:'cursor',primary:2,active:2,lastLayout:'mpr',
    camera:{yaw:.32,pitch:.08,style:v.hu?'dvr':'mip',density:100,threshold:v.hu?225:stats.lo+(stats.hi-stats.lo)*.48,clip:0},
    measurements:[],mask:null,baseline:null,summary:null,method:c.algorithm,record:null,
    maskView:'mask',showMask:true,opacity:.48,brushSize:v.spatial?3.5:8,
    range:c.threshold?.slice()||[stats.lo+(stats.hi-stats.lo)*.55,v.valueRange[1]],
    band:null,score:null,points:[],roi:null,tile:192,cut:.65,
    history:[],reg:null,review:'pending',audit:[],dirty:false,paintCount:0,showBox:false,
    cineFPS:8,opened:0};
  s.win=windowFor(s,s.preset);
  return s;
}
export function audit(s,action,detail={},edit=false) {
  if(edit) {s.review='pending';s.dirty=true}
  s.audit.push({step:s.audit.length+1,action,...detail});
}
export function setWindow(s,key) {
  s.preset=key;s.win=windowFor(s,key);s.invert=!!s.v.invert;
}
export function restoreView(s) {
  s.cursor=s.c.center?.slice()||center(s.v.d);
  s.zoom=[1,1,1,1];s.pan=[[0,0],[0,0],[0,0]];
  s.camera.yaw=.32;s.camera.pitch=.08;s.camera.clip=0;
  s.cross=!s.v.single;
  setWindow(s,s.c.id==='mri'?s.contrast:s.c.preset);
}
