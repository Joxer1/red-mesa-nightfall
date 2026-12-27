import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const workflow=readFileSync(new URL('../.github/workflows/deploy.yml',import.meta.url),'utf8');
const source=html.match(/<script id="son-cikis-release-check">([\s\S]*?)<\/script>/)[1];
const A='a'.repeat(40),B='b'.repeat(40);
function harness({stamp=A,remote=A,href='https://example.test/red-mesa-nightfall/son-cikis/?room=abc&v=old#saved',storage=new Map(),network=true,deferred=false}={}){
 const calls=[],nav=[],events={},notice={hidden:true,textContent:''};let time=100000,resolve;
 const document={hidden:false,querySelector:()=>({content:stamp}),getElementById:()=>notice,addEventListener:(k,fn)=>events[k]=fn};
 const window={addEventListener:(k,fn)=>events[k]=fn};
 const location={href,replace:url=>nav.push(url)};
 const sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 const fetch=async(url,opts)=>{calls.push({url,opts});if(!network)throw Error('offline');if(deferred)await new Promise(r=>{resolve=r;});return {ok:true,text:async()=>remote};};
 runInNewContext(source,{document,window,location,sessionStorage,fetch,URL,AbortController,setTimeout,clearTimeout,Date:{now:()=>time}});
 return {window,document,events,notice,calls,nav,storage,finish:()=>resolve?.(),advance:n=>time+=n};
}
const settle=()=>new Promise(r=>setImmediate(r));
test('current launch makes one small no-store marker request, no refresh if already current',async()=>{
 const h=harness();await settle();
 assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/red-mesa-nightfall\/build\.txt\?_check=/);
 assert.equal(h.calls[0].opts.cache,'no-store');assert.equal(h.nav.length,0);
 h.events.pageshow();h.events.focus();h.events.visibilitychange();await settle();assert.equal(h.calls.length,1);
 h.advance(2000);h.events.focus();await settle();assert.equal(h.calls.length,2);assert.equal(h.nav.length,0);
});
test('outdated launch navigates once with exact build and preserves room query/hash',async()=>{
 const h=harness({remote:B});await settle();
 assert.equal(h.nav.length,1);const target=new URL(h.nav[0]);
 assert.equal(target.searchParams.get('v'),B);assert.equal(target.searchParams.get('room'),'abc');assert.equal(target.hash,'#saved');
 h.advance(3000);h.events.focus();await settle();assert.equal(h.nav.length,1);
});
test('active shift or pending room at foreground update is never interrupted',async()=>{
 const h=harness({remote:B,deferred:true});
 h.window.SonCikisUpdate.lockSession();h.finish();await settle();
 assert.equal(h.nav.length,0);assert.equal(h.window.SonCikisUpdate.pending,B);assert.equal(h.notice.hidden,false);
 assert.equal(h.window.SonCikisUpdate.reloadSaved(),true);assert.equal(h.nav.length,1);
 const n=harness({remote:B,deferred:true});
 n.window.SonCikisUpdate.setReloadGuard(()=>false);n.finish();await settle();assert.equal(n.nav.length,0);
});
test('stale cache retries at most twice, invalid or offline results never reload',async()=>{
 const a=harness({remote:B});await settle();
 const b=harness({remote:B,storage:a.storage,href:a.nav[0]});await settle();
 assert.equal(b.nav.length,1);assert.ok(new URL(b.nav[0]).searchParams.has('_refresh'));
 const c=harness({remote:B,storage:a.storage,href:b.nav[0]});await settle();assert.equal(c.nav.length,0);
 const offline=harness({remote:B,network:false});await settle();assert.equal(offline.nav.length,0);
 const invalid=harness({remote:'not a sha'});await settle();assert.equal(invalid.nav.length,0);
 const dev=harness({stamp:'__SON_CIKIS_BUILD__',remote:B});await settle();assert.equal(dev.calls.length,0);
});
test('canvas tracks actual fixed viewport; standalone OS gutter is detected but not overdrawn',()=>{
 const a=html.indexOf('function gameCanvasViewport('),b=html.indexOf('function repairGameViewport(',a);
 const f=runInNewContext(html.slice(a,b)+';({size:gameCanvasViewport,gap:standaloneLandscapeGap})');
 assert.deepEqual({...f.size({width:896,height:414},414,896)},{width:896,height:414});
 assert.deepEqual({...f.size({width:896,height:366},896,414)},{width:896,height:366});
 assert.equal(f.gap({standalone:true,width:896,height:366,screenW:414,screenH:896}),48);
 assert.equal(f.gap({standalone:true,width:896,height:414,screenW:414,screenH:896}),0);
 assert.equal(f.gap({standalone:false,width:896,height:366,screenW:414,screenH:896}),0);
 assert.match(html,/renderer.domElement.style.inset='0'/);assert.match(html,/renderer.domElement.style.height='100%'/);
 assert.match(html,/renderer.setSize\(width,height,false\)/);assert.doesNotMatch(html,/renderer.domElement.style.height=height\+'px'/);
 assert.match(html,/window.addEventListener\('pageshow',repairGameViewport/);
});
test('deployment stamps exactly the root commit into the delivered page, preserves saves',()=>{
 assert.match(workflow,/stamp=Path\("web\/build.txt"\).read_text\(\).strip\(\)/);
 assert.match(workflow,/source.replace\(placeholder,f'<meta name="son-cikis-build" content="\{stamp\}">'\)/);
 assert.match(html,/if\(!window.SonCikisUpdate\?\.reloadSaved\(\)\)window.location.reload\(\)/);
 assert.doesNotMatch(source,/localStorage\.clear|sessionStorage\.clear/);
});
