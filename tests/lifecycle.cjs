'use strict';
// Offline regression probes. Reads the named build only; no app, IPC or filesystem writes.
const path=require('node:path'),vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'../dist/typebar'));
const source=fs.readFileSync(path.join(dir,'main.js'),'utf8');
const env={
 obsidian:{Plugin:class{constructor(app){this.app=app}},Platform:{},Modal:class{},Notice:class{},MarkdownView:class{},PluginSettingTab:class{},Scope:class{}},
 '@codemirror/view':{Decoration:{line:()=>({range:()=>({})}),set:r=>r,none:[]},ViewPlugin:{fromClass:k=>k},EditorView:class{}},
 '@codemirror/state':{Transaction:class{},MapMode:{TrackDel:1}}
};
const scope=vm.createContext({module:{exports:{}},queueMicrotask,clearTimeout,setTimeout,require(name){assert.ok(Object.hasOwn(env,name));return env[name]}},{codeGeneration:{strings:false,wasm:false}});
new vm.Script(source+'\nglobalThis.audit={Plugin:module.exports,readingBreaks,fitPrintFont};').runInContext(scope,{timeout:2000});
const {Plugin,readingBreaks,fitPrintFont}=scope.audit;
const tests=[];function test(name,body){tests.push({name,body})}
const tick=()=>new Promise(r=>setImmediate(r));
const waiting=()=>{let resolve;const promise=new Promise(ok=>{resolve=ok});return {resolve,promise}};
function fixture(){
 const resumed=[],reveals=[];
 const doc={defaultView:null};const containerEl={isConnected:true,ownerDocument:doc,closest(){return null}};
 const ws={leftSplit:{},rightSplit:{},rootSplit:{},containerEl,
  getLeavesOfType(type){return ws.leaves.filter(l=>l.view.getViewType()===type)},
  activeLeaf:null,revealLeaf(leaf){const pending=waiting();reveals.push({leaf,...pending});return pending.promise},
  setActiveLeaf(leaf){resumed.push(leaf.id);ws.activeLeaf=leaf}};
 const mock=(type,id,side=false)=>({id,containerEl:{...containerEl},getRoot:()=>side?ws.rightSplit:ws.rootSplit,view:{getViewType:()=>type}});
 const start=mock('markdown','writing'),other=mock('markdown','another'),agent=mock('claudian-view','assistant',true);start.view.file={path:'writing.md'};
 ws.leaves=[start,other,agent];ws.activeLeaf=start;
 const p=new Plugin({workspace:ws,commands:{commands:{}},loadLocalStorage(){return null},saveLocalStorage(){}});
 p.pages=new Map();p.mounted=new Set();p.initStudio();p.studio=true;p.sweep=()=>{};
 return {p,ws,start,other,agent,reveals,resumed};
}
for(const scenario of ['normal','new tab','new file in original tab','closed target','recycled target','disabled','restarted','unloaded','two requests']){
 test('showAssistant / '+scenario,async()=>{
   const {p,ws,start,other,agent,reveals,resumed}=fixture();
   const task=p.showAssistant();
   assert.equal(reveals[0]?.leaf,agent,'did not request reveal');
   if(scenario==='new tab')ws.activeLeaf=other;
   if(scenario==='new file in original tab')start.view.file={path:'switched.md'};
   if(scenario==='closed target'){ws.leaves=ws.leaves.filter(l=>l!==agent);agent.containerEl.isConnected=false}
   if(scenario==='recycled target')agent.view={getViewType:()=>'pdf'};
   if(scenario==='disabled'||scenario==='restarted')p.setStudio(false,false);
   if(scenario==='restarted')p.setStudio(true,false);
   if(scenario==='unloaded')p.studioStopped=true;
   if(scenario==='two requests'){
     const more=p.showAssistant();reveals[1]?.resolve();await more;
   }
   reveals[0].resolve();await task;await tick();
   const normal=scenario==='normal'||scenario==='two requests';
   if(normal){assert.equal(ws.activeLeaf,agent);assert.equal(resumed.length,1)}
   else {assert.equal(resumed.length,0,'unexpected setActiveLeaf after '+scenario);assert.equal(ws.activeLeaf,scenario==='new tab'?other:start)}
 });
}
function readingFixture(){
 let cb,observerActive=false;
 class Watch{constructor(f){cb=f}observe(){observerActive=true}disconnect(){observerActive=false}}
 const doc={defaultView:{MutationObserver:Watch},createElement:tag=>node(tag)};
 function node(tag,name=''){
  return {nodeName:tag.toUpperCase(),nodeType:tag==='#text'?3:1,parentElement:null,
    get parentNode(){return this.parentElement},ownerDocument:doc,className:name,
    get classList(){const el=this;return {contains:k=>el.className.split(' ').includes(k),add:k=>el.className+=' '+k}},
    get previousSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)-1]??null},
    get nextSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]??null},
    matches(s){return this.nodeName==='P'&&s.endsWith('>p')},
    closest(s){return s==='.markdown-reading-view'?root:null},
    setAttribute(){},append(...items){for(const n of items){n.parentElement=this;this.children.push(n)}},
    after(n){n.parentElement=this.parentElement;const sib=n.parentElement.children;sib.splice(sib.indexOf(this)+1,0,n)},
    remove(){const p=this.parentElement;if(p)p.children.splice(p.children.indexOf(this),1);this.parentElement=null},
    children:[],contains(child){return this===child||this.children.some(n=>n.contains(child))},
    querySelectorAll(s){
      const subs=this.children.flatMap(c=>[c,...c.querySelectorAll(s)]);
      const matches=subs.filter(c=>s==='br'?c.nodeName==='BR':s.endsWith('.tb-return-space')&&c.classList.contains('tb-return-space'));
      return [...new Set(matches)];
    }
  }
 }
 const root=node('div','markdown-reading-view tb-reading'),para=node('p'),foreign=node('span','tb-return-space'),b=node('br'),body=node('#text'),first=node('#text');
 root.append(foreign,para);para.append(first,b,body);
 const stop=readingBreaks(root);
 assert.ok(observerActive);assert.equal(para.querySelectorAll('.tb-return-space').length,1);
 return {root,para,b,foreign,stop,active:()=>observerActive,insertBreak(){const n=node('br');b.nextSibling.after(n);cb([{target:para,addedNodes:[n],removedNodes:[]}])}};
}
test("reader / remove own spacers, leave foreign nodes",()=>{const r=readingFixture();r.stop();assert.ok(!r.active());assert.equal(r.para.querySelectorAll('.tb-return-space').length,0);assert.ok(r.root.contains(r.foreign),'removed pre-existing same-class element')});
test("reader / consecutive breaks during incremental render",()=>{const r=readingFixture(); // Rearranging the DOM must not collapse the paragraph hint into a back-to-back pair.
 r.insertBreak();
 assert.notEqual(r.b.nextSibling?.nodeName,'SPAN','unexpected divider on first break');
 assert.equal(r.para.querySelectorAll('.tb-return-space').length,1);
 r.stop();
});
test("fonts / finish pending read after removing window",async()=>{
 const pending=waiting(),listeners=new Map(),fonts=new Set();
 const {p}=fixture();p.manifest={dir:'.obsidian/plugins/typebar'};p.app.vault={adapter:{readBinary:()=>pending.promise}};
 const doc={fonts,defaultView:{FontFace:class{load(){return Promise.resolve(this)}},addEventListener:(n,cb)=>listeners.set(n,cb),removeEventListener:n=>listeners.delete(n)}};
 fitPrintFont(p,doc,'nanxi');assert.equal(p.printFonts.size,1);
 listeners.get("pagehide")();pending.resolve(new ArrayBuffer(8));await tick();
 assert.equal(p.printFonts.size,0);assert.equal(fonts.size,0);assert.equal(listeners.size,0)
});
(async()=>{
 let failed=0;
 for(const {name,body} of tests){
   try{await body();console.log('PASS',name)}catch(e){console.log('FAIL',name,e.message.split('\n').slice(0,3).join(' '));failed++}
 }
 if(failed)process.exitCode=1;
})()
