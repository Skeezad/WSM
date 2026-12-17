const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const app = fs.readFileSync(require.resolve("../src/wsm-manager/app.js"),"utf8");

function filter(value, running) {
  function tile(name, active = false, add = false) {
    return {hasAttribute: () => active, classList: {contains: () => add},
      querySelector: () => ({textContent:name}), name};
  }
  const children = [tile("Safari", true), tile("Mail"), tile("Add app", false, true)];
  const ui = {"running-apps": {getAttribute: () => String(running)}, "app-query": {value},
    shelf: {children}, "running-count": {}, "no-match": {}};
  vm.runInNewContext(app.slice(app.indexOf("function filterLibrary()"),app.indexOf("function chooseLibrary(")) +
    "\nfilterLibrary();", {$: id => ui[id]});
  return {names: children.filter(t => !t.hidden).map(t => t.name), count:ui["running-count"].textContent,
    empty:!ui["no-match"].hidden};
}
test("search trims whitespace, ignores case and excludes the add action", () => {
  assert.deepEqual(filter(" SAF ",false).names,["Safari"]);
  assert.equal(filter("add",false).empty,true);
});
test("running count survives filtering and clearing a query restores all tiles", () => {
  assert.deepEqual(filter("mail",true),{names:[],count:1,empty:true});
  assert.deepEqual(filter("",true).names,["Safari"]);
  assert.equal(filter("",false).names.length,3);
});
test("Windows icon contains the seven expected PNG sizes", () => {
  const icon = fs.readFileSync(require.resolve("../assets/brand/wsm.ico"));
  assert.equal(icon.readUInt16LE(4),7);
  [16,24,32,48,64,128,256].forEach((size,i) => {
    const entry = 6 + i*16, offset = icon.readUInt32LE(entry+12);
    assert.equal(icon[entry] || 256,size);
    const bytes = fs.readFileSync(require.resolve("../assets/brand/wsm-"+size+".png"));
    assert.deepEqual(icon.subarray(offset,offset+icon.readUInt32LE(entry+8)),bytes);
  });
});
