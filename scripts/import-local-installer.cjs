"use strict";
// Reuse WSM's existing partial offline image with a locally downloaded Apple package.
// The original template and package are read-only. The output is published only after verification.
const fs=require("node:fs"),crypto=require("node:crypto"),path=require("node:path");
function read(fd,at,n){const b=Buffer.alloc(n);if(fs.readSync(fd,b,0,n,at)!==n)throw Error("Truncated input at "+at);return b;}
function integer(v){const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error("Invalid offset");return n;}
function hfsFile(fd,part,name){
 const vh=read(fd,part+1024,512),block=vh.readUInt32BE(40);
 if(vh.toString("ascii",0,2)!=="H+"||block!==4096)throw Error("Unsupported installer filesystem");
 const catalog=part+vh.readUInt32BE(288)*block,header=read(fd,catalog,512);
 const nodeSize=header.readUInt16BE(32);let leaf=header.readUInt32BE(24);
 if(nodeSize<512||nodeSize>32768)throw Error("Invalid catalog node size");
 for(let steps=0;leaf&&steps<32;steps++){
  const node=read(fd,catalog+leaf*nodeSize,nodeSize),count=node.readUInt16BE(10);
  if(count>nodeSize/4)throw Error("Invalid catalog");
  for(let i=0;i<count;i++){
   const off=node.readUInt16BE(nodeSize-2*(i+1)),keyLength=node.readUInt16BE(off);
   if(keyLength<6||keyLength>516||off+keyLength+2>=nodeSize)continue;
   const letters=node.readUInt16BE(off+6);
   const filename=Buffer.from(node.subarray(off+8,off+8+letters*2)).swap16().toString("utf16le");
   if(filename!==name)continue;
   const record=off+2+keyLength;
   if(node.readUInt16BE(record)!==2)continue;
   const len=integer(node.readBigUInt64BE(record+88)),start=node.readUInt32BE(record+104),blocks=node.readUInt32BE(record+108);
   if(blocks*block<len)throw Error("Fragmented installer is unsupported");
   return {size:len,extents:[{at:part+start*block,len}]};
  }
  leaf=node.readUInt32BE(0);
 }
 throw Error("File not found in installer: "+name);
}
function fatFiles(fd,part){
 const b=read(fd,part,512),bps=b.readUInt16LE(11),spc=b[13],reserved=b.readUInt16LE(14),fats=b[16],fatSectors=b.readUInt32LE(36),root=b.readUInt32LE(44);
 if(bps!==512||!spc||spc>128||!fatSectors||fatSectors>65536)throw Error("Unsupported recovery filesystem");
 const fat=read(fd,part+reserved*bps,fatSectors*bps),data=part+(reserved+fats*fatSectors)*bps,clusterBytes=bps*spc;
 function extents(cluster,size){
  const out=[],seen=new Set();let total=0;
  while(cluster>=2&&cluster<0xffffff8){
   if(seen.has(cluster)||cluster*4+4>fat.length)throw Error("Invalid FAT chain");
   seen.add(cluster);const at=data+(cluster-2)*clusterBytes,len=Math.min(clusterBytes,size-total);
   const last=out.at(-1);if(last&&last.at+last.len===at)last.len+=len;else out.push({at,len});
   total+=len;if(total>=size)return out;
   cluster=fat.readUInt32LE(cluster*4)&0xfffffff;
  }
  if(size!==Infinity&&total<size)throw Error("Truncated recovery file");
  return out;
 }
 function directory(cluster){
  const ranges=extents(cluster,Infinity);if(ranges.reduce((a,e)=>a+e.len,0)>2*1024*1024)throw Error("Recovery directory too large");
  const bytes=Buffer.concat(ranges.map(e=>read(fd,e.at,e.len))),files=[];let long="";
  for(let off=0;off+32<=bytes.length;off+=32){
   const e=bytes.subarray(off,off+32);if(e[0]===0)break;if(e[0]===0xe5){long="";continue;}
   if(e[11]===15){
    const text=Buffer.concat([e.subarray(1,11),e.subarray(14,26),e.subarray(28,32)]).toString("utf16le").replace(/[\0\uffff]/g,"");
    long=text+long;continue;
   }
   const short=e.toString("ascii",0,8).trim()+(e.toString("ascii",8,11).trim()?"."+e.toString("ascii",8,11).trim():"");
   const name=long||short;long="";
   files.push({name,cluster:e.readUInt16LE(20)*65536+e.readUInt16LE(26),size:e.readUInt32LE(28)});
  }return files;
 }
 const folder=directory(root).find(e=>e.name.toLowerCase()==="com.apple.recovery.boot");
 if(!folder)throw Error("Recovery folder missing");
 const files=directory(folder.cluster);
 const file=name=>{const f=files.find(e=>e.name.toLowerCase()===name.toLowerCase());if(!f)throw Error(name+" missing");return {...f,extents:extents(f.cluster,f.size)}};
 return {dmg:file("BaseSystem.dmg"),list:file("BaseSystem.chunklist")};
}
function partitions(fd){
 const h=read(fd,512,512);if(h.toString("ascii",0,8)!=="EFI PART")throw Error("Not a GPT image");
 const at=integer(h.readBigUInt64LE(72))*512,count=h.readUInt32LE(80),stride=h.readUInt32LE(84);
 if(count>4096||stride<128||stride>1024)throw Error("Invalid partition table");
 const table=read(fd,at,count*stride),out=[];
 for(let i=0;i<count;i++){const e=table.subarray(i*stride,(i+1)*stride);if(!e.subarray(0,16).some(x=>x))continue;out.push(integer(e.readBigUInt64LE(32))*512);}
 return out;
}
function listBytes(fd,file){if(file.size>1024*1024)throw Error("Chunklist too large");return Buffer.concat(file.extents.map(e=>read(fd,e.at,e.len)));}
function parseList(b,rsaKey){
 if(b.toString("ascii",0,4)!=="CNKL"||b.readUInt32LE(4)!==36||b[8]!==1||b[9]!==1)throw Error("Invalid Apple chunklist");
 const count=integer(b.readBigUInt64LE(12)),off=integer(b.readBigUInt64LE(20)),sig=integer(b.readBigUInt64LE(28));
 if(off!==36||count>100000||sig!==off+count*36||sig>b.length)throw Error("Invalid chunklist layout");
 const data=b.subarray(0,sig),hash=crypto.createHash("sha256").update(data).digest();
 if(b[10]===2){if(!b.subarray(sig).equals(hash))throw Error("Chunklist digest mismatch");}
 else if(b[10]===1){
  const key=crypto.createPublicKey({key:{kty:"RSA",n:Buffer.from(rsaKey,"hex").toString("base64url"),e:"AQAB"},format:"jwk"});
  if(!crypto.verify("sha256",data,key,Buffer.from(b.subarray(sig)).reverse()))throw Error("Recovery chunklist signature invalid");
 }else throw Error("Unsupported chunklist signature");
 return Array.from({length:count},(_,i)=>({size:b.readUInt32LE(off+i*36),hash:b.subarray(off+i*36+4,off+(i+1)*36)}));
}
function verify(fd,file,chunks,writeFd,onProgress){
 if(chunks.reduce((n,c)=>n+c.size,0)!==file.size)throw Error("File length differs from Apple's chunklist");
 let range=0,inRange=0,done=0,last=-1;const whole=crypto.createHash("sha256");
 for(const chunk of chunks){
  const hash=crypto.createHash("sha256");let left=chunk.size;const pieces=[];
  while(left){
   const e=file.extents[range],take=Math.min(left,e.len-inRange,16*1024*1024);
   const b=read(fd,e.at+inRange,take);hash.update(b);whole.update(b);pieces.push(b);
   left-=take;inRange+=take;if(inRange===e.len){range++;inRange=0;}
  }
  if(!hash.digest().equals(chunk.hash))throw Error("Apple checksum mismatch at byte "+done);
  if(writeFd!==undefined){let position=file.outputAt+done;for(const b of pieces){fs.writeSync(writeFd,b,0,b.length,position);position+=b.length;}}
  done+=chunk.size;const pct=Math.floor(done/file.size*10)*10;
  if(pct!==last){last=pct;if(onProgress)onProgress(pct);}
 }
 return whole.digest("hex");
}
function main(){
 const [template,pkg,output,manifestPath,integrityPath,keyPath]=process.argv.slice(2);
 if(!keyPath)throw Error("Usage: node import-local-installer.cjs TEMPLATE PKG OUTPUT MANIFEST INTEGRITY APPLE_KEY");
 for(const file of [template,pkg,output])if(!path.isAbsolute(file))throw Error("Use absolute paths");
 if(fs.existsSync(output)||fs.existsSync(output+".part"))throw Error("Output already exists");
 const meta=JSON.parse(fs.readFileSync(manifestPath,"utf8").replace(/^\uFEFF/,""));
 if(fs.statSync(pkg).size!==meta.size)throw Error("Package length differs from Apple's catalog");
 const rsaKey=fs.readFileSync(keyPath,"utf8").trim(),input=fs.openSync(template,"r");let dest;
 try{
  const parts=partitions(input),hfs=parts.find(at=>read(input,at+1024,2).toString("ascii")==="H+");
  if(hfs===undefined)throw Error("No HFS+ installer partition");
  const region=hfsFile(input,hfs,"InstallAssistant.pkg");
  if(region.size!==meta.size)throw Error("Cached image belongs to a different macOS installer");
  const fat=parts.find(at=>read(input,at+82,5).toString("ascii")==="FAT32");
  if(fat===undefined)throw Error("No FAT32 recovery partition");
  const recovery=fatFiles(input,fat);
  const recChunks=parseList(listBytes(input,recovery.list),rsaKey);
  console.log("Verifying cached Recovery against Apple's signed chunklist");
  verify(input,recovery.dmg,recChunks);
  const pkgChunks=parseList(fs.readFileSync(integrityPath),rsaKey);
  console.log("Recovery verified. Copying cached image layout");
  fs.copyFileSync(template,output+".part",fs.constants.COPYFILE_EXCL);
  dest=fs.openSync(output+".part","r+");
  const packageFd=fs.openSync(pkg,"r");let sha256;
  try{
   console.log("Verifying and importing the local package");
   sha256=verify(packageFd,{size:meta.size,extents:[{at:0,len:meta.size}],outputAt:region.extents[0].at},pkgChunks,dest,pct=>console.log("Import "+pct+"%"));
  }finally{fs.closeSync(packageFd);}
  fs.fsyncSync(dest);fs.closeSync(dest);dest=undefined;
  fs.renameSync(output+".part",output);
  fs.writeFileSync(output+".import.json",JSON.stringify({version:meta.version,build:meta.build,package_sha256:sha256,apple_chunks_verified:true,recovery_signature_verified:true},null,2));
  console.log("Verified offline installer ready: "+output);
 }finally{fs.closeSync(input);if(dest!==undefined)fs.closeSync(dest);}
}
module.exports={read,partitions,hfsFile,fatFiles,listBytes,parseList,verify};
if(require.main===module){try{main()}catch(e){console.error(e.message);process.exitCode=1}}
