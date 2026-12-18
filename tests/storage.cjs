'use strict';
// Run with node tests/storage.cjs dist/typebar after building.
// No filesystem/network access from the loaded plugin. Storage, Notice and
// timers are isolated, synchronous simulations. Nonzero exit means failed checks.
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const {isDeepStrictEqual:eq}=require('node:util');
const src=fs.readFileSync(path.resolve(process.argv[2]||'dist/typebar','main.js'),'utf8');
const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
const throwOrReject=fn=>{try{return fn()!==true}catch{return true}};
const notes=[];
let testpath='';const cases=[];
const test=(name,fn)=>{
 testpath=name;
 try{
  const more=fn();
  cases.push({case:name,ok:more===true,...(more===true?{}:{actual:more})});
 }catch(e){cases.push({case:name,ok:false,error:String(e.message).slice(0,250)})}
};
class Plug {
 constructor(app){this.app=app}
 addCommand(){}
 addRibbonIcon(){}
 addSettingTab(){}
 register(){}
 registerEvent(){}
 registerEditorExtension(){}
}
const libs={obsidian:{Plugin:Plug,Modal:class{},Scope:class{},MarkdownView:class{},PluginSettingTab:class{},setIcon(){},Platform:{isMobile:false},
  Notice:class{constructor(msg){notes.push([testpath,msg])}}},
 '@codemirror/view':{Decoration:{line:o=>o,set:r=>r,none:[]},ViewPlugin:{fromClass:t=>t},EditorView:class{}},
 '@codemirror/state':{Transaction:{remote:Symbol('remote')},MapMode:{TrackDel:1}}
};
const scope=vm.createContext({module:{},require:k=>{if(!Object.hasOwn(libs,k))throw Error('module denied');return libs[k]},
 setTimeout(){return 1},clearTimeout(){},queueMicrotask:f=>f(),structuredClone,console:{warn(){},error(){},log(){}}},{codeGeneration:{strings:false,wasm:false}});
