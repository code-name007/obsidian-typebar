'use strict';
// Exercise the real synthesis and teardown code without a speaker or microphone.
const {readFileSync}=require("node:fs"),vm=require("node:vm"),path=require("node:path"),assert=require("node:assert/strict");
const js=readFileSync(path.join(process.argv[2]||"dist/typebar","main.js"),"utf8");
const code=js.slice(js.indexOf("function createTypebarAudio("),js.indexOf("function readLampAnchor("));
const make=vm.runInNewContext(code+"\ncreateTypebarAudio;",{setTimeout,clearTimeout},{timeout:2000});
let contextCount=0,live=0,errors=0,peak=0;
class Context{
 constructor(){this.state="running";this.currentTime=0;this.destination={};contextCount++}
 createGain(){return {gain:{value:0,setTargetAtTime(v){assert(Number.isFinite(v))}},connect(){},disconnect(){}}}
 createBuffer(n,length,rate){
  assert(n>0&&rate>0);const arrays=Array.from({length:n},()=>new Float32Array(length));
  return {arrays,getChannelData:c=>arrays[c]};
 }
 createBufferSource(){
  let started=false;
  return {
   connect(){},disconnect(){},
   start(){
    for(const data of this.buffer.arrays)for(let i=0;i<data.length;i+=31){
     assert(Number.isFinite(data[i]));peak=Math.max(peak,Math.abs(data[i]));
    }
    live++;started=true;
   },
   stop(){if(started){started=false;live--;this.onended?.()}}
  };
 }
 async suspend(){this.state="suspended"}
 async resume(){this.state="running"}
 async close(){this.state="closed";contextCount--}
}
(async()=>{
 const fail=()=>errors++;
 const a=make({AudioContext:Context},fail);
 await a.set("off",false,30);assert.equal(contextCount,0);
 for(const scene of ["rain","fire","train","clock"]){
  assert(await a.set(scene,true,21));assert.equal(contextCount,1);
  assert(live>=1);assert(await a.suspend());assert(!a.hit(false));assert(await a.resume());
 }
 assert(a.hit(true));assert(!a.hit(false));
 assert(await a.set("off",false,0));assert.equal(contextCount,0);assert.equal(live,0);
 a.destroy();assert.equal(errors,0);assert(peak>0);
 const blocked=make({},fail);assert.equal(await blocked.set("off",true,21),false);
 assert.equal(errors,1);blocked.destroy();
 class Paused extends Context{constructor(){super();this.state='suspended'}resume(){return new Promise(()=>{})}}
 const pending=make({AudioContext:Paused},fail);
 const start=pending.set("off",true,5);pending.destroy();assert.equal(await start,false);
 assert.equal(contextCount,0);assert.equal(live,0);assert.equal(errors,1);
 console.log("PASS audio scenes, pause, rate limit, teardown, unsupported and pending audio");
})().catch(e=>{console.error(e);process.exitCode=1});
