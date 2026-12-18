'use strict';
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const path=require('node:path');
const src=readFileSync(path.join(process.argv[2]||path.join(__dirname,'../dist/typebar'),'main.js'),'utf8');
const api=vm.runInNewContext(src.slice(src.indexOf("const TypebarMates="),src.indexOf("const mateStorage="))+'\nTypebarMates;',{setupSegments:group=>()=>group.style.setProperty('buttons',group.children.length)});
let num=0;
const frames=new Map();
function flush(){let attempts=0;while(frames.size&&++attempts<30){const [k,f]=frames.entries().next().value;frames.delete(k);f()}assert.equal(frames.size,0)}
function box(x,y,w,h){return {x,y,left:x,top:y,width:w,height:h,right:x+w,bottom:y+h}}
const win=Object.assign(new EventTarget(),{
  innerWidth:1148,innerHeight:720,visualViewport:null,
  requestAnimationFrame(f){frames.set(++num,f);return num},
  cancelAnimationFrame(id){frames.delete(id)},
  clearTimeout(){},
  setTimeout(){return ++num},
  matchMedia:()=>({matches:true}),
  DOMParser:class{
    parseFromString(content){
      const root=new P('svg');
      const body=new P('g','tbk-dog-ink');
      if(content.includes('tbk-dog-ink')){
        root.appendChild(body);
        const n=content.includes('M110 44q')?14:7;
        for(let i=0;i<n;i++)body.appendChild(new P('path'));
      }
      return {documentElement:root}
    }
  }
});
const doc=Object.assign(new EventTarget(),{defaultView:win,createElement:n=>new P(n),createElementNS:(_,n)=>new P(n),importNode:n=>n.clone()});
class P extends EventTarget{
  constructor(tag,cls=''){
    super();this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.dataset={};this.children=[];this.attrs={};this.hidden=false;
    this.style={setProperty:(name,value)=>this.style[name]=value,removeProperty:name=>delete this.style[name]};
    this.classes=new Set();
    this.classList={add:(...k)=>k.forEach(n=>this.classes.add(n)),remove:(...k)=>k.forEach(n=>this.classes.delete(n)),contains:k=>this.classes.has(k),toggle:(k,b)=>b?this.classes.add(k):this.classes.delete(k)};
    this.className=cls;this.isConnected=true;this.clientWidth=310;this.clientHeight=66;this.rect=box(0,0,310,66);
  }
  clone(){const p=new P(this.tagName,this.className);for(const child of this.children)p.appendChild(child.clone());return p}
  get className(){return [...this.classes].join(' ')}
  set className(s){this.classes=new Set(s.split(' ').filter(Boolean))}
  get firstElementChild(){return this.children[0]}
  get lastElementChild(){return this.children.at(-1)}
  insertBefore(el,next){el.remove();el.parentElement=this;this.children.splice(this.children.indexOf(next),0,el)}
  appendChild(el){el.remove();el.parentElement=this;this.children.push(el);el.isConnected=true;return el}
  replaceChildren(...els){this.children=[];els.forEach(el=>this.appendChild(el))}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;this.isConnected=false}
  setAttribute(k,v){this.attrs[k]=String(v);if(k==='class')this.className=v}
  getAttribute(k){return this.attrs[k]}
  hasAttribute(k){return this.attrs[k]!==undefined}
  match(selector){return selector.split(',').some(s=>s.trim().split('.').slice(1).every(q=>this.classes.has(q)))}
  descendants(){return this.children.flatMap(c=>[c,...c.descendants()])}
  querySelectorAll(sel){return this.descendants().filter(el=>el.match(sel))}
  querySelector(sel){return this.querySelectorAll(sel)[0]}
  closest(sel){return this.match(sel)?this:this.parentElement?.closest(sel)}
  getBoundingClientRect(){return this.rect}
  dimensions(r){this.rect=r;this.clientWidth=this.scrollWidth=r.width;this.clientHeight=r.height;return this}
}
const root=new P('div','markdown-source-view mod-cm6').dimensions(box(0,0,1148,720));
root.appendChild(new P('div','tb-paper-sheet').dimensions(box(144,0,860,720)));
const dom=root.appendChild(new P('div','cm-editor').dimensions(box(0,52,1148,596)));
const scrollDOM=dom.appendChild(new P('div','cm-scroller').dimensions(dom.rect));
const contentDOM=scrollDOM.appendChild(new P('div','cm-content').dimensions(box(230,100,688,1800)));
contentDOM.appendChild(new P('div','cm-line').dimensions(box(230,640,688,45)));
const view={dom,scrollDOM,contentDOM,viewport:{from:0,to:150},state:{doc:{length:1300},selection:{main:{head:84,empty:true,assoc:1}}},coordsAtPos:()=>box(250,335,1,26)};
const q=api.safe({mode:'beside',art:'ink',kind:'pekingese',on:true});
const mate=api.follow(view,()=>q,()=>true);
flush();
const overlay=()=>root.querySelector('.tbk-overlay');
assert.equal(overlay().dataset.place,'beside');
assert.equal(overlay().dataset.side,'right');
assert.equal(overlay().querySelector('.tbk-near-head').children.length,8);
assert.equal(overlay().querySelector('.tbk-near-tail').children.length,2);
assert.equal(root.classList.contains('tbk-on'),false);
const initial=overlay().querySelector('.tbk-rider').style.transform;
for(let i=0;i<200;i++)mate.update({docChanged:true,selectionSet:true,transactions:[],viewportChanged:false});
flush();assert.equal(overlay().querySelector('.tbk-rider').style.transform,initial);
const host=new P('div');let saves=0,closes=0;
const stop=api.panel(host,q,()=>{saves++;mate.refresh();flush()},()=>closes++);
assert.equal(host.querySelectorAll('.tbk-mode').length,3);
assert.equal(host.querySelectorAll('.tbk-card').length,4);
const named=name=>host.descendants().find(el=>el.getAttribute('aria-label')===name);
assert.ok(named('陪在身旁'));
assert.equal(named('动画速度').parentElement.hidden,true);
const side=named('陪伴位置');side.value='left';side.onchange();
assert.equal(q.side,'left');
assert.equal(overlay().dataset.side,'left');
assert.notEqual(overlay().querySelector('.tbk-rider').style.transform,initial);
named('巴哥犬').onclick();
assert.equal(overlay().querySelector('.tbk-near-tail').children.length,1);
named('墨猫').onclick();assert.equal(overlay().querySelector('.tbk-art').dataset.art,'ink');
named('小霸王龙').onclick();assert.equal(overlay().querySelector('.tbk-art').dataset.art,'pixel');
assert.equal(named('纸边画风').hidden,true);
named('跟随行首').onclick();
assert.equal(overlay().dataset.place,'line');
assert.ok(root.classList.contains('tbk-on'));
named('纸边常驻').onclick();assert.equal(overlay().dataset.place,'paper');
named('陪在身旁').onclick();named('京巴犬').onclick();
assert.equal(root.classList.contains('tbk-on'),false);
const art=named('纸边画风');art.value='pixel';art.onchange();assert.equal(overlay().querySelector('.tbk-art').dataset.art,'pixel');
art.value='ink';art.onchange();assert.ok(overlay().querySelector('.tbk-near-head'));
const ev=new Event('compositionstart');contentDOM.dispatchEvent(ev);flush();assert.equal(overlay().dataset.place,'beside');
root.attrs['data-tb-side']='settings';mate.refresh();flush();assert.equal(overlay().dataset.place,'paper');
delete root.attrs['data-tb-side'];root.classList.add('tb-proof');mate.refresh();flush();assert.equal(overlay().dataset.place,'paper');
root.classList.remove('tb-proof');mate.refresh();flush();assert.equal(overlay().dataset.place,'beside');
named('启用伴写').onclick();assert.equal(overlay(),undefined);
named('启用伴写').onclick();assert.equal(overlay().dataset.place,'beside');
named('完成').onclick();assert.equal(closes,1);
stop();mate.destroy();
assert.equal(host.children.length,0);assert.equal(overlay(),undefined);assert.equal(frames.size,0);
console.log('PASS mock editor and modal, 3 modes, 4 figures, changing sides, original styles, IME/reading/settings, 200 keystrokes without displacement, manual off/on and teardown. Writes to mock preferences:',saves);
