import {btn,$,item,modal,row,pill} from './widgets.mjs';
import {label,t,esc,fmt,titleOf,planeName,volText} from './text.mjs';
import {icon} from './icons.mjs';
import {issues} from './research.mjs';
import {BUILD,buildReport,measurementCsv,zip} from '../lib/report.mjs';
import {compressed,encodeNifti} from '../lib/nifti.mjs';
import {requireThat} from '../lib/geometry.mjs';

function showImport(){
  modal(t('导入影像','Import images'),'<button data-do="pick" class="drop">'+icon('folder',34)+
    '<b>'+t('选择文件或拖到工作站','Choose files or drop onto the studio')+'</b>'+
    '<span>DICOM · NIfTI-1 (.nii, .nii.gz)</span></button>'+
    '<p>'+t('一次选择一个 DICOM 序列的全部切片，或一份 NIfTI 文件。可在分割面板单独载入掩膜。','Choose all slices from one DICOM series, or a single NIfTI file. Load masks from the Segment panel.')+'</p>'+
    '<div class="notice">'+icon('lock',19)+'<span>'+t('文件只在当前浏览器中处理。请仅选用获准且已去标识的影像。像素中可能仍含烧录标注。','Files are processed in this browser. Only use authorized, de-identified images. Check pixels for burned-in annotations.')+'</span></div>'+
    '<details class="fold"><summary>'+t('支持范围与容量','Supported formats and limits')+'</summary>'+
    '<p>'+t('DICOM Part 10、单帧灰度、未压缩小端或 RLE 无损、8 / 16 位。需包含序列标识、像素间距、切片位置和方向。','DICOM Part 10, single-frame grayscale, uncompressed little endian or RLE Lossless, 8 / 16 bit. Requires series ID, pixel spacing, position and orientation.')+'</p>'+
    '<p>'+t('二维或三维 NIfTI-1 标量图像。优先采用 sform，其次 qform。每卷最多 64 Mi 个体素、300 MiB，移动设备建议使用更小体积。','2D or 3D scalar NIfTI-1. Prefer sform, then qform. Maximum 64 Mi voxels and 300 MiB per volume. Use smaller volumes on mobile.')+'</p></details>'+
    '<div class="buttons">'+btn('closeDialog',null,{txt:label('cancel'),tip:label('cancel')})+
    btn('pick','folder',{txt:t('选择文件','Choose files'),cls:'primary'})+'</div>');
}
function exportOption(k,ic,name,format,disabled=false) {
  return '<button data-do="save" data-val="'+k+'" class="export-option"'+(disabled?' disabled':'')+'>'+
    icon(ic,19)+'<span>'+name+'</span>'+pill(format)+'</button>';
}
function showExport(s) {
  const src=titleOf(s.c);
  const active=planeName(s.active,s.v);
  modal(t('导出结果','Export results'),'<div class="export-heading"><span>'+esc(src)+'</span>'+
    pill(label(s.review),s.review==='reviewed'?'good':'')+'</div>'+
    '<button class="bundle" data-do="save" data-val="bundle">'+icon('download',24)+
    '<span><b>'+t('下载本次结果包','Download result bundle')+'</b><small>'+
      t('含当前视图、记录和已有计算结果，不含原始整卷。','Includes the current view, log and available outputs. Source volume excluded.')+'</small></span>'+
      pill('ZIP','good')+'</button>'+
    exportOption('image','camera',active+t('快照',' snapshot'),'PNG')+
    exportOption('report','report',t('参数与复核记录','Session and review log'),'JSON')+
    exportOption('measure','ruler',label('measure')+' · '+s.measurements.length,'CSV',!s.measurements.length)+
    exportOption('mask','seg',label('mask')+(s.summary?' · '+volText(s.summary):''),'NIfTI',!s.mask)+
    (s.baseline?exportOption('initial','layers',t('修订前掩膜','Pre-edit mask'),'NIfTI'): '')+
    (s.band?exportOption('band','pulse',label('band'),'NIfTI'):'')+
    (s.reg?.resliced?exportOption('align','reg',t('配准后的浮动图','Aligned moving volume'),'NIfTI'):'')+
    exportOption('volume','cube',t('当前强度体积','Source intensities'),'NIfTI')+
    '<div class="notice">'+icon('warning',17)+'<span>'+
      t('导出会重建头文件。请核对像素、截图和空间坐标中的敏感内容。本工具不提供去标识认证。','Headers are rebuilt. Inspect pixels, screenshots and geometry before sharing. This tool does not certify de-identification.')+'</span></div>');
}
const anchor=(u,title)=>'<a href="'+u+'" target="_blank" rel="noopener noreferrer">'+title+'</a>';
function guide(){
  const instruction=(key,content)=>'<div class="guide-line">'+icon(key,18)+'<b>'+label(key)+'</b><span>'+content+'</span></div>';
  const ref=(txt,link)=>'<li>'+link+' · '+txt+'</li>';
  modal(t('使用指南','RADIA guide'),'<div class="guide-name"><div><b>'+t('使用指南','Viewer guide')+'</b><small>'+
    t('RADIA · 医学影像智能工作站','RADIA · Medical Imaging Intelligence Studio')+' · '+BUILD+'</small></div></div>'+
    '<p>'+t('用于研究、教学与工程验证。未经临床验证，不用于诊断、治疗或患者管理。','For research, education and engineering checks only. No clinical validation. Do not use for diagnosis, treatment or patient management.')+'</p>'+
    instruction('read',t('单击或拖动定位。滚轮翻层，按住 Ctrl 滚轮缩放，右键拖动调窗，中键平移。双击放大。手机双指缩放和平移。','Click or drag to locate. Wheel to scroll, Ctrl-wheel to zoom, right-drag to window, middle-drag to pan. Double-click to expand. Pinch and pan on touch devices.'))+
    instruction('seg',t('使用阈值、区域生长及画笔处理群体模板、培养细胞和解析体模。','Threshold, region growing and manual tools operate on the population template, cultured cells and analytical phantom.'))+
    instruction('reg',t('脑部 MRI 可对齐 T1 与 T2，默认人为加入平移。其他体积生成自身的错位副本，也可导入第二卷。','Align T1 and T2 on the brain template with a simulated initial offset. Other studies start with a displaced copy or use a second import.'))+
    instruction('qc',t('查看物理网格、量测、强度指标和限制。复核状态由你标记。记录仅保留到切换序列或关闭页面。','Inspect geometry, measurements and quality flags. Mark technical review manually. The session ends when you switch series or close this page.'))+
    '<details class="fold"><summary>'+t('快捷键与方向约定','Keys and orientation')+'</summary><div class="shortcuts">'+
    [ ['C / W',t('定位 / 调窗','Cursor / window')],['L / E',t('测距 / 椭圆','Length / ROI')],['P / Z',t('平移 / 缩放','Pan / zoom')],
      ['H / R',t('定位线 / 复位','Crosshairs / reset')],['1 / 3 / 4 / V',t('布局 / 三维','Layout / 3D')],
      ['F / Space',t('放大 / 播放','Expand / play')],['Ctrl Z',label('undo')],['O / ?',t('导入 / 帮助','Import / help')]
    ].map(([k,l])=>'<div><kbd>'+k+'</kbd><span>'+l+'</span></div>').join('')+
    '</div><p>'+t('轴位和冠状位以受检者右侧在屏幕左方显示。RAS 依次指右、前、上。工作坐标从 0 起算，层号从 1 起算。斜采集沿原始平面显示。','Radiological axial and coronal views put patient right on screen left. RAS means right, anterior, superior. Indices are zero-based, slice labels one-based. Oblique inputs follow their native axes.')+'</p></details>'+
    '<details class="fold"><summary>'+t('数据与许可','Data and licenses')+'</summary><ul class="credits">'+
    ref(t('McGill 群体模板，灰度缩放至 8 位，非个体。','McGill population template, 8-bit derivative, not an individual scan.')+' '+anchor('./data/MNI-LICENSE.txt','MNI license'),
      anchor('https://www.bic.mni.mcgill.ca/ServicesAtlases/ICBM152NLin2009','ICBM 152 2009c Asym'))+
    ref(t('Broad，CC0。官方训练清单首张培养细胞荧光图，显示采用伪彩。','Broad, CC0. First training field of cultured cells. Pseudocolor display.'),anchor('https://bbbc.broadinstitute.org/BBBC039','BBBC039v1'))+
    ref(t('几何体模由解析公式生成。','Analytical geometry phantom.'),'R20')+
    '</ul><p>'+anchor('./credits.html?lang='+t('zh','en'),t('完整来源与技术边界','Full credits and technical scope'))+'</p></details>','wide');
}
export function open(name,ctx){
  if(name==='import')showImport();
  if(name==='export'&&ctx.s)showExport(ctx.s);
  if(name==='help')guide();
}
function send(blob,name){
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),45000);
}
async function snapshot(s) {
  const cv=$('.scan[data-k="'+s.active+'"]');
  requireThat(cv,'unready');
  const out=document.createElement('canvas');out.width=cv.width;out.height=cv.height+46;
  const c=out.getContext('2d');
  c.fillStyle='#0c131b';c.fillRect(0,0,out.width,out.height);c.drawImage(cv,0,0);
  const name=titleOf(s.c)+' · '+planeName(s.active,s.v)+(s.active===3||s.v.single?'':' · '+(s.cursor[s.active]+1)+'/'+s.v.d[s.active]);
  const sub=s.mode==='reg'&&s.reg?label(s.reg.display):
    s.active===3?label(s.camera.style):s.showMask&&(s.mask||s.maskView==='reference')?label(s.maskView):label('source');
  c.font='600 13px "Segoe UI", sans-serif';c.fillStyle='#d6e4ee';
  c.fillText(name+'  |  '+sub,12,cv.height+18,out.width-24);
  c.font='12px "Segoe UI", sans-serif';c.fillStyle='#9fb3be';
  c.fillText('RADIA   ·   '+label(s.c.kind)+'   ·   '+t('仅限研究','Research only'),12,cv.height+36,out.width-24);
  return new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(new Error('png')),'image/png'));
}
async function resultPart(s,key) {
  if(key==='image')return ['viewport.png',await snapshot(s)];
  if(key==='report')return ['review.json',new Blob([JSON.stringify(buildReport(s,issues(s)),null,2)+'\n'],{type:'application/json'})];
  if(key==='measure')return ['measurements.csv',new Blob([measurementCsv(s)],{type:'text/csv;charset=utf-8'})];
  const mask=['initial','mask','band'].includes(key);
  let input=key==='initial'?s.baseline:key==='band'?s.band:key==='mask'?s.mask:s.v.data;
  if(key==='align'){
    requireThat(s.reg?.resliced,'unready');
    const fill=s.reg.moving.valueRange[0];
    input=Float32Array.from(s.reg.resliced,x=>Number.isFinite(x)?x:fill);
  }
  requireThat(input,'unready');
  const buf=encodeNifti(s.v,input,{native:true,mask});
  const gz=await compressed(buf);
  const name=({volume:'source',initial:'initial-mask',band:'threshold-band',mask:'working-mask',align:'registered'})[key];
  return gz?[name+'.nii.gz',gz]:[name+'.nii',new Blob([buf])];
}
export async function action(el,ctx) {
  if(el.dataset.do!=='save')return false;
  $('#dialog').close();ctx.paint();
  const key=el.dataset.val,s=ctx.s;
  await ctx.run(t('正在生成导出文件','Preparing download'),async(signal,progress)=>{
    const pieces=[];
    const plans=key==='bundle'?['image','report',...(s.measurements.length?['measure']:[]),
      ...(s.mask?['mask']:[]),...(s.baseline&&s.record?.edits?['initial']:[]),
      ...(s.band?['band']:[]),...(s.reg?.resliced?['align']:[])]:[key];
    for(const [i,k] of plans.entries()){
      if(signal.aborted)return;
      progress(t('生成文件 ','Preparing ')+(i+1)+' / '+plans.length);
      pieces.push(await resultPart(s,k));
    }
    const [filename,blob]=key==='bundle'?['results.zip',await zip(pieces)]:pieces[0];
    if(signal.aborted)return;
    send(blob,'imaging-'+s.c.id+'-'+filename);
    if(key==='bundle')s.dirty=false;
    ctx.notify(t('已生成下载文件。','Download prepared.'));
  },'unready');
  return true;
}
