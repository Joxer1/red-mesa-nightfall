/* Release-aware, local game cache. Online signaling and root build checks are never cached. */
const META='son-cikis-offline-meta-v1', BLOBS='son-cikis-offline-blobs-v1';
const scope=new URL(self.registration.scope);
const manifestMemory=new Map(),pending=new Map();
const validBuild=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const key=(kind,id)=>new URL('__cache__/'+kind+'/'+encodeURIComponent(id),scope).href;
const formatHash=buffer=>Array.from(new Uint8Array(buffer),x=>x.toString(16).padStart(2,'0')).join('');
function verifyManifest(m){
 if(!validBuild(m?.build)||!Array.isArray(m.files)||m.files.length>3000)return null;
 const files=new Map();
 for(const f of m.files){
  if(typeof f.path!=='string'||f.path.includes('..')||f.path.startsWith('/')||f.path.includes('\\')||f.path.includes('?')||f.path.includes('#')||!Number.isSafeInteger(f.size)||f.size<0||f.size>150000000||! /^[a-f0-9]{64}$/.test(f.sha256)||files.has(f.path))return null;
  const u=new URL(f.path,scope);if(!u.href.startsWith(scope.href)||u.origin!==scope.origin)return null;
  files.set(f.path,f);
 }
 if(!files.has('index.html'))return null;
 return {build:m.build,files,total:[...files.values()].reduce((n,f)=>n+f.size,0)};
}
async function manifestFor(build,{network=false}={}){
 if(!validBuild(build))return null;
 if(manifestMemory.has(build))return manifestMemory.get(build);
 const meta=await caches.open(META);
 const saved=await meta.match(key('manifest',build));
 if(saved){const m=verifyManifest(await saved.json());if(m?.build===build){manifestMemory.set(build,m);return m;}}
 if(!network)return null;
 try{
  const u=new URL('offline-manifest.json',scope);u.searchParams.set('build',build);
  const res=await fetch(u,{cache:'no-store'});if(!res.ok)return null;
  const raw=await res.json(),m=verifyManifest(raw);
  if(m?.build!==build)return null;
  await meta.put(key('manifest',build),new Response(JSON.stringify(raw),{headers:{'content-type':'application/json'}}));
  manifestMemory.set(build,m);return m;
 }catch{return null;}
}
async function stateBuild(name){
 try{const res=await (await caches.open(META)).match(key('state',name));const text=await res?.text();return validBuild(text)?text:null;}catch{return null;}
}
const currentBuild=()=>stateBuild('current');
async function setState(name,build){
 const meta=await caches.open(META);await meta.put(key('state',name),new Response(build));
}
const setCurrent=build=>setState('current',build);
const completeBuild=()=>stateBuild('complete');
async function pruneUnused(m){
 // Never discard files from a release that another active tab is playing.
 if(downloads.size>1)return;
 try{
  const builds=new Set([m.build]);
  for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true})){
   const u=new URL(client.url);if(!u.href.startsWith(scope.href))continue;
   const build=u.searchParams.get('v');if(!validBuild(build))return;
   builds.add(build);
  }
  const keep=new Set();
  for(const build of builds){
   const manifest=await manifestFor(build);if(!manifest)return;
   for(const f of manifest.files.values())keep.add(blobKey(f));
  }
  const cache=await caches.open(BLOBS);
  for(const request of await cache.keys())if(!keep.has(request.url))await cache.delete(request);
 }catch{}
}
const blobKey=f=>key('blob',f.sha256+'-'+f.path);
async function checkedResponse(response,f){
 if(!response.ok||response.status!==200)return false;
 const bytes=await response.clone().arrayBuffer();
 return bytes.byteLength===f.size&&formatHash(await crypto.subtle.digest('SHA-256',bytes))===f.sha256;
}
async function ensureFile(f,requestUrl=null){
 const cache=await caches.open(BLOBS),k=blobKey(f);
 const hit=await cache.match(k);if(hit)return hit;
 let work=pending.get(k);
 if(!work){
  work=(async()=>{
   // Reuse the HTTP cache from the first visit. A stale response cannot enter the app cache.
   let response;
   for(const fresh of [false,true]){
    const u=new URL(fresh?f.path:(requestUrl||f.path),scope);
    if(fresh)u.searchParams.set('_sha',f.sha256);
    try{response=await fetch(u,{cache:fresh?'no-store':'force-cache'});if(await checkedResponse(response,f)){try{await cache.put(k,response.clone());}catch{}return response;}}catch{}
   }
   throw Error('Game asset unavailable: '+f.path);
  })();
  pending.set(k,work);work.finally(()=>pending.delete(k)).catch(()=>{});
 }
 return (await work).clone();
}
function pathFor(url){const u=new URL(url);if(u.origin!==scope.origin||!u.href.startsWith(scope.href))return null;return decodeURIComponent(u.pathname.slice(scope.pathname.length))||'index.html';}
async function clientBuild(event){
 try{const client=await self.clients.get(event.clientId);const v=client&&new URL(client.url).searchParams.get('v');if(validBuild(v))return v;}catch{}
 return currentBuild();
}
async function rangeResponse(response,range){
 if(!range)return response;
 const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m)return response;
 const bytes=await response.arrayBuffer(),len=bytes.byteLength;
 let start=m[1]?Number(m[1]):Math.max(0,len-Number(m[2]||0)),end=m[1]?(m[2]?Math.min(len-1,Number(m[2])):len-1):len-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=len||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+len}});
 const headers=new Headers(response.headers);headers.delete('content-encoding');headers.set('Content-Length',String(end-start+1));headers.set('Content-Range','bytes '+start+'-'+end+'/'+len);headers.set('Accept-Ranges','bytes');
 return new Response(bytes.slice(start,end+1),{status:206,headers});
}
async function navigate(event){
 const target=new URL(event.request.url).searchParams.get('v'),last=await currentBuild(),complete=await completeBuild();
 const wanted=validBuild(target)?target:last;
 async function fallback(){
  for(const build of [complete,last]){
   if(!build)continue;
   const m=await manifestFor(build);if(m)try{return await ensureFile(m.files.get('index.html'));}catch{}
  }
  return null;
 }
 if(wanted){
  const existing=await manifestFor(wanted),m=existing||await manifestFor(wanted,{network:true});
  if(m)try{
   // An installed game updates atomically. Keep the last complete release
   // playable if a new release is interrupted, rather than mixing files.
   if(complete&&complete!==m.build&&wanted!==last){
    const result=await download(m,()=>{});
    if(!result.complete){const old=await fallback();if(old)return old;}
   }
   const response=await ensureFile(m.files.get('index.html'));
   if(wanted===last||!existing||!last)await setCurrent(m.build);
   return response;
  }catch{const old=await fallback();if(old)return old;}
 }
 try{return await fetch(event.request);}catch{
  const old=await fallback();if(old)return old;
  return new Response('<!doctype html><html lang="tr"><meta charset="utf-8"><p>Oyun henüz cihaza kurulmadı. Bir kez internetle açıp indir.</p></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
 }
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 let path;try{path=pathFor(request.url);}catch{return;}
 if(!path||path==='offline-manifest.json'||path==='offline-sw.js'||path.startsWith('__cache__/'))return;
 if(request.mode==='navigate'&&(path==='index.html'||path==='')){event.respondWith(navigate(event));return;}
 event.respondWith((async()=>{
  try{
   const build=await clientBuild(event),m=build&&await manifestFor(build);
   const f=m?.files.get(path);
   if(f)return rangeResponse(await ensureFile(f,request.url),request.headers.get('range'));
  }catch{/* First install or eviction: fall back to network. */}
  return fetch(request);
 })());
});
async function stats(m){
 const cache=await caches.open(BLOBS);let count=0,bytes=0;
 for(const f of m.files.values())if(await cache.match(blobKey(f))){count++;bytes+=f.size;}
 return {type:'stats',build:m.build,count,bytes,total:m.total,length:m.files.size};
}
const downloads=new Map();
async function download(m,report){
 let saved=await stats(m);report(saved);
 const cache=await caches.open(BLOBS),list=[...m.files.values()];let cursor=0,failed=0;
 const worker=async()=>{
  for(;;){const f=list[cursor++];if(!f)return;
   if(await cache.match(blobKey(f)))continue;
   try{await ensureFile(f);if(await cache.match(blobKey(f))){saved.count++;saved.bytes+=f.size;}else failed++;}
   catch{failed++;}
   if(saved.count%8===0||cursor>=list.length)report({...saved,type:'progress',failed});
  }
 };
 await Promise.all(Array.from({length:3},worker));
 const done=await stats(m),result={...done,type:'done',failed,complete:done.count===done.length};
 if(result.complete){await setState('complete',m.build);await setCurrent(m.build);await pruneUnused(m);}
 report(result);return result;
}
self.addEventListener('message',event=>{
 const message=event.data,port=event.ports?.[0];
 if(!port||!validBuild(message?.build)||!['status','download'].includes(message.type))return;
 const report=data=>{try{port.postMessage(data);}catch{}};
 event.waitUntil((async()=>{
  const m=await manifestFor(message.build,{network:true});
  if(!m){report({type:'error',message:'Sürüm listesi alınamadı. İnternet bağlantını kontrol et.'});return;}
  // Store verified HTML before marking this release as usable on a later visit.
  try{await ensureFile(m.files.get('index.html'));if(!(await currentBuild())&&await (await caches.open(BLOBS)).match(blobKey(m.files.get('index.html'))))await setCurrent(m.build);}catch{}
  if(message.type==='status'){report(await stats(m));return;}
  if(downloads.has(m.build)){report({...(await stats(m)),type:'busy'});return;}
  const work=download(m,report);downloads.set(m.build,work);
  try{await work;}finally{downloads.delete(m.build);}
 })().catch(()=>report({type:'error',message:'Cihaz depolamasına erişilemedi.'})));
});
