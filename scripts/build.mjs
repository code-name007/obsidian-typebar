// No dependency installation, shell commands or remote downloads.
import { theme } from "./theme.mjs";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, lstatSync, existsSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = name => readFileSync(join(root, name), "utf8");
const json = name => JSON.parse(read(name));
const manifest = json("manifest.json");
assert.equal(manifest.id, "typebar");
assert.equal(manifest.version, json("package.json").version);
assert.equal(manifest.minAppVersion, json("versions.json")[manifest.version]);
const mime = { woff2:"font/woff2", otf:"font/otf", ttf:"font/ttf", png:"image/png" };
const assets = json("assets/checksums.json");
const embedded = new Set();
const fonts = new Set();
for (const [path, hash] of Object.entries(assets)) {
  if (!/^assets\/(embedded|fonts)\/[A-Za-z0-9_-]+\.(png|ttf|otf|woff2?)$/.test(path)) throw Error("Invalid asset path");
  const file = join(root, path);
  assert(lstatSync(file).isFile());
  assert.equal(createHash("sha256").update(readFileSync(file)).digest("hex"), hash, path);
  (path.startsWith("assets/fonts/") ? fonts : embedded).add(path);
}
assert.equal(fonts.size,7);
const css = read("src/styles.css").replace(/url\(\.\.\/(assets\/embedded\/[A-Za-z0-9_-]+\.(\w+))\)/g, (_, path, ext) => {
  assert(embedded.delete(path) && mime[ext], path);
  return "url(data:" + mime[ext] + ";base64," + readFileSync(join(root,path)).toString("base64") + ")";
});
assert.equal(embedded.size,0,"Unreferenced embedded asset");
const out = join(root,"dist","typebar");
for (const name of [dirname(out), out, join(out,"fonts")]) {
  if (!existsSync(name)) mkdirSync(name);
  assert(lstatSync(name).isDirectory(),"Not an ordinary directory: " + name);
}
const files = new Map([
  ["src/main.js","main.js"],["manifest.json","manifest.json"],["docs/manual.md","README.md"],
  ["LICENSE","LICENSE"],["FONT-LICENSES.txt","FONT-LICENSES.txt"],
  ...Array.from(fonts, path => [path,path.slice("assets/".length)])
]);
const expected = new Set([...files.values(),"styles.css","fonts"]);
for (const dir of ["","fonts/"]) {
  for(const name of readdirSync(join(out,dir))){
    const file = dir+name;
    assert(expected.has(file),"Unexpected file left in dist/typebar: "+file);
    if(file!=="fonts") assert(lstatSync(join(out,file)).isFile());
  }
}
const ui=theme(root,read,manifest);
writeFileSync(join(out,"styles.css"),css+"\n"+ui.css+"\n"+read("src/appearance.css"));
for (const [src,dst] of files) {
  if(src==="src/main.js"){
    const code=read(src);
    assert.equal(code.split("// @bundle-workspace").length,2);
    writeFileSync(join(out,dst),code.replace("// @bundle-workspace",()=>ui.logic));
  }else if(src==="docs/manual.md")writeFileSync(join(out,dst),read(src).replace("](../LICENSE)","](LICENSE)"));
  else copyFileSync(join(root,src),join(out,dst));
}
console.log("Built Typebar " + manifest.version + " in dist/typebar");
