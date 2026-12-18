import {readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
export function theme(root,read,manifest){
  const rooms=JSON.parse(read("src/rooms.json"));
  const ids=["lantern","cedar","press","snow"];
  assert.deepEqual(Object.keys(rooms),ids);
  const css=read("src/workspace.css");
  const block=(selector,key)=>{
    const r=rooms[key];
    const vars={scheme:r.tone,base:r.base,rail:r.rail,panel:r.panel,ink:r.ink,muted:r.muted,
      accent:r.accent,"accent-ink":r.accentInk,tint:r.tint};
    assert(Object.values(vars).every(v=>/^(?:#[0-9a-f]{6}|dark|light)$/i.test(v)));
    vars.rgb=r.base.slice(1).match(/../g).map(k=>parseInt(k,16)).join(" ");
    return selector+' {\n'+Object.entries(vars).map(([name,val])=>'  --tb-v-'+name+':'+val+';').join('\n')+'\n}\n';
  };
  const palette=ids.map(key=>block('[data-tb-ui=global][data-tb-room='+key+']',key)).join('\n');
  const standalone='body:is(.theme-light,.theme-dark):not([data-tb-ui=global])';
  // The default macOS filesystem ignores case. Keep both packages distinct.
  const folder=join(root,'dist','Typebar-Theme');
  if(!existsSync(folder))mkdirSync(folder);
  assert(lstatSync(folder).isDirectory());
  const write=(name,data)=>{
    const file=join(folder,name);
    assert(!existsSync(file)||lstatSync(file).isFile());
    writeFileSync(file,data);
  };
  write('manifest.json',JSON.stringify({name:"Typebar",version:manifest.version,minAppVersion:manifest.minAppVersion,
    author:manifest.author,authorUrl:manifest.authorUrl},null,2)+'\n');
  write("theme.css",block(standalone+'.theme-light',"snow")+block(standalone+'.theme-dark',"lantern")+
    css.replaceAll("[data-tb-ui=global]",standalone));
  write("LICENSE",readFileSync(join(root,"LICENSE")));
  const logic=read("src/workspace.js").replace("/* room-data */ null",JSON.stringify(rooms,null,2));
  return {css:palette+css,logic};
}
