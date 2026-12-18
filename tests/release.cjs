'use strict';
const {readFileSync}=require("node:fs"),assert=require("node:assert/strict"),path=require("node:path"),vm=require("node:vm");
const dir=path.resolve(process.argv[2]||"dist/typebar");
const code=readFileSync(path.join(dir,"main.js"),"utf8");
const manifest=JSON.parse(readFileSync(path.join(dir,"manifest.json"),"utf8"));
const libs={
 obsidian:{Plugin:class{constructor(app){this.app=app}},Notice:class{},PluginSettingTab:class{},Modal:class{},Platform:{isMobile:false}},
 "@codemirror/view":{ViewPlugin:{fromClass:x=>x},Decoration:{line:x=>x,none:[]},EditorView:class{}},
 "@codemirror/state":{Transaction:class{},MapMode:{TrackDel:1}}
};
const scope=vm.createContext({module:{exports:{}},require:k=>{assert(Object.hasOwn(libs,k));return libs[k]},setTimeout,clearTimeout,queueMicrotask},{codeGeneration:{strings:false,wasm:false}});
new vm.Script(code+"\nglobalThis.api={projectInfo,styleStorage,storageKey,jotKey,Plugin:module.exports,validate,moveJot,writeJot,captureStyle,createTypebarAudio};").runInContext(scope,{timeout:2000});
const api=scope.api;
const doc={createElement:tagName=>({tagName,children:[],append(it){this.children.push(it)}})};
function footer(m){
 const root={ownerDocument:doc,querySelector:()=>null,append(bar){this.bar=bar}};
 api.projectInfo(root,{manifest:m});return root.bar.children;
}
const inactive=footer({...manifest,fundingUrl:undefined});
assert.equal(inactive.filter(n=>n.href).length,1);
assert.ok(inactive[2].textContent.includes("暂未开放"));
assert.equal(footer({...manifest,fundingUrl:"https://example.org/unrelated"})[2].href,undefined);
const enabled=footer({...manifest,fundingUrl:"https://buymeacoffee.com/test_only"});
assert.equal(enabled[2].href,"https://buymeacoffee.com/test_only");
assert.equal(enabled[2].rel,"noopener noreferrer");
assert(footer(manifest).every(n=>!n.href||n.href.startsWith("https://")));
const broken=api.validate({paper:["carbon"],latin:{toString:7},face:"unknown",lamp:{color:"not a color"}},false);
assert.equal(broken.latin,"auto");assert.equal(broken.face,"print");
const store=new Map();
const read=k=>structuredClone(store.get(k)??null);
const app={loadLocalStorage:read,saveLocalStorage(k,v){store.set(k,structuredClone(v))}};
const instance=()=>{const p=new api.Plugin(app);p.options=api.validate(null,false);p.mounted=new Set();p.pages=new Map();p.studioHosts=new Set();p.readers=new Map();p.savedOptions=structuredClone(p.options);return p};
const p=instance(),q=instance();
p.options.size=27;p.commit();
q.options.gap=1.05;q.commit();
assert.equal(read(api.storageKey).size,27);assert.equal(read(api.storageKey).gap,1.05);
assert.equal(p.saveStyle(" first ",false),"saved");
const copy=p.readStyles()[0];q.options.size=29;
assert.equal(q.saveStyle("first",true),"saved");
assert.equal(p.saveStyle("first",true,copy),"stale");assert.equal(read(api.styleStorage)[0].settings.size,29);
const future=read(api.styleStorage)[0];
future.extra={a:1};future.settings.future="preserved";future.settings.lamp.newField=15;
store.set(api.styleStorage,[future]);
assert.equal(p.saveStyle("first",true),"saved");
const after=read(api.styleStorage)[0];
assert.equal(after.extra.a,1);assert.equal(after.settings.future,"preserved");assert.equal(after.settings.lamp.newField,15);
store.set(api.styleStorage,[future,future]);
assert.equal(q.saveStyle("first",true),"ambiguous");
assert.equal(read(api.styleStorage).length,2);
const first={path:"first.md",text:"test",metadata:"keep"};
store.set(api.jotKey,[first]);
api.moveJot(p,{path:"next.md"},"first.md");
assert.equal(read(api.jotKey)[0].metadata,"keep");
assert(api.writeJot(p,"next.md","edited","test"));
assert.equal(read(api.jotKey)[0].metadata,"keep");
console.log("PASS support, malformed settings, interleaved preferences, style updates, concurrent edits and metadata");
