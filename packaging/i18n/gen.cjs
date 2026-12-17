/* Generate localization with Node.js when Python is unavailable. */
const fs = require("node:fs"), path = require("node:path");
const here = __dirname;
const keys = JSON.parse(fs.readFileSync(path.join(here,"keys.json"),"utf8")).slice(0,187);
const zh = JSON.parse(fs.readFileSync(path.join(here,"zh.json"),"utf8"));
const langs = [["en","English"],["zh-CN","简体中文"],["hr","Hrvatski"],["de","Deutsch"],["es","Español"],["fr","Français"],["it","Italiano"],["pt-BR","Português (Brasil)"],["pl","Polski"],["ru","Русский"],["ja","日本語"],["ko","한국어"],["fa","فارسی"]];
const tables = {"zh-CN":keys.map(k=>zh.zh[k])}, dynamic={"zh-CN":zh.zhd};
for(const [code] of langs.slice(2)){
 const t=[],d=[];
 for(const line of fs.readFileSync(path.join(here,code+".txt"),"utf8").trimEnd().split(/\r?\n/)){
   const cut=line.indexOf("|"), key=line.slice(0,cut);
   (key.startsWith("d")?d:t)[Number(key.replace(/^d/,""))]=line.slice(cut+1);
 }
 for(let i=0;i<keys.length;i++) if(typeof t[i]!=="string")throw Error(code+" missing "+i);
 for(let i=0;i<zh.pats.length;i++) if(!d[i]?.includes("$1"))throw Error(code+" missing dynamic "+i);
 tables[code]=t;dynamic[code]=d;
}
const extra={fa:JSON.parse(fs.readFileSync(path.join(here,"fa-extra.json"),"utf8").replace(/^\uFEFF/,""))};
const out='"use strict";\n// Generated from packaging/i18n translation sources.\n(() => {\n'+
 "const LANGS = "+JSON.stringify(langs)+";\nconst KEYS = "+JSON.stringify(keys)+";\n"+
 "const PATTERNS = "+JSON.stringify(zh.pats)+".map(p=>new RegExp(p));\n"+
 "const TABLES = "+JSON.stringify(tables)+";\nconst DYNAMIC = "+JSON.stringify(dynamic)+";\n"+
 "const EXTRA = "+JSON.stringify(extra)+";\n"+fs.readFileSync(path.join(here,"engine.js"),"utf8")+"\n})();\n";
fs.writeFileSync(process.argv[2]||path.join(here,"../../src/wsm-manager/i18n.js"),out);
console.log(langs.length+" languages, "+keys.length+" strings, "+Object.keys(extra.fa).length+" Persian additions");
