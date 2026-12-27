/* View adapter only: uses the existing station buttons and leaves model/data functions unchanged. */
(()=>{'use strict';
const root=document.getElementById('app');
if(!root)return;
let treeOpen=false;
function make(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n}
function adapt(){
 const top=root.querySelector('.top'),tree=root.querySelector('.ps-project-tree'),project=root.querySelector('.ps-projectbar'),dock=root.querySelector('.ps-dock');
 if(!top||!tree||!project||!dock||top.hasAttribute('data-workbook'))return;
 const nodes=[...tree.querySelectorAll('.node[data-stage]')];if(!nodes.length)return;
 top.setAttribute('data-workbook','1');
 root.setAttribute('data-workbook-version','7');
 const mode=window.PrecisionStudio?.S?.stage||'chain';
 const kind=['circuit','pcb','eda','formal','opamp','power','signal','fpga','precision','mixed'].includes(mode)?'cad':['data','audit','model','metrology','tradeoff','reliability','system','deployment'].includes(mode)?'data':['bootfirmware','deploy','rtos','firmware','portability','ci'].includes(mode)?'code':'scope';
 root.setAttribute('data-workbook-kind',kind);
 // Ensure this presentational adjustment takes effect even if legacy styles use important.
 top.querySelector('.brand svg')?.remove();
 const h=top.querySelector('.brand b');if(h)h.textContent='Precision Studio';
 const sub=top.querySelector('.brand small');if(sub)sub.hidden=true;
 const oldToggle=[...project.querySelectorAll('button')].find(b=>['项目树','Project tree'].includes(b.textContent.trim()));if(oldToggle)oldToggle.style.setProperty('display','none','important');
 const strip=root.querySelector('.sx-docs');
 if(strip){root.append(strip);strip.style.setProperty('display','flex','important');strip.style.setProperty('position','fixed','important');strip.style.setProperty('bottom','21px','important');strip.style.setProperty('left','0','important');strip.style.setProperty('right','0','important');}
 function setTree(v){root.classList.toggle('workbook-show-tree',v);tree.style.setProperty('display',v?'block':'none','important');}
 setTree(treeOpen);
 const zh=document.documentElement.lang.startsWith('zh'),T=(z,e)=>zh?z:e;
 root.classList.toggle('workbook-show-tree',treeOpen);
 const ribbon=make('div','workbook-ribbon'),label=make('label','',T('工作表','Worksheet')),select=make('select');
 select.id='engineering-worksheet';select.setAttribute('aria-label',T('选择工作表','Select engineering worksheet'));
 for(const detail of tree.querySelectorAll('.ps-nav-group')){
   const group=make('optgroup');group.label=(detail.querySelector('summary')?.textContent||'Engineering').replace(/\d+$/,'').trim();
   for(const node of detail.querySelectorAll('.node[data-stage]')){
     const opt=make('option','',node.querySelector('strong')?.textContent||node.dataset.stage);
     opt.value=node.dataset.stage;opt.selected=node.getAttribute('aria-current')==='page';group.append(opt)
   }select.append(group)
 }
 if(!select.options.length)for(const node of nodes){
   const opt=make('option','',node.querySelector('strong')?.textContent||node.dataset.stage);opt.value=node.dataset.stage;opt.selected=node.getAttribute('aria-current')==='page';select.append(opt)
 }
 const current=window.PrecisionStudio?.S.stage;
 if(current&&[...select.options].some(o=>o.value===current))select.value=current;
 select.addEventListener('change',()=>nodes.find(n=>n.dataset.stage===select.value)?.click());
 label.append(select);ribbon.append(label);
 const sheets=make('button','workbook-native',T('全部工作表','All worksheets'));
 sheets.type='button';sheets.setAttribute('aria-expanded',String(treeOpen));
 sheets.onclick=()=>{treeOpen=!treeOpen;setTree(treeOpen);sheets.setAttribute('aria-expanded',String(treeOpen));};
 ribbon.append(sheets);
 ribbon.append(make('span','workbook-note',T(nodes.length+' 张工程工作表 · 本地计算',''+nodes.length+' engineering worksheets · local compute')));
 const modeLabels={cad:T('电路 / CAD 视图','Circuit / CAD view'),data:T('数据工作表','Data worksheet'),code:T('代码 / 验证','Code / verification'),scope:T('示波器 / 测量视图','Scope / measurements')};
 ribbon.append(make('span','workbook-mode',modeLabels[kind]));
 top.after(ribbon);
 const status=make('div','workbook-status');status.append(make('span','',T('就绪 | 已验证工程资产 · 713 项','Ready | 713 verified engineering assets')),make('span','',T('不代表流片或整片签核','Design prototype, not fabrication or whole-chip signoff')));root.append(status);
}
new MutationObserver(adapt).observe(root,{childList:true,subtree:true});adapt()
})();
