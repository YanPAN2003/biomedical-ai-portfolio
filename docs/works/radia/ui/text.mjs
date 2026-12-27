export let language=new URLSearchParams(location.search).get('lang')==='en'?'en':'zh';
export const t=(zh,en)=>language==='en'?en:zh;
export function setLanguage(lang) {
  language=lang==='en'?'en':'zh';
  document.documentElement.lang=t('zh-Hans','en');
  document.title=t('RADIA · 医学影像智能工作站','RADIA · Medical Imaging Intelligence Studio');
}
export const label=k=>words[k]?t(...words[k]):k;
const words={
  read:['阅片','Viewer'],seg:['分割','Segment'],reg:['配准','Register'],qc:['质控','Review'],
  folder:['导入','Import'],download:['导出','Export'],help:['使用指南','Guide'],
  cursor:['定位','Locate'],window:['窗宽窗位','Window'],pan:['平移','Pan'],zoom:['缩放','Zoom'],
  ruler:['测距','Length'],roi:['椭圆 ROI','Ellipse ROI'],lines:['定位线','Crosshairs'],
  reset:['复位','Reset'],invert:['反色','Invert'],one:['单视图','Single view'],mpr:['三平面','Tri-planar'],
  quad:['四视图','Four views'],cube:['三维','3D'],maximize:['放大视图','Expand view'],minimize:['还原布局','Restore layout'],
  series:['序列列表','Series'],layers:['图层','Layers'],next:['下一层','Next slice'],back:['上一层','Previous slice'],
  play:['连续播放','Play slices'],pause:['暂停','Pause'],close:['关闭','Close'],undo:['撤销','Undo'],
  plus:['正点','Include'],minus:['负点','Exclude'],brush:['画笔','Brush'],eraser:['擦除','Erase'],
  auto:['自动','Auto'],lung:['肺窗','Lung'],soft:['软组织','Soft tissue'],bone:['骨窗','Bone'],brain:['脑窗','Brain'],
  wide:['全范围','Full range'],t1:['T1 加权','T1 weighted'],t2:['T2 加权','T2 weighted'],
  thorax:['胸部 CT','Chest CT'],abdomen:['腹部 CT','Abdominal CT'],mri:['脑部 MRI','Brain MRI'],
  nuclei:['细胞核荧光','Cell nuclei'],phantom:['几何体模','Geometry phantom'],
  real:['公开影像','Open scan'],atlas:['群体模板','Atlas'],cultured:['培养细胞','Cell culture'],
  synthetic:['数字体模','Phantom'],local:['本地导入','Local file'],
  sagittal:['矢状位','Sagittal'],coronal:['冠状位','Coronal'],axial:['轴位','Axial'],
  dvr:['体绘制','Volume rendering'],vr:['三维重建','3D volume'],mip:['最大密度投影','Maximum intensity'],surface:['等值面','Isosurface'],
  mask:['工作掩膜','Working mask'],reference:['参考标注','Reference'],original:['初始掩膜','Initial mask'],
  source:['原图','Source'],diff:['差异','Difference'],band:['阈值敏感区','Threshold band'],
  sam:['SAM-Med3D','SAM-Med3D'],mind:['MindGrab-Fast','MindGrab-Fast'],tiny:['Tiny U-Net','Tiny U-Net'],
  shift:['等体积错位实验','Equal-volume shift'],grow:['区域生长','Region growing'],threshold:['强度阈值','Threshold'],paint:['手工勾画','Draw manually'],
  status:['复核状态','Review status'],pending:['待复核','Pending'],reviewed:['已复核','Reviewed'],flagged:['有疑问','Flagged'],
  7:['左肾','Left kidney'],8:['右肾','Right kidney'],9:['肝脏','Liver'],
  10:['左肺下叶','Left lower lobe'],11:['右肺下叶','Right lower lobe'],12:['右肺中叶','Right middle lobe'],
  13:['左肺上叶','Left upper lobe'],14:['右肺上叶','Right upper lobe'],17:['脾脏','Spleen'],18:['胃','Stomach'],
  19:['气管','Trachea'],lungs:['双肺','Both lungs'],sphere:['球体','Sphere'],brainMask:['脑区','Brain mask'],
  plusPoint:['添加正提示','Include point'],minusPoint:['添加负提示','Exclude point'],
  blend:['融合','Blend'],checker:['棋盘','Checkerboard'],difference:['绝对差','Absolute difference'],
  fixed:['固定图','Fixed'],moving:['浮动图','Moving'],rigid:['刚体','Rigid'],translation:['平移','Translation'],
  windowing:['调整窗宽与窗位','Window and level'],opacity:['不透明度','Opacity'],quality:['图像质控','Image quality'],
  eye:['显示','Show'],eyeOff:['隐藏','Hide'],measure:['量测记录','Measurements'],
  trash:['删除','Delete'],cancel:['取消','Cancel'],settings:['显示设置','Display settings'],
  run:['运行','Run'],stop:['停止','Stop'],copy:['复制','Copy'],clear:['清空','Clear'],save:['保存','Save']
};
export const planeKey=k=>['sagittal','coronal','axial','vr'][k];
export function planeName(k,v){
  if(v?.single) return v.modality==='FL'?t('荧光视野','Fluorescence'):t('单层','Single slice');
  if(v&&!v.spatial&&k!==3) return ['JK','IK','IJ'][k];
  return (v?.oblique&&k!==3?t('斜','Oblique '):'')+label(planeKey(k));
}
export const titleOf=c=>c?.custom?c.modality+' · '+label('local')+' '+c.number:label(c?.id||'');
export const fmt=(n,d=1)=>Number.isFinite(n)?Number(n.toFixed(d)).toString():'—';
export const signed=n=>n>0?'+'+fmt(n):fmt(n);
export const mm=v=>v?.spatial?'mm':'px';
export const intensity=v=>v?.hu?'HU':t('灰度','a.u.');
export const count=n=>n.toLocaleString(language==='zh'?'zh-CN':'en-US');
export const volText=s=>!s?'—':s.ml!=null?fmt(s.ml,3)+' mL':s.mm2!=null?fmt(s.mm2,2)+' mm²':count(s.count)+' px';
export const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const errors={
  network:['示例或模型资源读取失败。请重试，或使用本地完整包。','Could not load the sample or model. Retry or use the local package.'],
  budget:['体积超过浏览器预算。单卷限 6400 万体素、300 MiB。','Browser budget exceeded. Use up to 64 Mi voxels and 300 MiB per volume.'],
  shape:['仅支持有效的二维或三维标量图像。','Expected a valid 2D or 3D scalar image.'],
  nonfinite:['图像含 NaN 或无穷大。请先核对数据。','Non-finite intensity values detected. Inspect the source.'],
  scaling:['强度缩放系数无效。','Invalid intensity scaling.'],
  affine:['空间矩阵缺失有效轴或不可逆。','The spatial transform is singular or invalid.'],
  shear:['检测到剪切网格。请先在可信工具中重采样为正交网格。','Sheared grid. Resample to an orthogonal grid first.'],
  gzip:['GZip 解压失败。请核实文件和浏览器支持。','Gzip decoding failed. Check the file and browser support.'],
  nifti:['需要 NIfTI-1 单文件 .nii 或 .nii.gz。','Choose a single-file NIfTI-1 .nii or .nii.gz.'],
  truncated:['像素长度与头文件不符，可能被截断。','Pixel data length does not match the header. Check for a truncated file.'],
  multiframe:['暂不支持时间序列、向量或多帧 DICOM。请先拆为单卷。','Time series, vector and multi-frame DICOM inputs must be split first.'],
  datatype:['暂不支持此 NIfTI 像素类型或位宽。','Unsupported NIfTI scalar type or bit width.'],
  grid:['掩膜和影像的尺寸、方向或物理坐标不一致。已保留当前结果。','Mask and image dimensions, orientation or physical positions differ. Existing results are unchanged.'],
  label:['掩膜应为非负整数标签。','Mask values must be nonnegative integers.'],
  dicom:['请选 DICOM Part 10 文件或单个 NIfTI 文件。','Select DICOM Part 10 files or a single NIfTI file.'],
  transfer:['支持未压缩小端和 RLE 无损。请先转换其他传输语法。','Use uncompressed little-endian DICOM or RLE Lossless. Convert other syntaxes first.'],
  rle:['RLE 帧结构、行长度或分段无效。','Invalid RLE fragment, row length or byte segment.'],
  uid:['序列标识缺失或无效。','Missing or invalid series identifier.'],
  color:['仅支持 MONOCHROME1 或 MONOCHROME2 灰度 DICOM。','Only MONOCHROME1 or MONOCHROME2 DICOM is supported.'],
  stored:['仅支持有效的 8 或 16 位像素容器。','Expected valid 8-bit or 16-bit pixel containers.'],
  lut:['暂不支持查找表映射。请用线性重标定序列。','Lookup-table mapping is unsupported. Select a linearly rescaled series.'],
  dicomGeometry:['像素间距、图像方向或位置无效，无法确认物理网格。','Missing or invalid pixel spacing, orientation or slice position.'],
  mixedSeries:['检测到多个序列或坐标系。每次请选择一个序列。','Multiple series or frames of reference. Select one series at a time.'],
  inconsistent:['各层的方向、矩阵或像素格式不同。','Inconsistent slice orientations, dimensions or pixel formats.'],
  gaps:['层距不均匀，可能有缺层。请核实完整序列。','Uneven spacing or missing slices. Check the complete series.'],
  duplicate:['存在重复实例或重合切片。','Duplicate instances or coincident slices.'],
  tilt:['检测到层间横向漂移或机架倾斜。请先校正。','In-plane slice drift or gantry tilt. Rectify before loading.'],
  burn:['不能将本地识别信息用于演示。','Do not use identifiable information.'],
  threshold:['请设置有效的强度下限和上限。','Specify a valid lower and upper intensity.'],
  seed:['定位点不在阈值范围内。请点击目标内部或调整阈值。','The seed is outside the interval. Click inside the target or adjust the range.'],
  measurement:['请拖出足够大的量测区域。','Drag a larger measurement.'],
  point:['提示点位于编码范围外。请选择框内的位置。','Prompt outside the encoded crop. Choose a point inside the box.'],
  constant:['图像无强度变化。','The image has no intensity variation.'],
  noOrigin:['来源未提供空间变换，仅按索引查看。','No source transform. Viewing in index space only.'],
  unknownUnits:['空间单位未声明，仅提供像素计量。','Spatial units unknown. Pixel measurements only.'],
  formConflict:['qform 与 sform 不一致，采用 sform。','qform and sform differ. Using sform.'],
  oblique:['斜采集。切面沿原始正交网格显示。','Oblique acquisition. Planes follow the native orthogonal axes.'],
  noFrame:['未提供参考坐标系标识。','No frame of reference identifier.'],
  singleSlice:['仅有一层，不进行三维计量。','Single slice. 3D measurements are unavailable.'],
  burned:['文件提示像素中含烧录标注，导出前务必核查。','Burned-in annotation indicated. Inspect pixels before export.'],
  model:['模型运行失败。请检查运行环境或改用手动分割。','Inference failed. Check runtime support or use manual editing.'],
  modelHash:['权重校验失败，已停止推理。','Weight integrity check failed. Inference stopped.'],
  brainEnv:['脑提取需要 WebGPU、支持浮点的 WebGL2 或本地隔离环境。可用本地启动器重试。','Brain extraction requires WebGPU, float WebGL2 or cross-origin isolation. Try the local launcher.'],
  volume:['此操作需要具备物理网格的三维影像。','A spatially calibrated 3D volume is required.'],
  overlap:['两幅影像缺少可用重叠或灰度变化，请检查输入和初始位置。','Insufficient overlap or contrast. Check the two volumes and initial pose.'],
  unready:['当前没有可用结果。','No result available.'],
  badFormat:['请选择一个 NIfTI，或同一序列的 DICOM 文件。','Select one NIfTI or the DICOM files of one series.'],
  unsupported:['此环境不可用，请用新版桌面浏览器或本地启动器。','Unsupported environment. Try the desktop browser or local launcher.']
};
export const explain=code=>errors[code]?t(...errors[code]):t('操作未完成。请检查输入后重试。','Could not complete the operation. Check the input and retry.');
