const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const code = fs.readFileSync(require.resolve("../src/wsm-manager/setup.js"), "utf8");
const plan = { download_bytes: 19700000000, disk_needed_bytes: 59700000000,
  free_bytes: 60000000000, reuse_installer: false, whpx_ready: true };

async function review(data) {
  const elements = {};
  const create = () => ({ children: [], appendChild(el) { this.children.push(el); } });
  const document = { createElement: create, getElementById: id => elements[id] ||= create(),
    hidden: true, body: { classList: { contains: () => false } }, getAnimations: () => [],
    addEventListener() {} };
  const ctx = vm.createContext({ document, location: {}, matchMedia: () => ({}),
    addEventListener() {}, setInterval() {}, AbortSignal,
    fetch: async path => {
      if (path.endsWith("/progress")) return new Promise(() => {});
      if (data instanceof Error) throw data;
      return { json: async () => data };
    } });
  document.getElementById("mbps").value = "20";
  vm.runInContext(code, ctx);
  await vm.runInContext("VIEWS.review()", ctx);
  elements.buttons = elements.pane.children.at(-1).children;
  return elements;
}
test("transfer estimate uses decimal Mbps and rounds up", async () => {
  const ui = await review(plan);
  assert.match(ui.pane.innerHTML, /19\.7 GB/);
  assert.equal(ui.duration.textContent, "≈ 2 h 12 min");
  ui.mbps.value = "100";
  ui.mbps.onchange();
  assert.equal(ui.duration.textContent, "≈ 27 min");
  assert.equal(ui.buttons[0].disabled, false);
});
test("local installer skips transfer estimate", async () => {
  const ui = await review({...plan, reuse_installer:true, download_bytes:0});
  assert.doesNotMatch(ui.pane.innerHTML, /id="mbps"/);
  assert.match(ui.pane.innerHTML, /Nothing/);
});
test("a local Apple package shows Recovery transfer size and keeps local import explicit",async()=>{
  const ui=await review({...plan,local_package:true,download_bytes:960530321});
  assert.match(ui.pane.innerHTML,/Local package \+ Apple Recovery/);
  assert.match(ui.pane.innerHTML,/960\.5 MB/);
  assert.match(ui.pane.innerHTML,/original package stays untouched/i);
  assert.equal(ui.buttons[0].disabled,false);
});
test("a missing selected package blocks install rather than silently switching to a full download",async()=>{
  const ui=await review({...plan,installer_problem:'Package missing'});
  assert.equal(ui.buttons[0].disabled,true);
});
test("invalid or unreachable plan offers retry without install", async () => {
  for (const p of [{}, new Error(), {...plan,download_bytes:0}, {...plan,free_bytes:null}]) {
    const ui = await review(p);
    assert.deepEqual(ui.buttons.map(b => b.textContent), ["Check again","Back"]);
  }
});
test("insufficient space and unavailable WHP block install with retry", async () => {
  for (const change of [{free_bytes:0},{whpx_ready:false}]) {
    const ui = await review({...plan,...change});
    assert.equal(ui.buttons[0].disabled,true);
    assert.equal(ui.buttons[1].textContent,"Check again");
  }
});
test("cancelled folder dialog re-enables button after event dispatch", async () => {
  const ui = await review(plan);
  const event = {currentTarget:ui["choose-storage"]};
  const pending = event.currentTarget.onclick(event);
  event.currentTarget = null;
  await pending;
  assert.equal(ui["choose-storage"].disabled,false);
});
