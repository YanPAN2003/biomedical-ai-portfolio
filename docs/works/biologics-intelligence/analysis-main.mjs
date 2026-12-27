import {
  app,
  $,
  $$,
  t,
  icon,
  esc,
  click,
  on,
  ib,
  btn,
  fetchSet,
  save,
  saveCsv,
  data,
  modal,
  notice,
  updateReport,
  message,
  fixed,
} from './ui.mjs';
const lazy=(file,key)=>async()=> (await import('./'+file+'.mjs'))[key];
const structure=lazy('structure','structure');
const reference=lazy('structure','reference');
const sequence=lazy('sequence','sequence');
const airr=lazy('sequence','airr');
const mass=lazy('assay','mass');
const sec=lazy('assay','sec');
const kinetics=lazy('assay','kinetics');
const proteomics=lazy('quantification','proteomics');
const stability=lazy('quantification','stability');
const sources=lazy('sources','sources');
const routes = {
  structure: ['抗体结构', 'Antibody structure', structure, ['vhh'], 0],
  reference: ['多参考验证', 'Multi-reference', reference, ['references'], 0],
  sequence: ['蛋白序列', 'Protein sequences', sequence, ['vhh', 'recovery'], 0],
  repertoire: ['免疫组库', 'Repertoire', airr, ['airr'], 0],
  proteomics: ['蛋白质组定量', 'Proteomics', proteomics, [], 1],
  sec: ['色谱与散射', 'SEC & SAXS', sec, ['sec'], 1],
  mass: ['完整质量', 'Intact mass', mass, ['groel', 'bsa'], 1],
  kinetics: ['结合动力学', 'Binding kinetics', kinetics, ['spr'], 1],
  stability: ['批次与稳定性', 'Batch stability', stability, ['stability'], 2],
  sources: ['证据与方法', 'Evidence & methods', sources, ['sources'], 2],
};
const pageName = (id) => t(...routes[id]);
const setDrawer = () => {};
const version = '2.1.0';
const nativeViews = {
  structure: {name:'Mol* Viewer',url:'https://molstar.org/viewer/?pdb=3g9a&pdb-provider=rcsb',detail:['实验结构 3G9A · 真实原生分子软件 · 需 WebGL','Experimental structure 3G9A · native molecular software · WebGL required']},
  sequence: {name:'RCSB Protein Feature Viewer',url:'https://www.rcsb.org/sequence/3G9A',detail:['实验条目 3G9A · 在 CHAIN 中选择 B 查看抗体序列','Experimental entry 3G9A · select chain B for the antibody sequence']},
  kinetics: {name:'Mol* · 9WPI',url:'https://molstar.org/viewer/?pdb=9wpi&pdb-provider=rcsb',detail:['独立 9WPI 实验结合结构，不是下方 SPR 样本','Independent experimental 9WPI structural example, not the SPR assay sample']}
};
const nativeSource = {reference:'Mol*',repertoire:'OAS',proteomics:'LFQbench',sec:'BioXTAS RAW',mass:'UniDec',kinetics:'htrSPRanalysis',stability:'Walton 2025',sources:'Data provenance',structure:'Mol* / ChimeraX',sequence:'RCSB PFV'};
const nativeDefault = new Set(['structure','sequence']);
const headings = {structure:['坐标与拟合复核','Coordinate & alignment audit'],sequence:['序列与预测复核','Sequence & prediction audit'],reference:['多参考验证','Multi-reference audit'],repertoire:['组库统计','Repertoire evidence'],proteomics:['蛋白组定量','Protein quantification'],sec:['SEC 与散射积分','SEC/SAXS integration'],kinetics:['SPR 拟合及留出验证','SPR fit & holdout validation'],mass:['电荷与完整质量','Charge and intact mass'],stability:['批次与稳定性','Batch stability'],sources:['分析方法与来源','Methods & provenance']};
const nativeChoice={};
let mountedNative = null;
function chooseView(value){
  nativeChoice[app.page]=value;
  const n=nativeViews[app.page], area=$('#native-pane');
  const isNative=value==='native'&&!!n;
  document.body.dataset.native=String(isNative);
  $('#main').hidden=isNative;
  area.hidden=!isNative;
  $('#local-view')?.setAttribute('aria-selected',String(!isNative));
  $('#native-view')?.setAttribute('aria-selected',String(isNative));
  if(isNative && mountedNative!==app.page){
    mountedNative=app.page;
    area.innerHTML='<div class="native-caption"><strong>'+n.name+'</strong><span>'+t(...n.detail)+'</span><a href="'+esc(n.url)+'" target="_blank" rel="noopener noreferrer">'+t('在独立窗口打开','Open native app in new tab')+'</a></div><iframe title="'+n.name+'" src="'+esc(n.url)+'" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-downloads" allow="fullscreen" allowfullscreen></iframe>';
  }
}
function frame() {
  document.documentElement.lang = t('zh-CN', 'en');
  document.body.dataset.analysis = app.page;
  document.title = pageName(app.page)+' · Scientific analysis';
  $('#skip').textContent=t('跳至分析数据','Skip to analysis');
  $('#top').innerHTML='<div class="file-menu"><a class="cover-link" href="index.html'+(app.lang==='en'?'?lang=en':'')+'">'+t('总览','Overview')+'</a><span class="divider"></span><span class="task-label">'+pageName(app.page)+'</span></div><div class="row top-actions"><button id="privacy">'+t('本地数据','Local data')+'</button><button id="lang" class="btn plain">'+t('EN','中')+'</button>'+btn('export',t('导出结果','Export results'),'download','primary')+'</div>';
  const fs=$('#function-tabs');
  fs.innerHTML=Object.entries(routes).map(([key,val])=>'<a href="#'+key+'" '+(key===app.page?'aria-current="page"':'')+'>'+t(...val)+'</a>').join('');
  const cfg=nativeViews[app.page];
  const toolline=$('#toolline');
  toolline.innerHTML='<div class="view-tabs" role="tablist">'+(cfg?'<button id="native-view" role="tab">'+cfg.name+'</button>':'')+'<button id="local-view" role="tab">'+t(...headings[app.page])+'</button></div><div class="data-links"><a href="native-tools.html#'+app.page+'" target="_blank" rel="noopener noreferrer">'+nativeSource[app.page]+' · '+t('原始数据 / 软件','Data / software')+'</a></div>';
  if(mountedNative && mountedNative!==app.page){$('#native-pane').replaceChildren();mountedNative=null;}
  chooseView(nativeChoice[app.page] || (nativeDefault.has(app.page)?'native':'local'));
  click('local-view',()=>{chooseView('local');app.refresh();});
  if(cfg)click('native-view',()=>chooseView('native'));
  $('#privacy').setAttribute('aria-label',t('本地计算与隐私','Local processing & privacy'));
  $('#privacy').title=t('本地计算与隐私','Local processing & privacy');
  click('privacy', () => {
    const d = modal(
      t('工作区与隐私', 'Workspace & privacy'),
      '<p>' +
        t(
          '参数、视图与文件保存在本页的运行内存中。所有导入与计算都在浏览器中进行。站内只会读取应用和内置数据。',
          'Parameters and imported data stay in memory in this tab. Local imports and analysis run in your browser. Only application assets and built-in data are requested.',
        ) +
        '</p>' +
        '<p>' +
        t(
          '刷新或清空工作区将恢复所有内置示例。已经下载的文件不会受到影响。',
          'Reloading or clearing the session restores all examples. Downloaded files are unaffected.',
        ) +
        '</p>' +
        notice(
          t(
            '导出可能包含自定义数据，请核对后再分享。',
            'Exports can include local data. Review before sharing.',
          ),
        ) +
        '<div class="row end">' +
        btn('erase', t('清空本页会话', 'Clear local session'), 'reset') +
        '</div>',
    );
    click('erase', () => {
      app.states = {};
      d.close();
      app.refresh();
    });
  });
  click('lang', () => {
    app.lang = app.lang === 'zh' ? 'en' : 'zh';
    const u = new URL(location.href);
    u.searchParams.set('lang', app.lang);
    history.replaceState(null, '', u);
    frame();
    if(!$('#main').hidden)app.refresh();
  });
  click('export', openExport);
  $('#export').disabled = !app.report;
  setDrawer(false);
}
function exportObject(r) {
  const meta = {};
  for (const key of r.files) meta[key] = data('manifest')[key + '.json'];
  return {
    software: 'Biologics Intelligence',
    version,
    created_utc: new Date().toISOString(),
    workspace: app.page,
    language: app.lang,
    scope: 'Retrospective and exploratory analysis only',
    sources: meta,
    local_sha256: r.custom ?? null,
    hash_basis:
      'Bundled files: source bytes. Local inputs: UTF-8 text after newline normalization in the editor.',
    local_analysis: Boolean(r.custom),
    schema_version: 1,
    case: r.id,
    title: r.title,
    parameters: r.params,
    summary: r.summary,
    columns: r.columns,
    results: r.rows,
    details: r.details,
  };
}
function openExport() {
  const r = app.report;
  if (!r) return;
  const packet = exportObject(r),
    prefix = 'biologics-' + r.id;
  const downloadable = r.inputs || [],
    extras = r.artifacts || [];
  const files = [...downloadable.map(([name]) => name + '.csv'), ...extras.map(([name]) => name)];
  const dlg = modal(
    t('导出分析结果', 'Export analysis'),
    '<p class="wrap">' +
      esc(r.title) +
      ' · ' +
      r.rows.length +
      t(' 行结果', ' result rows') +
      '</p>' +
      '<div class="export-options">' +
      [
        ['csv', t('结果表', 'Results table'), 'CSV'],
        ['json', t('参数、指纹与完整数值', 'Parameters, hashes & full values'), 'JSON'],
        ['print', t('当前工作页', 'Print workspace'), 'PDF'],
        ['charts', t('矢量图表', 'Vector plots'), 'SVG'],
      ]
        .filter(([k]) => k !== 'charts' || $('.chart svg'))
        .map(
          ([k, label, ext]) =>
            '<button data-save="' +
            k +
            '">' +
            icon('file', 20) +
            esc(label) +
            '<b>' +
            ext +
            '</b></button>',
        )
        .join('') +
      '</div>' +
      (files.length
        ? '<h3>' +
          t('输入与计算明细', 'Inputs & calculations') +
          '</h3><div class="row files">' +
          files.map((key, i) => btn('inFile' + i, key, 'download', 'plain')).join('') +
          '</div>'
        : '') +
      notice(
        t(
          '导出只写入你的设备。自有数据和文件指纹可能包含敏感信息，请妥善保存。',
          'Downloads stay on your device. Local results and fingerprints may be sensitive.',
        ),
      ) +
      '<div class="row end">' +
      btn('done', t('完成', 'Done'), 'check', 'primary') +
      '</div>',
  );
  click('done', () => dlg.close());
  $$('[data-save]', dlg).forEach((b) =>
    on(b, 'click', () => {
      switch (b.dataset.save) {
        case 'csv':
          saveCsv(prefix + '.csv', r.columns, r.rows);
          break;
        case 'json':
          save(prefix + '.json', JSON.stringify(packet, null, 2), 'application/json');
          break;
        case 'print':
          dlg.close();
          window.print();
          break;
        case 'charts': {
          const svgs = $$('.chart svg')
            .map((x) => x.cloneNode(true))
            .filter((x) => x.hasAttribute('viewBox'));
          let y = 74,
            w = 640;
          const pieces = svgs.map((el) => {
            const width = +el.getAttribute('width'),
              height = +el.getAttribute('height');
            w = Math.max(w, width + 64);
            el.setAttribute('x', '28');
            el.setAttribute('y', String(y + 18));
            el.querySelector('.cursor')?.replaceChildren();
            const name =
              '<text x="32" y="' +
              y +
              '" font-size="14" font-weight="600">' +
              esc(el.getAttribute('aria-label')) +
              '</text>';
            y += height + 62;
            return name + el.outerHTML;
          });
          save(
            prefix + '.svg',
            '<svg xmlns="http://www.w3.org/2000/svg" width="' +
              w +
              '" height="' +
              y +
              '" viewBox="0 0 ' +
              w +
              ' ' +
              y +
              '" font-family="Arial,sans-serif" fill="#172e40"><rect width="100%" height="100%" fill="white"/><text x="32" y="36" font-size="18" font-weight="bold">Biologics Intelligence · ' +
              esc(r.title) +
              '</text>' +
              pieces.join('') +
              '</svg>',
            'image/svg+xml',
          );
        }
      }
    }),
  );
  downloadable.forEach(([name, headers, rows], i) =>
    click('inFile' + i, () => saveCsv(prefix + '-' + name + '.csv', headers, rows)),
  );
  extras.forEach(([name, contents], i) =>
    click('inFile' + (i + downloadable.length), () => save(prefix + '-' + name, contents)),
  );
}
let serial = 0;
async function render(reset = false) {
  const id = ++serial,
    main = $('#main');
  const focus = document.activeElement?.id;
  const y = reset ? 0 : scrollY;
  const current = app.page;
  const [, , draw, files] = routes[current];
  for (const dispose of app.clean.splice(0)) dispose();
  updateReport(null);
  try {
    const module=draw();module.catch(()=>{});
    if (files.some((k) => !app.assets.has(k))) {
      main.innerHTML =
        '<div class="loading" role="status">' + t('正在校验输入…', 'Checking data…') + '</div>';
      await fetchSet('manifest');await Promise.all(files.map(fetchSet));
    }
    const paint=await module;
    if (id !== serial) return;
    const state = (app.states[current] ??= {});
    paint(state);
    main.insertAdjacentHTML(
      'beforeend',
      '<footer>Independent verified research · ' +
        '2.1' +
        '<span>' +
        t('仅限研究复核', 'Research review only') +
        '</span></footer>',
    );
    if (!reset && focus) document.getElementById(focus)?.focus({ preventScroll: true });
    window.scrollTo(0, y);
    $('#live').textContent = pageName(current) + t(' · 结果已更新', ' · Results updated');
  } catch (e) {
    console.error(e);
    main.innerHTML =
      '<section class="panel">' +
      notice(message(e), 'warn') +
      btn('retry', t('恢复示例并重试', 'Reset and retry'), 'reset') +
      '</section>';
    click('retry', () => {
      delete app.states[current];
      render(true);
    });
  }
}
app.refresh = () => render(false);
function route() {
  const id = location.hash.slice(1);
  if (id === 'main' && app.page) {
    chooseView('local');$('#main').focus();
    if (app.report) return;
  }
  if(!Object.hasOwn(routes,id)) {location.replace('index.html'+(app.lang==='en'?'?lang=en':''));return;}
  app.page = Object.hasOwn(routes, id) ? id : 'structure';
  if ($('#dialog').open) $('#dialog').close();
  frame();
  if(!$('#main').hidden){render(true);$('#main').focus({preventScroll:true});}else{++serial;for(const dispose of app.clean.splice(0))dispose();$('#main').replaceChildren();updateReport(null);}
}
on('#dialog', 'close', (e) => {
  if (!e.target.open) e.target.replaceChildren();
});
on('#dialog', 'click', (e) => {
  if (e.target === $('#dialog')) {
    const b = e.target.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      e.target.close();
  }
});
on('#scrim', 'click', () => setDrawer(false));

on(document, 'input', (e) => {
  if (e.target.matches('.range input')) {
    const el = e.target;
    el.closest('.range').querySelector('output').textContent =
      fixed(+el.value, +el.dataset.digits) + ' ' + el.dataset.unit;
  }
});
on('#skip', 'click', (e) => {
  e.preventDefault();
  chooseView('local');$('#main').focus();
  $('#main').scrollIntoView();
});
on(window, 'hashchange', route);
route();

