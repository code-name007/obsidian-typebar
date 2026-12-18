'use strict';
const path=require("node:path"),vm=require("node:vm"),fs=require("node:fs"),assert=require("node:assert/strict");
const file=path.resolve(process.argv[2]||path.join(__dirname,"../dist/typebar"),"main.js");
const source=fs.readFileSync(file,'utf8');
const env={obsidian:{Plugin:class{},Platform:{},Modal:class{},Notice:class{},setIcon(){},PluginSettingTab:class{},MarkdownView:class{}},
 '@codemirror/view':{Decoration:{line:()=>({range:()=>({})}),set:r=>r,none:[]},ViewPlugin:{fromClass:k=>k},EditorView:class{}},
 '@codemirror/state':{Transaction:class{},MapMode:{TrackDel:1}}
};
const scope=vm.createContext({module:{exports:{}},queueMicrotask,clearTimeout,setTimeout,require(name){assert.ok(Object.hasOwn(env,name));return env[name]}},{codeGeneration:{strings:false,wasm:false}});
new vm.Script(source+'\ndress=(root)=>root.fontDoc=root.ownerDocument; undress=()=>{};writingDesk=(p,v,r)=>({doc:r.ownerDocument,refresh(){},activate(){},destroy(){this.closed=true}});readingBreaks=r=>{r.observerDoc=r.ownerDocument;return ()=>{r.observerDoc=null}};globalThis.audit={Plugin:module.exports};').runInContext(scope,{timeout:2000});
const empty=()=>{};
function fakeDoc(name){
 const data={name,observers:0,body:{classList:{contains:()=>true}}};
 data.defaultView={MutationObserver:class{constructor(fn){this.active=true;data.observers++}observe(){}disconnect(){if(this.active){this.active=false;data.observers--}}}};
 return data;
}
function el(doc){
 const classes=new Set();
 return {isConnected:true,ownerDocument:doc,
  classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},
  style:{getPropertyValue:()=>'',setProperty:empty,removeProperty:empty},
  querySelector:()=>null,closest:()=>null,setAttribute:empty,getClientRects:()=>[{}]};
}
function test(mode){
 const a=fakeDoc('main'), b=fakeDoc('secondary'),h1=el(a),h2=el(b),pane=el(a),editor=el(a),parent=el(a),leafEl=el(a);
 leafEl.closest=s=>s.includes('app-container')?(leafEl.ownerDocument===a?h1:h2):null;
 pane.querySelector=s=>s.includes('cm-editor')?editor:null;
 parent.querySelector=s=>s.includes(mode==="preview"?"markdown-reading-view":"markdown-source-view")?pane:null;
 const leaf={containerEl:leafEl},view=leaf.view={leaf,contentEl:parent,containerEl:parent,file:{path:'example.md'},getMode:()=>mode,getViewType:()=>"markdown"};
 const p=new scope.audit.Plugin();
 p.app={workspace:{activeLeaf:leaf,containerEl:h1,leftSplit:{},rightSplit:{},getLeavesOfType:()=>[leaf]},loadLocalStorage:()=>false};
 p.pages=new Map();p.mounted=new Set();p.initStudio();p.studio=true;p.updateStudioHosts=empty;p.reflow=(root,fn)=>fn();
 p.sweep();
 const entry=()=>mode==="source"?p.pages.get(view):p.readers.get(view);
 assert.ok(entry());assert.equal(pane.fontDoc,a);assert.equal(a.observers,1);
 // Trading a leaf between documents need not replace the content element or the CodeMirror editor.
 for(const node of [leafEl,parent,pane,editor])node.ownerDocument=b;
 p.sweep();const cur=entry();
 const state={font:pane.fontDoc.name,window:mode==='source'?cur.desk.doc.name:pane.observerDoc.name,oldObservers:a.observers,newObservers:b.observers};
 const pass=state.font==='secondary'&&state.window==='secondary'&&state.oldObservers===0&&state.newObservers===1;
 console.log(pass?'PASS':'FAIL',mode,state);
 p.stopStudio();assert.equal(a.observers+b.observers,0);
 return pass;
}
const results=['source','preview'].map(test);
if(!results.every(Boolean))process.exitCode=1;
