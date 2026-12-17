const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
function localization(saved="",languages=["en"]){
 const values=new Map(saved?[["wsm.locale",saved]]:[]);
 const context={document:{documentElement:{},body:null,addEventListener(){},querySelectorAll(){return[]}},
 navigator:{languages},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
 MutationObserver:class{observe(){}},console};
 let code=fs.readFileSync(require.resolve("../src/wsm-manager/i18n.js"),"utf8");
 code=code.replace("setLocale(selectLocale());","globalThis.i18n={setLocale,translate}; setLocale(selectLocale());");
 vm.runInNewContext(code,context);
 return context;
}
test("Persian is detected from fa-IR and switching language updates direction and storage",()=>{
 const c=localization("",["fa-IR"]);
 assert.equal(c.document.documentElement.lang,"fa");
 assert.equal(c.document.documentElement.dir,"rtl");
 assert.equal(c.i18n.translate("All apps"),"همهٔ برنامه‌ها");
 c.i18n.setLocale("en");
 assert.equal(c.document.documentElement.dir,"ltr");
 assert.equal(c.i18n.translate("All apps"),"All apps");
 c.i18n.setLocale("fa");
 assert.equal(c.localStorage.getItem("wsm.locale"),"fa");
});
test("Saved Persian choice takes priority and dynamic statuses retain values",()=>{
 const c=localization("fa",["en"]);
 assert.equal(c.document.documentElement.dir,"rtl");
 assert.equal(c.i18n.translate("Ready · 3 open"),"آماده · 3 برنامه باز");
 assert.equal(c.i18n.translate("38 apps"),"38 برنامه");
 assert.equal(c.i18n.translate("≈ 2 h 12 min"),"≈ 2 ساعت 12 دقیقه");
 c.i18n.setLocale("de");
 assert.equal(c.document.documentElement.dir,"ltr");
 assert.equal(c.i18n.translate("Settings"),"Einstellungen");
});
