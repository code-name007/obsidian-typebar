'use strict';
const path=require("node:path"),vm=require("node:vm"),fs=require("node:fs"),assert=require("node:assert/strict");
const file=path.resolve(process.argv[2]||path.join(__dirname,"../dist/typebar"),"main.js");
const source=fs.readFileSync(file,'utf8');
class Scope{constructor(){this.k=new Map()}register(mods,key,fn){this.k.set(key,fn)}}
const env={obsidian:{Scope,Plugin:class{},Platform:{},Modal:class{},Notice:class{},setIcon(){},PluginSettingTab:class{},MarkdownView:class{}},
 '@codemirror/view':{Decoration:{line:()=>({range:()=>({})}),set:r=>r,none:[]},ViewPlugin:{fromClass:k=>k},EditorView:class{}},
 '@codemirror/state':{Transaction:class{},MapMode:{TrackDel:1}}
};
const scope=vm.createContext({module:{exports:{}},queueMicrotask,clearTimeout,setTimeout,require(name){assert.ok(Object.hasOwn(env,name));return env[name]}},{codeGeneration:{strings:false,wasm:false}});
new vm.Script(source+'\nglassSurface=()=>({release(){},snapshot(){},destroy(){},cancelMorph(){},morph(){}});globalThis.audit={writingDesk};').runInContext(scope,{timeout:2000});
function makeMock(){
 let openKeys=null,focused=0;const store=new Map();
 const app={loadLocalStorage:key=>store.get(key),saveLocalStorage:(key,v)=>store.set(key,v),keymap:{pushScope(s){openKeys=s},popScope(s){assert.equal(s,openKeys);openKeys=null}}};
 const owner={app,mounted:new Set(),failedJots:new WeakMap(),options:{lamp:{}},hasAssistant:()=>false,warn(){throw Error('unexpected notice')}};
 const win={AbortController,clearTimeout,setTimeout,matchMedia:()=>({matches:true})};
 const doc={activeElement:null,defaultView:win,createElement:tag=>new E(tag),addEventListener(){},querySelector(){return null}};
 class E{
   constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.ownerDocument=doc;this.events=new Map();this.attrs={};this.dataset={};this.className='';this.value='';this.style={setProperty(){},removeProperty(){}};
    this.classList={add:(...a)=>this.className+=' '+a.join(' '),contains:k=>this.className.split(" ").includes(k),remove:(...a)=>this.className=this.className.split(" ").filter(k=>!a.includes(k)).join(' '),toggle:(k,b)=>b?this.classList.add(k):this.classList.remove(k)};
   }
   addEventListener(t,fn){this.events.set(t,fn)}
   focus(){doc.activeElement=this}
   setSelectionRange(){}
   hasAttribute(k){return k in this.attrs}
   setAttribute(k,v){this.attrs[k]=v}
   getAttribute(k){return this.attrs[k]}
   removeAttribute(k){delete this.attrs[k]}
   append(...list){for(const e of list){e.parentElement=this;this.children.push(e)}}
   prepend(...list){for(const e of list){e.parentElement=this;this.children.unshift(e)}}
   replaceChildren(...list){this.children=[];this.append(...list)}
   remove(){this.parentElement.children=this.parentElement.children.filter(c=>c!==this)}
   contains(e){return this===e||this.children.some(x=>x.contains(e))}
   closest(s){return null}
   matches(s){return s.split(',').some(q=>q.startsWith("textarea")?this.tagName==="TEXTAREA":this.classList.contains(q.split('.').at(-1)))}
   querySelector(s){for(const child of this.children){if(child.matches(s))return child;const hit=child.querySelector(s);if(hit)return hit}return null}
 }
 const root=new E('div'),cm=new E('div');cm.className="cm-editor";root.append(cm);
 const view={file:{path:'fixture.md'},editor:{focus(){focused++}}};
 const desk=scope.audit.writingDesk(owner,view,root);
 desk.show('jot');
 assert.ok(openKeys,'hotkey scope did not open');
 const scopeKey=openKeys,target=doc.activeElement;
 return {desk,root,store,send(key,code,isComposing=false){
  const e={key,keyCode:code,isComposing,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},target,ctrlKey:key==='Enter'};
  scopeKey.k.get(key)?.(e);if(!e.stopped)root.events.get('keydown')(e);
  return {intercepted:!!e.defaultPrevented,closed:!root.contains(target),focus:focused};
 }};
}
let fails=0;
for(const key of ['Escape','Enter'])for(const state of ['normal','during','legacy']){
 const sample=makeMock();const code=state==='legacy'?229:key==='Enter'?13:27;
 const r=sample.send(key,code,state==='during');
 const expected=state==='normal';
 const pass=r.closed===expected&&r.intercepted===expected&&r.focus===Number(expected);
 console.log(pass?'PASS':'FAIL',key,state,r);
 if(!pass)fails++;
 sample.desk.destroy()
}
if(fails)process.exitCode=1;
