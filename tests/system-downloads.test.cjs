const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../src/wsm-manager/app.js'),'utf8');
function fixture(api){
 const node={disabled:true,'aria-pressed':'false',setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]}},notices=[];
 const context=vm.createContext({$:()=>node,api,toast:m=>notices.push(m)});
 vm.runInContext(code.slice(code.indexOf('// System-owned downloads'),code.indexOf('// Idle shutdown settings.')),context);
 return {node,notices,refresh:()=>vm.runInContext('refreshSystemDownloads()',context)};
}
test('download preference loads from the service and pause is saved once during double click',async()=>{
 let paused=false,finish,posts=0;
 const f=fixture(async(_path,options)=>{
  if(!options)return {paused};
  posts++;assert.equal(options.body,'pause');
  await new Promise(resolve=>finish=resolve);paused=true;return {ok:true};
 });
 await f.refresh();assert.equal(f.node.disabled,false);
 const pending=f.node.onclick();await f.node.onclick();assert.equal(posts,1);
 finish();await pending;assert.equal(f.node['aria-pressed'],'true');assert.equal(f.node.disabled,false);
});
test('failed resume preserves the saved pause state and displays the error',async()=>{
 const f=fixture(async(_path,options)=>options?{ok:false,error:'Guest unavailable'}:{paused:true});
 await f.refresh();await f.node.onclick();
 assert.equal(f.node['aria-pressed'],'true');assert.deepEqual(f.notices,['Guest unavailable']);
});
test('an old service or failed refresh leaves the unavailable toggle disabled',async()=>{
 for(const api of [async()=>({ok:true}),async()=>{throw new Error('offline')}]){
  const f=fixture(api);await f.refresh();assert.equal(f.node.disabled,true);
 }
});
