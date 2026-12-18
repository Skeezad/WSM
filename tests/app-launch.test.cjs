const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../src/wsm-manager/app.js'),'utf8');
function fixture(api){
 const timers=[],notices=[],cleared=[],state={busy:new Set(),running:new Set()};
 const context=vm.createContext({state,api,AbortSignal,renderApps(){},toast:m=>notices.push(m),Date,
  setInterval(fn,ms){timers.push(fn);return timers.length},clearInterval:id=>cleared.push(id)});
 vm.runInContext(code.slice(code.indexOf('async function openApp('),code.indexOf('// ---------- installing ----------')),context);
 return {state,timers,notices,cleared,open:()=>vm.runInContext('openApp({id:"com.example.App",name:"Fixture"})',context)};
}
test('a rejected launch clears busy feedback without starting a polling loop',async()=>{
 const f=fixture(async()=>({ok:false,error:'Unavailable'}));await f.open();
 assert.equal(f.state.busy.size,0);assert.equal(f.timers.length,0);assert.deepEqual(f.notices,['Unavailable']);
});
test('the first observed guest window clears the spinner without waiting for global refresh',async()=>{
 const f=fixture(async(_path,options)=>options?.method?{ok:true,queued:true}:{state:'dispatched',window_ready:true});
 await f.open();assert.equal(f.state.busy.size,1);await f.timers[0]();
 assert.equal(f.state.busy.size,0);assert.equal(f.state.running.has('Fixture'),true);assert.equal(f.state.windowRevision,1);
});
test('a slow status response cannot start overlapping launch polls',async()=>{
 let finish,calls=0;
 const f=fixture(async(_path,options)=>{
  if(options?.method)return {ok:true};calls++;return await new Promise(resolve=>finish=resolve);
 });
 await f.open();const pending=f.timers[0]();await f.timers[0]();assert.equal(calls,1);
 finish({state:'starting',window_ready:false});await pending;assert.equal(f.state.busy.size,1);
});
test('a worker launch failure is displayed immediately and does not replay the POST',async()=>{
 let posts=0;const f=fixture(async(_path,options)=>{
  if(options?.method){posts++;return {ok:true}}return {state:'failed',error:'The app is missing'};
 });
 await f.open();await f.timers[0]();assert.equal(posts,1);assert.equal(f.state.busy.size,0);assert.deepEqual(f.notices,['The app is missing']);
});
test('double clicking while a launch is queued dispatches one request',async()=>{
 let posts=0;const f=fixture(async()=>{posts++;return {ok:true}});await f.open();await f.open();assert.equal(posts,1);
});
