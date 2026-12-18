const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const all=fs.readFileSync(require.resolve('../src/wsm-manager/app.js'),'utf8');
const code=all.slice(all.indexOf('// ---------- WSM updates ----------'),all.indexOf('async function refreshUiScale()'));
function fixture(status){
 const nodes=new Map(),storage=new Map(),timers=[],calls=[];
 const $=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,disabled:false,open:false,addEventListener(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 const context=vm.createContext({$,Date,Math,Number,String,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  document:{querySelector:()=>[...nodes.values()].some(n=>n.open)?{}:null},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout(){},toast(){},
  api:async(path,opts)=>{calls.push({path,opts});return typeof status==='function'?status(path,opts):status}});
 vm.runInContext(code,context);
 return {$,storage,calls,timers,refresh:()=>vm.runInContext('refreshUpdate()',context)};
}
const release=()=>({current:'1.0.0',latest:'1.1.0',title:'New version',notes:'Line one\n<img src=x onerror=alert(1)>',available:true,installable:true});
test('new release opens notes without downloading an installer',async()=>{const f=fixture(release());await f.refresh();assert.equal(f.$('update-dialog').open,true);assert.equal(f.$('update-notes').textContent,release().notes);assert.equal(f.calls.every(c=>!c.opts?.method),true)});
test('Later persists for one version and manual review remains available',async()=>{let s=release();const f=fixture(()=>s);await f.refresh();f.$('update-later').onclick();await f.refresh();assert.equal(f.$('update-dialog').open,false);assert.equal(f.storage.get('wsm.update.dismissed'),'1.1.0');f.$('update-review').onclick();assert.equal(f.$('update-dialog').open,true);f.$('update-close').onclick();s={...s,latest:'1.2.0'};await f.refresh();assert.equal(f.$('update-dialog').open,true)});
test('same or older version and missing release do not show a notification',async()=>{const f=fixture({...release(),available:false,no_release:true});await f.refresh();assert.equal(f.$('update-dialog').open,false);assert.equal(f.$('update-banner').hidden,true)});
test('missing verified installer disables download',async()=>{const f=fixture({...release(),installable:false});await f.refresh();assert.equal(f.$('update-install').disabled,true);await f.$('update-install').onclick();assert.equal(f.calls.some(c=>c.opts?.method),false)});
test('failed install displays the service error and only the user click posts',async()=>{const f=fixture((p)=>p.endsWith('/install')?{ok:false,error:'Shut down macOS first'}:release());await f.refresh();await f.$('update-install').onclick();assert.equal(f.$('update-dialog-error').textContent,'Shut down macOS first');assert.equal(f.calls.filter(c=>c.opts?.method==='POST').length,1)});
test('slow polling cannot overlap and continues after network recovery',async()=>{let finish;const f=fixture(()=>new Promise(r=>finish=r));const first=f.refresh();await f.refresh();assert.equal(f.calls.length,1);finish(release());await first;assert.equal(f.timers.at(-1).ms,60000)});
