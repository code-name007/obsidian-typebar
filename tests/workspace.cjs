'use strict';
// Exercise the published bundle without starting Obsidian or reading a vault.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const folder=path.resolve(process.argv[2]||path.join(__dirname,'../dist/typebar'));
const theme=path.join(folder,'../Typebar-Theme');
const read=(directory,key)=>fs.readFileSync(path.join(directory,key),"utf8");
const libs={
 obsidian:{Plugin:class{constructor(app){this.app=app}},Modal:class{},Notice:class{},PluginSettingTab:class{},Platform:{}},
 '@codemirror/view':{ViewPlugin:{fromClass:x=>x},Decoration:{line:x=>x,none:[]},EditorView:class{}},
 '@codemirror/state':{Transaction:class{},MapMode:{TrackDel:1}}
};
const context=vm.createContext({module:{exports:{}},require:k=>{assert(Object.hasOwn(libs,k));return libs[k]},setTimeout,clearTimeout,queueMicrotask},{codeGeneration:{strings:false,wasm:false}});
const audit="Plugin:module.exports,validate,sets,studioRooms,appearance,roomFor,bindWorkspace,displayColors,storageKey,contrast,applyTheme,hasPinnedTheme,studioKey,styleStorage";
new vm.Script(read(folder,'main.js')+'\nglobalThis.api={'+audit+'};').runInContext(context,{timeout:2000});
const {Plugin,validate,sets,studioRooms,appearance,roomFor,bindWorkspace,displayColors,storageKey,contrast,applyTheme,hasPinnedTheme,studioKey,styleStorage}=context.api;
const manifest=JSON.parse(read(folder,'manifest.json'));
const meta=JSON.parse(read(theme,'manifest.json'));
assert.equal(meta.version,manifest.version);
assert.equal(meta.minAppVersion,manifest.minAppVersion);
assert.equal(meta.name,'Typebar');
assert.deepEqual(fs.readdirSync(theme).sort(),["LICENSE","manifest.json","theme.css"]);
const css=read(theme,'theme.css');
assert(!/(?:@import|url\s*\(|javascript:)/i.test(css));
assert(css.includes('.theme-dark')&&css.includes('.theme-light')&&css.includes(':not([data-tb-ui=global])'));
assert(!css.includes('.tb-writing'));
assert.equal(sets.length,17);
assert.equal(new Set(sets.map(s=>s[1])).size,17);
const migrated=validate({paper:'studio0',face:'print',gap:.2,leading:1.95,glassTint:0,lamp:{enabled:true,mode:'down'}},false);
const defaults={mode:"global",room:"auto",glass:"light",pinned:false,still:false};
assert.deepEqual(structuredClone(migrated.appearance),defaults);
for(const a of [null,42,'host',{mode:[],glass:"very",pinned:1,still:"yes"}])
 assert.deepEqual(structuredClone(appearance(a)),defaults);
assert.equal(migrated.glassTint,0);assert.equal(migrated.paper,'studio0');
for(const preset of sets){
 const opt=structuredClone(migrated);
 applyTheme(opt,preset);
 assert.equal(JSON.stringify(opt.lamp),JSON.stringify(migrated.lamp));
 assert(Object.hasOwn(studioRooms,roomFor(opt)));
}
const rooms=Object.entries(studioRooms);
assert.equal(rooms.length,4);
for(const [id,r] of rooms){
 const choice=sets.find(s=>s[1]===r.paper);
 assert.ok(choice);assert.equal(roomFor({paper:r.paper}),id);
 for(const bg of [r.base,r.panel,r.rail]){
  assert(contrast(r.ink,bg)>=7,id+" text");
  assert(contrast(r.muted,bg)>=4.5,id+" muted text");
  assert(contrast(r.accent,bg)>=4.5,id+" accent");
 }
 assert(contrast(r.accentInk,r.accent)>=4.5,id+" button");
}
function createWindow(){
 const cls=()=>{const all=new Set();return {add:v=>all.add(v),remove:v=>all.delete(v),contains:v=>all.has(v)}};
 const props=new Map();
 const style={getPropertyValue:k=>props.get(k)?.v||"",getPropertyPriority:k=>props.get(k)?.p||"",
  setProperty(k,v,p){props.set(k,{v,p})},removeProperty:k=>props.delete(k)};
 const win=Object.assign(new EventTarget(),{AbortController,matchMedia:()=>Object.assign(new EventTarget(),{matches:false})});
 let count=0;
 win.MutationObserver=class{
   observe(){count++;this.live=true}
   disconnect(){if(this.live)count--;this.live=false}
 };
 const body=Object.assign(new EventTarget(),{classList:cls(),dataset:{},closest(){return null}});
 const doc=Object.assign(new EventTarget(),{body,defaultView:win});
 const host={ownerDocument:doc,style,classList:cls(),parentElement:body,matches:q=>q===".app-container",closest(){return host}};
 return {host,doc,body,observers:()=>count};
}
const first=createWindow(),second=createWindow();
const {host,body,doc}=first;
host.style.setProperty("--tb-studio-bg","#aaaaaa","important");
body.dataset.tbRoom="previous";
const a=bindWorkspace(host,()=>{}),b=bindWorkspace(second.host);
const pick=(mode,glass,still=false)=>({...migrated,appearance:{mode,glass,still}});
for(const key of ['light','regular','heavy','off']){
 a.paint(pick("global",key,true));b.paint(pick("global","light"));
 assert.equal(body.dataset.tbUi,"global");assert.equal(body.dataset.tbRoom,"lantern");
 assert.equal(body.dataset.tbGlass,key);assert.equal(body.dataset.tbStill,"");
 assert.equal(second.body.dataset.tbGlass,"light");assert.equal(second.body.dataset.tbStill,undefined);
 assert(host.classList.contains("tb-studio"));
}
doc.defaultView.navigator={hardwareConcurrency:2};body.ownerDocument=doc;
a.paint(pick("global","light"));assert.equal(body.dataset.tbLite,"");
a.paint(pick("global","regular"));assert.equal(body.dataset.tbLite,undefined);
const originalColors=JSON.stringify(migrated.colors);
const palette=['#111111','#eeeeee','#bb9922'];
const probe={nativeColors:new WeakMap([[doc,palette]])};
a.paint(pick("host","regular"));
assert.equal(first.observers(),1);
assert.equal(displayColors(probe,host,pick("host","regular")),palette);
assert.notEqual(displayColors(probe,host,pick("paper","light")),palette);
assert.equal(JSON.stringify(migrated.colors),originalColors);
assert.equal(host.style.getPropertyValue("--tb-studio-bg"),"#aaaaaa");
assert.equal(host.style.getPropertyPriority("--tb-studio-bg"),"important");
a.paint(pick("paper","off"));assert.equal(first.observers(),0);
assert(!host.classList.contains("tb-studio"));assert.equal(body.dataset.tbRoom,undefined);
assert.equal(body.dataset.tbGlass,undefined);assert.equal(second.body.dataset.tbUi,"global");
a.destroy();a.destroy();b.destroy();
assert.deepEqual(body.dataset,{tbRoom:"previous"});assert.deepEqual(second.body.dataset,{});
const store=new Map([[studioKey,true],[styleStorage,[{name:"test"}]],[storageKey,structuredClone(migrated)]]);
const previousSaved=JSON.stringify(store.get(styleStorage));
const workspace={containerEl:host,getLeavesOfType:()=>[],iterateAllLeaves:fn=>fn({containerEl:second.host})};
const p=new Plugin({workspace,loadLocalStorage:k=>structuredClone(store.get(k)??null),
 saveLocalStorage:(k,v)=>store.set(k,structuredClone(v))});
p.pages=new Map();p.mounted=new Set();p.options=migrated;p.savedOptions=structuredClone(migrated);
p.initStudio();p.options.appearance={...defaults,glass:"heavy",pinned:true};p.commit();
assert(p.studio&&hasPinnedTheme(p));p.setStudio(false,false);
assert(!p.studio);assert.equal(body.dataset.tbUi,"global");assert.equal(second.body.dataset.tbUi,"global");
assert.equal(validate(store.get(storageKey),false).appearance.glass,"heavy");
p.options.appearance.pinned=false;p.commit();
assert(!hasPinnedTheme(p));assert.equal(p.uiBindings.size,0);
assert.equal(JSON.stringify(store.get(styleStorage)),previousSaved);
assert.deepEqual(body.dataset,{tbRoom:"previous"});assert.deepEqual(second.body.dataset,{});
const legacy=structuredClone(migrated);delete legacy.appearance;
store.set(styleStorage,[{name:"V1",settings:legacy}]);
assert.equal(p.readStyles()[0].settings.appearance,undefined);
Object.assign(p.options.appearance,{room:"snow",still:true,pinned:true,glass:"regular"});
assert.equal(roomFor(p.options),"snow");
assert.equal(p.saveStyle("Custom",false),"saved");
const personal=p.readStyles()[1].settings;
assert.deepEqual(structuredClone(personal.appearance),{mode:"global",room:"snow",glass:"regular"});
assert.equal(personal.paper,"studio0");assert.equal(personal.face,"print");
assert.equal(appearance({room:"constructor"}).room,"auto");
assert.equal(appearance({room:["snow"]}).room,"auto");
assert.deepEqual(store.get(styleStorage)[0].settings,legacy);
console.log("PASS 4 rooms, 17 presets, palette contrast, scoped windows, persisted controls, observer disposal and clean restoration.");
