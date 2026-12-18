const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const code=fs.readFileSync(require.resolve("../src/wsm-manager/app.js"),"utf8");
function dashboard(api){
 const nodes={},notices=[],state={runtime:"ready",setup:null,desktopOpen:false,desktopFrame:false};
 const $=id=>nodes[id]??(nodes[id]={setAttribute(k,v){this[k]=v}});
 const context=vm.createContext({state,$,api,AbortSignal,desktopPending:false,desktopRevision:0,location:{},refreshRuntime(){},toast:m=>notices.push(m)});
 vm.runInContext(code.slice(code.indexOf("// Full desktop and separate"),code.indexOf("// Library navigation.")),context);
 return {nodes,notices,state,run:()=>vm.runInContext("toggleDesktop()",context),context};
}
test("desktop open and hide use one session and update the presentation controls",async()=>{
 const paths=[],h=dashboard(async path=>{paths.push(path);return {ok:true,visible:path.endsWith("/show")}});
 await h.run();
 assert.equal(h.state.desktopOpen,true);
 assert.equal(h.nodes["open-desktop"]["aria-pressed"],"true");
 assert.equal(h.nodes["desktop-button-label"].textContent,"Back to app windows");
 await h.run();
 assert.equal(h.state.desktopOpen,false);
 assert.deepEqual(paths,["/api/desktop/show","/api/desktop/hide"]);
});
test("double clicks do not open duplicate viewers and a service error allows retry",async()=>{
 let finish,calls=0;
 const pending=new Promise(resolve=>finish=resolve),h=dashboard(async()=>{calls++;return pending});
 const first=h.run();
 await h.run();
 assert.equal(calls,1);
 assert.equal(h.nodes["open-desktop"].disabled,true);
 finish({ok:false,error:"The desktop viewer is unavailable."});
 await first;
 assert.equal(h.state.desktopOpen,false);
 assert.equal(h.nodes["open-desktop"].disabled,false);
 assert.deepEqual(h.notices,["The desktop viewer is unavailable."]);
});
test("desktop action takes an uninstalled runtime to setup without starting a VM",async()=>{
 let calls=0;const h=dashboard(async()=>calls++);
 h.state.runtime="not_installed";
 await h.run();
 assert.equal(h.context.location.href,"/setup");
 assert.equal(calls,0);
});
