import {icon} from './icons.mjs';
import {label,esc} from './text.mjs';
export const $=sel=>document.querySelector(sel);
export const $$=sel=>Array.from(document.querySelectorAll(sel));
export const rule='<span class="rule"></span>';
export function btn(action,name,opts={}){
  const {txt='',tip=txt||label(name),key='',on,cls='',disabled=false,value='',size=19,more=false}=opts;
  return '<button type="button" data-do="'+action+'"'+(value!==''?' data-val="'+esc(value)+'"':'')+
    ' class="btn '+cls+(on?' on':'')+(txt?' labeled':'')+'" aria-label="'+esc(txt&&!tip.includes(txt)?txt+' · '+tip:tip)+'"'+
    (on!==undefined?' aria-pressed="'+!!on+'"':'')+(disabled?' disabled':'')+
    ' data-tip="'+esc(tip)+'"'+(key?' data-key="'+esc(key)+'"':'')+'>'+
    (name?icon(name,size):'')+(txt?'<span>'+esc(txt)+'</span>':'')+(more?icon('chevron',13):'')+'</button>';
}
export function item(action,name,txt,value='',on=false,disabled=false) {
  return '<button type="button" class="item '+(on?'selected':'')+'" data-do="'+action+
    '" data-val="'+esc(value)+'" '+(disabled?'disabled':'')+'>'+
    (name?icon(name):'')+'<span>'+esc(txt)+'</span>'+(on?icon('check',16):'')+'</button>';
}
export const pill=(txt,cls='')=>'<span class="tag '+cls+'">'+esc(txt)+'</span>';
export const row=(l,r,cls='')=>'<div class="kv '+cls+'"><span>'+esc(l)+'</span><b>'+esc(r)+'</b></div>';
export function rangeInput(field,name,value,min,max,step=1,end=''){
  return '<label class="slider"><span>'+esc(name)+'<output data-end="'+esc(end)+'" data-out="'+field+'">'+esc(value)+end+'</output></span>'+
    '<input aria-label="'+esc(name)+'" data-range="'+field+'" type="range" min="'+min+'" max="'+max+'" value="'+value+'" step="'+step+'"></label>';
}
export function selectInput(field,title,values,cur,ariaOnly=false){
  return '<label class="select">'+(!ariaOnly?'<span>'+esc(title)+'</span>':'')+
    '<select aria-label="'+esc(title)+'" data-select="'+field+'">'+
    values.map(([v,k])=>'<option value="'+esc(v)+'"'+(String(v)===String(cur)?' selected':'')+'>'+esc(k)+'</option>').join('')+
    '</select>'+icon('chevron',15)+'</label>';
}
export function options(field,items,cur) {
  return '<div class="switch">'+items.map(([v,txt])=>btn(field,null,{txt,tip:txt,on:cur===v,value:v})).join('')+'</div>';
}
export const numberInput=(field,title,value,min,max,step='any')=>'<label class="number"><span>'+esc(title)+'</span><input type="number" inputmode="decimal" aria-label="'+esc(title)+'" data-number="'+field+'" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
export function positioned(node,anchor) {
  const r=anchor.getBoundingClientRect(), box=node.getBoundingClientRect();
  const left=Math.max(9,Math.min(r.x,innerWidth-box.width-9));
  const top=r.bottom+box.height+14<innerHeight?r.bottom+7:Math.max(8,r.y-box.height-7);
  node.style.left=left+'px';node.style.top=top+'px';
}
export function popup(anchor,html){
  const pop=$('#pop');
  if(pop.matches(':popover-open'))pop.hidePopover();
  pop.innerHTML=html;pop.showPopover();positioned(pop,anchor);
  pop.querySelector('button:enabled,select,input')?.focus({preventScroll:true});
}
export function unpop(){
  const pop=$('#pop');if(pop.matches(':popover-open'))pop.hidePopover();
}
export function modal(title,content,cls=''){
  unpop();const d=$('#dialog');
  d.className=cls;d.innerHTML='<div class="dialog-head"><h2 id="dialog-heading">'+esc(title)+'</h2>'+btn('closeDialog','close')+'</div><div class="dialog-body">'+content+'</div>';
  if(!d.open)d.showModal();
  d.querySelector('.dialog-body').scrollTop=0;
}
let notice;
export function toast(msg,error=false){
  const node=$('#toast');node.innerHTML=icon(error?'warning':'check',18)+'<span>'+esc(msg)+'</span>';
  node.hidden=false;node.classList.toggle('error',error);
  clearTimeout(notice);notice=setTimeout(()=>node.hidden=true,error?6800:3200);
}
export function tipListeners() {
  const hint=$('#hint');
  let timer;
  const clear=()=>{clearTimeout(timer);hint.hidden=true};
  document.addEventListener('pointerover',e=>{
    const target=e.target.closest('[data-tip]');
    if(e.pointerType!=='mouse'||!target||target.contains(e.relatedTarget)||target.disabled||target.closest('dialog'))return;
    clear();timer=setTimeout(()=>{
      if(!target.isConnected||!target.matches(':hover')||target.closest('.panel-scroll')&&target.classList.contains('labeled')&&!target.dataset.key)return;
      hint.innerHTML=esc(target.dataset.tip)+(target.dataset.key?'<kbd>'+esc(target.dataset.key)+'</kbd>':'');
      hint.hidden=false;positioned(hint,target);
    },460);
  });
  document.addEventListener('pointerout',e=>{if(!e.target.closest('[data-tip]')?.contains(e.relatedTarget))clear()});
  for(const type of ['pointerdown','keydown','wheel'])document.addEventListener(type,clear,{passive:true});
}
