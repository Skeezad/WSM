const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
test('WSM runtime, UI and installer advertise the same version and creator',()=>{
 const read=name=>fs.readFileSync(path.join(root,name),'utf8');
 assert.match(read('src/wsm-runtime/include/wsm/version.hpp'),/#define WSM_VERSION_STRING "1\.0\.0"/);
 assert.match(read('src/wsm-runtime/include/wsm/version.hpp'),/#define WSM_CREATOR "Skeezad"/);
 assert.match(read('CMakeLists.txt'),/project\(WSM VERSION 1\.0\.0/);
 assert.match(read('src/wsm-manager/index.html'),/WSM 1\.0\.0 · Skeezad/);
 assert.match(read('src/wsm-runtime/wsm.rc'),/VALUE "CompanyName", WSM_CREATOR/);
 assert.match(read('packaging/wsm-setup.iss'),/#define MyAppVersion "1\.0\.0"/);
 assert.doesNotMatch(read('src/wsm-runtime/src/wsmd.cpp'),/version\\":\\"0\.1\.0/);
});
