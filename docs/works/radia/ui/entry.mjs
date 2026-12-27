const params=new URLSearchParams(location.search);
const en=params.get('lang')==='en',lang=en?'en':'zh';
const t=(zh,english)=>en?english:zh;
if(params.has('case')) location.replace('./papaya/configured.html?mode='+(params.get('mode')||'read')+'&lang='+lang);
else {
 document.documentElement.lang=en?'en':'zh-Hans';
 const title=t('医学影像与计算分析','Medical Imaging & Analysis');
 document.title='RADIA · '+title;
 const arrow='<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';
 const desks=[
  ['read','mri',t('阅片与三维可视化','Viewer & 3D'),t('MNI 群体脑模板 · 体渲染','MNI population atlas · Volume rendering'),'art-mri1'],
  ['seg','nuclei',t('分割与标注','Segmentation'),t('BBBC039 · 细胞核阈值与区域生长','BBBC039 · Threshold & region growth'),'art-nuclei2'],
  ['reg','mri',t('影像配准','Registration'),t('MNI 脑模板 · T1 / T2 棋盘融合','MNI brain atlas · T1 / T2 checkerboard'),'atlas-reg'],
  ['qc','phantom',t('体模定量与质控','Phantom quantification & QC'),t('解析几何体模 · 区域测量','Analytic phantom · ROI measurement'),'phantom']
 ];
 const hot=desks.map(([mode,id,label,detail,image])=>
   '<a data-mode="'+mode+'" class="zone '+mode+'" href="./papaya/configured.html?mode='+mode+'&lang='+lang+'">'+
   '<span class="film"><img draggable="false" alt="" src="data/'+image+'.webp">'+'</span>'+
   '<span class="caption"><small>'+detail+'</small><strong>'+label+'</strong>'+arrow+'</span></a>'
 ).join('');
 document.body.innerHTML='<header><div class="word">RADIA</div><aside class="entry-epigraph">'+t("我在暗中受造，在地的深处被联络，那时我的形体并不向你隐藏。 <cite>— 《旧约·诗篇》139:15</cite>","My substance was not hid from thee, when I was made in secret, and curiously wrought in the lowest parts of the earth. <cite>— Psalm 139:15</cite>")+'</aside><a class="lang" hreflang="'+(en?'zh':'en')+'" href="?lang='+(en?'zh':'en')+'">'+(en?'简体中文':'English')+ '</a></header>'+
 '<main><section class="entry-hero"><div class="hero-film" aria-hidden="true"><div class="hero-ct"><img src="data/art-mri2.webp" alt="" draggable="false"></div><div class="hero-mri"><img src="data/art-mri0.webp" alt="" draggable="false"></div></div><div class="hero-copy"><h1>RADIA</h1><p>'+title+'</p><a class="go" href="./papaya/configured.html?mode=read&lang='+lang+'">'+t('进入工作台','Enter workspace')+arrow+'</a></div></section>'+
 '<nav aria-label="'+t('选择影像进入工作区','Open a workspace from an image')+'">'+hot+'</nav></main>'+
 '<footer><a href="./credits.html?lang='+lang+'">'+t('影像与方法来源','Data & method sources')+' ↗</a></footer>';
}
