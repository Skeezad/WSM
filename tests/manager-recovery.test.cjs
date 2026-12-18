const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = name => fs.readFileSync(require.resolve("../src/wsm-manager/" + name + ".js"), "utf8");
const deferred = () => Promise.withResolvers();

function setup() {
  const elements = {}, timers = [], routes = [], calls = [], screens = [];
  function create() {
    return {children: [], appendChild(el) { this.children.push(el); }, remove() { this.removed = true; },
      style: {}, dataset: {}, setAttribute(k,v) {this[k]=v}, classList: { contains: () => false, toggle() {}, add() {}, remove() {} },
      querySelectorAll: () => [], querySelector: () => null };
  }
  const document = { createElement: create, getElementById: id => elements[id] ||= create(),
    querySelectorAll: () => [], hidden: true, body: create(), getAnimations: () => [], addEventListener() {} };
  const ctx = vm.createContext({ document, location: {}, matchMedia: () => ({matches:true}),
    addEventListener() {}, setInterval() {}, clearTimeout() {}, setTimeout(fn) { timers.push(fn); },
    performance, requestAnimationFrame: fn => fn(0), AbortSignal, AbortController,
    fetch: async (url, opts) => {
      if (!calls.length) { calls.push(url); return new Promise(() => {}); }
      calls.push(url);
      const data = await routes.shift();
      if (data instanceof Error) throw data;
      return {ok:data?.http !== false, json:async () => data};
    }, screens });
  const run = script => vm.runInContext(script, ctx);
  run(source("setup"));
  run('go = async step => screens.push(step); S.accepted = true; S.step = "install"');
  return {run,elements,routes,screens,calls,timers};
}

test("unreadable, rejected and offline begin requests never advance to installation", async () => {
  for (const result of [{}, {ok:false}, {http:false,ok:true}, new Error("offline")]) {
    const h = setup();
    h.routes.push(result);
    await h.run("startInstall()");
    assert.deepEqual(h.screens, []);
    assert.ok(h.elements.pane.children.length || h.elements["setup-error"]?.textContent);
  }
});
test("file progress shows bytes and distinguishes a local import from a network download",async()=>{
  const h=setup();
  h.run('updateInstallDetails({state:"downloading",transfer_label:"Recovery",bytes_done:480000000,bytes_total:960000000,transfer_network:true})');
  assert.equal(h.elements['transfer-percent'].textContent,'50%');
  assert.match(h.elements['transfer-bytes'].textContent,/480 MB \/ 960 MB.*Download/);
  h.run('updateInstallDetails({state:"downloading",transfer_label:"Import",bytes_done:100,bytes_total:1000,transfer_network:false})');
  assert.match(h.elements['transfer-bytes'].textContent,/Local verification/);
  assert.equal(h.elements['transfer-percent'].textContent,'10%');
});
test("a failed setup labels its cached preview as the last frame rather than live",async()=>{
  const h=setup();
  h.run('updateInstallDetails({state:"failed",preview_age_ms:15000})');
  assert.equal(h.elements['recovery-card'].hidden,false);
  assert.equal(h.elements['preview-status'].textContent,'Last frame');
});
test("rapid double submit starts only one installation", async () => {
  const h = setup(), pending = deferred();
  h.routes.push(pending.promise,{ok:true});
  const first = h.run("startInstall()");
  const second = h.run("startInstall()");
  pending.resolve({ok:true});
  await Promise.all([first,second]);
  assert.equal(h.calls.filter(p => p.endsWith("/begin")).length,1);
  assert.deepEqual(h.screens, ["install"]);
});
test("progress survives an outage without resetting percent or repeating POST", async () => {
  const h = setup();
  h.run('document.getElementById("pct").textContent = "43%"');
  h.routes.push(new Error("offline"), {}, {state:"ready",percent:100});
  await h.run("poll()");
  assert.equal(h.elements.pct.textContent,"43%");
  await h.timers.shift()();
  assert.equal(h.elements.pct.textContent,"43%");
  await h.timers.shift()();
  await h.timers.shift()();
  assert.deepEqual(h.screens,["done"]);
  assert.ok(h.calls.every(p => p.endsWith("/progress")));
});
test("failed retry keeps the controls and displays the server error", async () => {
  const h = setup();
  h.routes.push({state:"failed", error:"stopped"}, {ok:false,error:"Storage unavailable"});
  await h.run("poll()");
  const foot = h.elements.pane.children.at(-1);
  await foot.children[0].onclick();
  assert.ok(!foot.removed);
  assert.ok(!foot.children[0].disabled);
  assert.equal(h.elements.err.children.at(-1).textContent,"Storage unavailable");
});

