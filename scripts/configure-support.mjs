// Maintainer helper. Supply only the public page URL after payout onboarding.
// This command changes local files only. It does not contact a payment service.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const match=/^https:\/\/(?:www\.)?buymeacoffee\.com\/([a-zA-Z0-9_-]+)\/?$/.exec(process.argv[2]||"");
if (!match || process.argv.length!==3)throw Error("Provide one public Buy Me a Coffee profile URL");
const name=match[1];
const page="https://buymeacoffee.com/"+name;
const manifest=join(root,"manifest.json"),readme=join(root,"README.md"),funding=join(root,".github","FUNDING.yml");
const m=JSON.parse(readFileSync(manifest,"utf8"));
const text=readFileSync(readme,"utf8");
const section=/<!-- support:start -->[\s\S]*?<!-- support:end -->/;
if(!section.test(text))throw Error("Missing README support section");
if(existsSync(funding)&&!/^buy_me_a_coffee: ["']?[A-Za-z0-9_-]+["']?\s*$/.test(readFileSync(funding,"utf8")))throw Error("Review existing FUNDING.yml before editing");
m.fundingUrl=page;
writeFileSync(funding,'buy_me_a_coffee: "'+name+'"\n');
writeFileSync(manifest,JSON.stringify(m,null,2)+"\n");
writeFileSync(readme,text.replace(section,"<!-- support:start -->\n[☕ Buy Me a Coffee]("+page+") · 赞助完全自愿，全部功能免费。\n<!-- support:end -->"));
console.log("Updated the manifest, README and GitHub funding settings locally.");
