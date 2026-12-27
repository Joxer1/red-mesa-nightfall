import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../son-cikis/offline-sw.js',import.meta.url),'utf8');
const context={self:{registration:{scope:'https://example.test/red-mesa-nightfall/son-cikis/'},addEventListener(){}},URL,Response,Headers,Map,Set,Uint8Array,crypto:globalThis.crypto,encodeURIComponent,decodeURIComponent};
const api=runInNewContext(src+';({verifyManifest,pathFor,blobKey,rangeResponse,checkedResponse})',context);
const hash='a'.repeat(64),build='a'.repeat(40);
const make=(path='index.html',sha256=hash,size=10)=>({path,sha256,size});
test('release inventory rejects path traversal, invalid hashes, duplicate assets, and missing game shell',()=>{
 const m=api.verifyManifest({build,files:[make(),make('assets/mesh.glb',hash,4)]});
 assert.equal(m.total,14);assert.equal(m.files.size,2);
 for(const bad of [make('../build.txt'),make('https://evil.test/asset.js'),make('x?query=1'),make('x',hash,-1),make('x','bad',1),make()])assert.equal(api.verifyManifest({build,files:[make(),bad]}),null);
 assert.equal(api.verifyManifest({build,files:[make('x')]}),null);
});
test('cache identity reuses identical content across versions, separates revised bytes and resource paths',()=>{
 assert.equal(api.blobKey(make()),api.blobKey(make()));
 assert.notEqual(api.blobKey(make()),api.blobKey(make('index.html','b'.repeat(64))));
 assert.notEqual(api.blobKey(make()),api.blobKey(make('x.js')));
 assert.equal(api.pathFor('https://example.test/red-mesa-nightfall/son-cikis/assets/a%20b.mp3?v=8'),'assets/a b.mp3');
 assert.equal(api.pathFor('https://example.test/red-mesa-nightfall/build.txt'),null);
 assert.equal(api.pathFor('https://other.test/red-mesa-nightfall/son-cikis/index.html'),null);
});
test('cached audio responds to seek ranges without network or wrong lengths',async()=>{
 const makeResponse=()=>new Response(Uint8Array.from([1,2,3,4,5]),{headers:{'Content-Type':'audio/mpeg','Content-Encoding':'gzip'}});
 const r=await api.rangeResponse(makeResponse(),'bytes=1-3');
 assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 1-3/5');assert.equal(r.headers.get('content-length'),'3');
 assert.equal(r.headers.get('content-encoding'),null);assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[2,3,4]);
 const suffix=await api.rangeResponse(makeResponse(),'bytes=-2');assert.deepEqual([...new Uint8Array(await suffix.arrayBuffer())],[4,5]);
 assert.equal((await api.rangeResponse(makeResponse(),'bytes=8-9')).status,416);
});
test('asset bytes are integrity checked before caching and release pack is generated after publish',async()=>{
 const bytes=new Uint8Array([1,2,3]),expected=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 assert.equal(await api.checkedResponse(new Response(bytes),make('x',expected,3)),true);
 assert.equal(await api.checkedResponse(new Response(bytes),make('x','0'.repeat(64),3)),false);
 const workflow=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
 assert.ok(workflow.indexOf('Package offline Son Cikis assets')>workflow.indexOf('Publish RED MESA SON CIKIS web prototype'));
 assert.match(workflow,/build_son_cikis_offline\.py web\/son-cikis/);
 const app=readFileSync(new URL('../son-cikis/offline-client.js',import.meta.url),'utf8');assert.match(app,/history\.replaceState/);assert.match(app,/navigator\.storage\?\.persist/);
});
