'use strict';
// The released openJot function is lifted unchanged into a vm with inert DOM,
// storage, timers and clipboard. Never connects to the real application.
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const src=fs.readFileSync(path.resolve(process.argv[2]||'dist/typebar','main.js'),'utf8');
const pos=src.indexOf("  function openJot(body)");
const end=src.indexOf("\n  function openSound(",pos);
if(pos<0||end<0)throw Error('refresh the mock harness for a changed function signature');
const notices=[];
const libs={obsidian:{Plugin:class{},Modal:class{},Scope:class{},MarkdownView:class{},PluginSettingTab:class{},Platform:{},Notice:class{constructor(s){notices.push(s)}}},
 '@codemirror/view':{ViewPlugin:{fromClass:f=>f},Decoration:{line:x=>x,set:x=>x,none:[]}},
 '@codemirror/state':{Transaction:class{},MapMode:{TrackDel:1}}};
const ctx=vm.createContext({module:{},require:name=>{if(!Object.hasOwn(libs,name))throw Error('module denied');return libs[name]},
 setTimeout(){return 1},clearTimeout(){},queueMicrotask:f=>f(),structuredClone},{codeGeneration:{strings:false,wasm:false}});
const testUI=String.raw`
globalThis.keys={jotKey};
globalThis.openForTest=(plugin,file,writeText)=>{
 const doc={activeElement:null};
 const win={navigator:{clipboard:{writeText}}};
 const panel={contains:n=>!closed&&kids.includes(n)};
 let leaving=null,closed=false,dead=false;
 function close(x,force=false){
   if(leaving&&!leaving()&&!force)return false;
   closed=true;leaving=null;return true;
 }
 const kids=[];const actions={};
 const ownKeys=()=>{};
 const make=(parent,tag,cls,text='')=>{
   const elt={parent,tag,cls,textContent:text,value:'',classList:{add(){},remove(){},toggle(){}},
     setAttribute(){},focus(){doc.activeElement=elt},select(){elt.selected=true},setSelectionRange(){},addEventListener(){},removeEventListener(){}};
   kids.push(elt);return elt;
 };
 const label=()=>{};
 const button=(parent,title,icon,fn,text)=>{actions[title]=fn;return make(parent,"button","",text)};
 _BODY_
 openJot({});
 const field=kids.find(k=>k.tag==='textarea');
 return {field,actions,kids,close,closed:()=>closed,dispose(){dead=true;close(false,true)},type(s,{compose=false}={}){
   if(field.readOnly||field.disabled)throw Error('read-only');
   field.value=s;
   return field.oninput({isComposing:compose});
 }};
};
`;
new vm.Script(src+'\n'+testUI.replace('_BODY_',src.slice(pos,end))).runInContext(ctx,{timeout:3000});
const J=ctx.keys.jotKey;
const dummy=()=>{let raw=[{path:'A.md',text:'original'}],drop=false,broken=false;
 const p={failedJots:new WeakMap(),warn(){notices.push("warning")},app:{
    loadLocalStorage(k){if(broken)throw Error('read failed');if(k===J)return structuredClone(raw);return null},
    saveLocalStorage(k,v){if(k!==J)throw Error('unexpected write');if(drop)throw Error('quota');raw=structuredClone(v)}
 }};
 const copied=[],file={path:'A.md'};
 return {file,p,copied,drop:b=>drop=b,broken:b=>broken=b,first:()=>raw[0]?.text,replace:text=>{raw=[{path:file.path,text}]},
   open:(write=async s=>{copied.push(s)})=>ctx.openForTest(p,file,write)};
};
const checks=[];
async function test(name,fn){
 try{ const result=await fn();
   checks.push({case:name,ok:result===true,...(result===true?{}:{actual:result})});
 }catch(e){checks.push({case:name,ok:false,error:String(e.stack).slice(0,200)})}
}
const copy=ui=>ui.actions['复制并收起']();
(async()=>{
 await test('jot/safe-conflict',()=>{
  const x=dummy(),a=x.open(),b=x.open();
  a.type('first pane');b.type('second pane');
  return x.first()==='first pane'&&!b.close()&&!b.closed()&&b.field.value==='second pane';
 });
 await test('jot/copy-after-conflict-must-reopen-current',async()=>{
  const x=dummy(),a=x.open(),b=x.open();
  a.type('first pane');b.type('second pane');
  await copy(b);
  const reopened=x.open();
  return x.copied[0]==='second pane'&&b.closed()&&reopened.field.value==='first pane'&&x.first()==='first pane'||
   {copied:x.copied,closed:b.closed(),local:x.first(),reopened:reopened.field.value,pending:x.p.failedJots.has(x.file)};
 });
 await test('jot/copy-then-open-no-unsolicited-write',async()=>{
  const x=dummy(),a=x.open();
  x.drop(true);a.type('offline idea');await copy(a);x.drop(false);
  const old=x.first();const reopened=x.open();
  return x.copied[0]==='offline idea'&&a.closed()&&x.first()===old&&reopened.field.value===old||
   {copied:x.copied,closed:a.closed(),beforeOpen:old,afterOpen:x.first(),reopened:reopened.field.value};
 });
 await test('jot/copy-failure-keeps-draft',async()=>{
  const x=dummy(),a=x.open(async()=>{throw Error("clipboard unavailable")});
  x.drop(true);a.type('safety');await copy(a);
  return x.first()==='original'&&!a.closed()&&a.field.value==='safety'&&a.field.selected;
 });
 await test('jot/copy-when-input-changes',async()=>{
  let resolve;
  const x=dummy(),a=x.open(()=>new Promise(done=>{resolve=done}));
  x.drop(true);a.type('one');const pending=copy(a);a.type('two');resolve();await pending;
  return !a.closed()&&a.field.value==='two'&&x.p.failedJots.get(x.file)?.text==='two';
 });
 await test('jot/forced-close-recovery',()=>{
  const x=dummy(),a=x.open();x.drop(true);a.type('offline idea');a.dispose();
  x.drop(false);const b=x.open();
  return b.field.value==='offline idea'&&b.close()&&x.first()==='offline idea'&&!x.p.failedJots.has(x.file);
 });
 await test('jot/ime-saves-after-composition',()=>{
  const x=dummy(),a=x.open();a.type('临时拼音',{compose:true});if(x.first()!=='original')return false;
  a.field.value='完整想法';a.field.oncompositionend();return x.first()==='完整想法';
 });
 await test('jot/read-failure-keeps-draft',()=>{
  const x=dummy(),a=x.open();x.drop(true);a.type('offline idea');a.dispose();x.broken(true);
  const b=x.open();return b.field.value==='offline idea'&&b.field.readOnly;
 });
 console.log(JSON.stringify({checks:checks.length,pass:checks.filter(x=>x.ok).length,fail:checks.filter(x=>!x.ok)},null,2));
 process.exitCode=checks.every(x=>x.ok)?0:1;
})();