new vm.Script(src+'\n;globalThis.api={Plugin:module.exports,jotKey,statsKey,styleStorage,storageKey,mateStorage,studioKey,dayKey,recordWriting,writingDay,flushDay,moveJot,writeJot,jotEntries,defaults,captureStyle};').runInContext(scope,{timeout:3000});
const api=scope.api;
const {jotKey:J,styleStorage:S,storageKey:P,mateStorage:M,statsKey:D}=api;
function fake(initial={},opts={}){
 const memory=opts.memory??new Map(Object.entries(copy(initial)));
 const events={},writes=[];
 const app={
  workspace:{on(){}},vault:{on(key,fn){events[key]=fn}},
  loadLocalStorage(key){
   if(opts.readFail===key)throw Error('simulated unreadable');
   return copy(memory.get(key)??null)
  },
  saveLocalStorage(key,v){
   writes.push(key);
   if(opts.quota===key)throw Error('simulated quota');
   if(opts.drop===key)return;
   memory.set(key,copy(v));
  }
 };
 const p=new api.Plugin(app);p.onload();
 return {p,memory,events,writes,get:k=>copy(memory.get(k)),opts};
}
const file='draft.md',style=copy(api.captureStyle(api.defaults(false)));
const a={path:file,text:'draft A'},b={path:'new.md',text:'draft B'};
const old={name:'old',settings:style};
const clock0=new Date(2025,4,21,12).getTime();
const prior={day:api.dayKey(clock0),net:700,ms:31000};
function edit(p,insert,remove='',t=clock0,remote=false,kind="input"){
 api.recordWriting(p,[{docChanged:true,isUserEvent:n=>n===kind,annotation:()=>remote,startState:{doc:{sliceString:()=>remove}},
 changes:{iterChanges:f=>f(0,remove.length,0,insert.length,insert)}}],t);
}
test('jot/basic-and-delete',()=>{
 const {p,get}=fake({[J]:[a,b]});
 return api.writeJot(p,file,'revision',a.text)===true&&api.writeJot(p,file,'','revision')===true&&eq(get(J),[b]);
});
test('jot/stale-window-denied',()=>{
 const {p,get}=fake({[J]:[a,b]});
 return throwOrReject(()=>api.writeJot(p,file,'stale','other'))&&eq(get(J),[a,b]);
});
test('jot/duplicate-path-preserve-both',()=>{
 const list=[a,{path:file,text:'independent copy'},b];
 const {p,get}=fake({[J]:list});
 const denied=throwOrReject(()=>api.writeJot(p,file,'edited',a.text));
 return denied&&eq(get(J),list)||get(J);
});
test('jot/malformed-collection-protected',()=>{
 const list=[a,null,b],{p,get}=fake({[J]:list});
 return throwOrReject(()=>api.writeJot(p,file,'edited',a.text))&&eq(get(J),list);
});
test('jot/silent-drop-not-success',()=>{
 const {p,get}=fake({[J]:[a,b]},{drop:J});
 return throwOrReject(()=>api.writeJot(p,file,'edited',a.text))&&eq(get(J),[a,b]);
});
test('jot/folder-rename-boundaries',()=>{
 const {events,get}=fake({[J]:[{path:'A/1.md',text:'1'},{path:'A/b/2.md',text:'2'},{path:'AA/3.md',text:'3'}]});
 events.rename({path:'B'},'A');
 return eq(get(J).map(x=>x.path),['B/1.md','B/b/2.md','AA/3.md'])||get(J);
});
test('jot/collision-retains-both',()=>{
 const {events,get}=fake({[J]:[a,b]});events.rename({path:b.path},file);
 return eq(get(J),[a,b])||get(J);
});
test('jot/rename-drop-visible',()=>{
 const {events,get}=fake({[J]:[a]},{drop:J}),prior=notes.length;
 events.rename({path:b.path},file);
 return notes.length>prior&&eq(get(J),[a])||{notified:notes.length>prior,stored:get(J)};
});
test('style/success-and-duplicate',()=>{
 const {p,get}=fake({[S]:[old]});const ok=p.saveStyle('next',false)==='saved',saved=get(S);
 p.options.gap=.4;
 return ok&&p.saveStyle('next',false)==='duplicate'&&eq(saved,get(S))&&get(S).length===2;
});
test('style/silent-drop-not-success',()=>{
 const {p,get}=fake({[S]:[old]},{drop:S});const r=p.saveStyle('new',false);
 return r!=='saved'&&eq(get(S),[old])||{status:r,length:get(S).length};
});
test('style/read-failure-protected',()=>{
 const {p,get}=fake({[S]:[old]},{readFail:S});
 return p.saveStyle('new',false)!=='saved'&&eq(get(S),[old]);
});
test('style/quota-failure-protected',()=>{
 const {p,get}=fake({[S]:[old]},{quota:S});
 return p.saveStyle('new',false)!=='saved'&&eq(get(S),[old]);
});
test('style/unknown-container-protected',()=>{
 const catalog={schema:99,items:[old]};const {p,get}=fake({[S]:catalog});const r=p.saveStyle('new',false);
 return r!=='saved'&&eq(get(S),catalog)||{status:r,formatReplaced:!eq(get(S),catalog)};
});
test('style/unknown-fields-and-rows-preserved',()=>{
 const catalog=[{...old,metadata:'future',settings:{...old.settings,newField:'keep'}},null,{name:'x',future:true}];
 const {p,get}=fake({[S]:catalog});const r=p.saveStyle('new',false);
 const now=get(S);
 return eq(now.slice(0,catalog.length),catalog)||{status:r,count:now.length,metadata:now[0]?.metadata??null,field:now[0]?.settings?.newField??null};
});
test('style/normalized-collision-not-coalesced',()=>{
 const catalog=[{...old,name:'á'},{...old,name:'a\u0301',settings:{...old.settings,size:26}}];
 const {p,get}=fake({[S]:catalog});const r=p.saveStyle('new',false);const now=get(S);
 return eq(now.slice(0,catalog.length),catalog)||{status:r,names:now.map(t=>t.name)};
});
test('preferences/unreadable-on-load-no-reset',()=>{
 const before={...style,paper:'folio',size:30,glassTint:86};const {p,get,opts}=fake({[P]:before},{readFail:P});opts.readFail=null;
 p.options.gap=.8;p.commit();
 return get(P).size===30&&get(P).glassTint===86||{size:get(P).size,tint:get(P).glassTint};
});
test('companion/unreadable-on-load-no-reset',()=>{
 const before={on:false,kind:'pug',side:'left',art:'ink',mode:'beside'};const {p,get,opts}=fake({[M]:before},{readFail:M});opts.readFail=null;
 p.mates.on=true;p.commitMates();
 return get(M).kind===before.kind&&get(M).side===before.side||{kind:get(M).kind,side:get(M).side};
});
test('stats/net-and-remote-filter',()=>{
 const {p,get}=fake({[D]:prior});edit(p,'白 纸\n✨','墨');edit(p,'ignored','',clock0+3000,true);edit(p,'书','',clock0+8000);
 api.flushDay(p);return eq(get(D),{...prior,net:703,ms:39000})||get(D);
});
test('stats/read-error-preserves-existing',()=>{
 const {p,get,opts}=fake({[D]:prior},{readFail:D});edit(p,'甲');opts.readFail=null;api.flushDay(p);
 return get(D).net>=prior.net&&get(D).ms>=prior.ms||get(D);
});
test('stats/interleaved-instances-merge-deltas',()=>{
 const x=fake({[D]:prior}),y=fake({},{memory:x.memory});edit(x.p,'甲乙');edit(y.p,'丙');api.flushDay(x.p);api.flushDay(y.p);
 return x.get(D).net===703||x.get(D);
});
test('stats/stale-day-cannot-erase-new-day',()=>{
 const x=fake({[D]:prior}),y=fake({},{memory:x.memory});edit(x.p,'昨日');edit(y.p,'丙','',clock0+86400000);
 api.flushDay(y.p);api.flushDay(x.p);return x.get(D).day===api.dayKey(clock0+86400000)||x.get(D);
});
test('stats/silent-drop-retains-dirty',()=>{
 const {p,get,opts}=fake({[D]:prior},{drop:D});edit(p,'甲');api.flushDay(p);opts.drop=null;api.flushDay(p);
 return get(D).net===prior.net+1||get(D);
});
test('stats/quota-retry',()=>{
 const {p,get,opts}=fake({[D]:prior},{quota:D});edit(p,'甲');api.flushDay(p);opts.quota=null;api.flushDay(p);
 return get(D).net===prior.net+1||get(D);
});
console.log(JSON.stringify({checks:cases.length,pass:cases.filter(x=>x.ok).length,fail:cases.filter(x=>!x.ok)},null,2));
process.exitCode=cases.every(x=>x.ok)?0:1;