function dashboard(api) {
  const code = source("app");
  const state = {apps:[{id:"saved"}],lastJobSeen:0,running:new Set()};
  const timers = new Set();
  const ctx = vm.createContext({state,api,renderStatus(){},renderApps(){},renderDesktopButton(){},desktopPending:false,desktopRevision:0,toast(){},AbortSignal,
    clearTimeout:fn=>timers.delete(fn),setTimeout:fn=>{timers.add(fn);return fn;}});
  function section(start,end) {
    const i=code.indexOf(start), j=code.indexOf(end,i);
    assert.ok(i>=0 && j>i);
    vm.runInContext(code.slice(i,j),ctx);
  }
  section("// ---------- polling ----------","// The runtime's disk speed");
  section("// Installs can also start","// Drop a Mac app");
  return {ctx,state,timers};
}
test("a stale refresh cannot replace a newer app list", async () => {
  const old = deferred(), replies = [old.promise,[{id:"new"}]];
  const {ctx,state} = dashboard(async () => replies.shift());
  const first = ctx.refreshApps();
  await ctx.refreshApps();
  old.resolve([]);
  await first;
  assert.equal(state.apps[0]?.id,"new");
});
test("bad app list replies preserve the library but a valid empty list clears it",async () => {
  const replies = [new Error(),{ok:false},[]];
  const {ctx,state} = dashboard(async () => {const r=replies.shift(); if(r instanceof Error)throw r; return r;});
  for(let i=0;i<2;i++){await ctx.refreshApps();assert.equal(state.apps[0]?.id,"saved");}
  await ctx.refreshApps();
  assert.equal(state.apps.length,0);
});
test("late install status cannot replace the active job or create two polling loops",async () => {
  const old = deferred(), replies = [old.promise,{job:2,running:true}];
  const {ctx,state,timers} = dashboard(async () => replies.shift());
  const first = ctx.pollInstall();
  await ctx.pollInstall();
  old.resolve({job:1,running:true});
  await first;
  assert.equal(state.install.job,2);
  assert.equal(timers.size,1);
});

test("lost begin reply reconnects to an active job without resubmitting", async () => {
  const h = setup();
  h.routes.push(new Error("lost reply"), {state:"preparing",busy:true});
  await h.run("startInstall()");
  assert.deepEqual(h.screens,["install"]);
  assert.equal(h.calls.filter(url => url.endsWith("/begin")).length,1);
});
test("idle after service restart offers review instead of endless progress", async () => {
  const h = setup();
  h.routes.push({state:"idle",busy:false});
  await h.run("poll()");
  assert.equal(h.timers.length,0);
  await h.elements.pane.children.at(-1).children[0].onclick();
  assert.deepEqual(h.screens,["review"]);
});
test("startup checks actual status even with a stale completion link", async () => {
  const h = setup();
  h.routes.push({state:"idle"},{state:"ready"});
  await h.run('location.hash = "#done"; resumeSetup()');
  await h.run('location.hash = ""; resumeSetup()');
  assert.deepEqual(h.screens,["welcome","done"]);
});
test("slow runtime checks finish even if another timer fires", async () => {
  const pending = deferred();
  const replies = [pending.promise, {vm_exists:true}, [{title:"Mail"}]];
  let calls = 0;
  const {ctx,state} = dashboard(async () => {calls++;return replies.shift();});
  const first = ctx.refreshRuntime();
  const second = ctx.refreshRuntime();
  pending.resolve({state:"ready"});
  await Promise.all([first,second]);
  assert.equal(calls,3);
  assert.equal(state.runtime,"ready");
  assert.ok(state.running.has("Mail"));
  await ctx.refreshRuntime();
  assert.equal(state.runtime,"unknown");
  assert.equal(state.running.size,0);
  assert.equal(state.setup,null);
});
test("a reused job number after a service restart still completes", async () => {
  const {ctx,state} = dashboard(async path => path === "/api/apps" ? [] :
    {job:1,running:false,done:true,ok:false,error:"Cancelled"});
  state.lastJobSeen = 1;
  state.install = {job:1,running:true};
  await ctx.pollInstall();
  assert.equal(state.install,null);
});
test("static check: native removal delegates only to the stopped WSM runtime", () => {
  const cpp = fs.readFileSync(require.resolve("../src/wsm-runtime/src/wsmd.cpp"),"utf8");
  const block = cpp.split('path == "/api/provision/delete"')[1].split('} else if (method ==')[0];
  assert.doesNotMatch(block,/powershell|taskkill|Stop-Process|Remove-Item|remove_all/i);
  assert.match(block,/RtState::Off/);
  assert.match(block,/provisioner\.busy\(\)/);
  assert.match(block,/reims-ctl\.exe.*delete wsm-default --yes/);
});
test("an older status response cannot undo a desktop mode change",async()=>{
  const pending=deferred();
  const replies=[pending.promise,{vm_exists:true},[]];
  const {ctx,state}=dashboard(async()=>replies.shift());
  state.desktopOpen=true;
  const request=ctx.refreshRuntime();
  ctx.desktopRevision=1;
  pending.resolve({state:"ready",desktop_visible:false,desktop_frame_ready:false});
  await request;
  assert.equal(state.desktopOpen,true);
});
test("an error screen follows an installation resumed by another window without another POST",async()=>{
 const h=setup();
 h.routes.push({state:"failed",error:"Terminal unavailable"},{state:"copying",percent:50,title:"Copying the installer"});
 await h.run("poll()");
 const recoveryFoot=h.elements.pane.children.at(-1);
 assert.equal(h.timers.length,1);
 await h.timers.shift()();
 assert.equal(recoveryFoot.removed,true);
 assert.equal(h.elements.eta.textContent,"Copying the installer");
 assert.ok(h.calls.every(path=>path.endsWith("/progress")));
});
test("polling a stable setup error keeps one set of retry controls",async()=>{
 const h=setup();
 h.routes.push({state:"failed",error:"stopped"},{state:"failed",error:"stopped"});
 await h.run("poll()");
 const count=h.elements.pane.children.length;
 await h.timers.shift()();
 assert.equal(h.elements.pane.children.length,count);
});
