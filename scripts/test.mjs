import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const built=join(root,"dist","typebar");
const script=readFileSync(join(built,"main.js"),"utf8");
const importNames=[...script.matchAll(/\brequire\("([^"]+)"\)/g)].map(m=>m[1]);
assert.deepEqual([...new Set(importNames)].sort(),["@codemirror/state","@codemirror/view","obsidian"]);
const css=readFileSync(join(built,"styles.css"),"utf8");
assert(!/@import\b|url\(\s*["']?(?!#|data:)[^)]*(?:https?:|file:|\/\/[^.])/i.test(css.replace(/url\(data:[^)]+\)/g,"")),"Unexpected external stylesheet");
for(const match of css.matchAll(/url\(([^)]*)\)/g)){
  assert(/^(?:data:(?:font|image)\/[a-z0-9]+;base64,|#tb-)/.test(match[1]),"Unexpected external resource");
}
function run(args) {
  const result=spawnSync(process.execPath,args,{cwd:root,stdio:"inherit"});
  if (result.error)throw result.error;
  assert.equal(result.status,0, "Failed "+args[0]);
}
run(["--check",join(built,"main.js")]);
for (const name of readdirSync(join(root,"tests")).filter(f=>f.endsWith(".cjs")).sort()) {
  console.log("\n"+name);
  run([join(root,"tests",name),built]);
}
console.log("\nAll offline tests passed.");
