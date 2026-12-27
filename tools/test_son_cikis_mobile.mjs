import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

import {mobilePerformanceMode,mobileFrameBudget,mobileBudgetRatio,stepMobileBudget,desktopGraphicsRatio,graphicsPointBudget} from '../son-cikis/assets/station-scenery/mobile-budget.mjs';

const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
function scriptFunction(name,next,scope={}){
  const start=page.indexOf('function '+name+'('),end=page.indexOf(next,start);
  assert.ok(start>=0&&end>start,name);
  return runInNewContext('('+page.slice(start,end).trim()+')',scope);
}

test('phone styling is selected on Android and iPad but not touch-capable PC',()=>{
  const select=scriptFunction('usePhoneProfile','const coarse=');
  assert.equal(select({agent:'Mozilla Android',touch:5,coarse:true}),true);
  assert.equal(select({agent:'iPhone Safari'}),true);
  assert.equal(select({agent:'Macintosh Safari',platform:'MacIntel',touch:5,coarse:true}),true);
  assert.equal(select({agent:'Mozilla Windows NT 10.0',touch:10,coarse:true,handheldWidth:720}),false);
  assert.equal(select({agent:'Mozilla Macintosh',platform:'MacIntel',touch:0,coarse:false}),false);
});

test('phone frame pacing maintains 30 fps across common high-refresh displays',()=>{
  const next=scriptFunction('nextMobileFrame','function updateMobilePerformanceStatus');
  for(const hz of [60,90,120]){
    const frame={next:NaN,last:NaN,interval:0};
    let frames=0,elapsed=0;
    for(let i=0;i<hz*5;i++){
      const dt=next(i*1000/hz+Math.sin(i)*.22,frame,1000/30);
      if(dt>0){frames++;elapsed+=dt;}
    }
    assert.ok(Math.abs(frames-150)<=1,hz+' Hz: '+frames+' rendered frames in five seconds');
    assert.ok(Math.abs(elapsed-5)<.05,hz+' Hz: simulation must not slow down');
  }
  const state={next:NaN,last:NaN,interval:0};
  next(100,state,1000/30);
  assert.equal(next(104,state,1000/30),0);
  assert.ok(next(200,state,1000/15)>.06);
});

test('four graphics levels preserve mobile limits and manual desktop presets',()=>{
  const ceiling=scriptFunction('mobileResolutionCeiling','const MOBILE_PERFORMANCE_KEY');
  assert.ok(ceiling(844,390,3)>=1.25);
  assert.equal(ceiling(844,390,1),1);
  assert.equal(ceiling(2200,1400,3),1);
  assert.equal(mobilePerformanceMode('invalid'),'auto');
  assert.equal(mobileFrameBudget('auto').fps,60);
  assert.equal(mobileFrameBudget('low').fps,30);
  assert.equal(mobileFrameBudget('high').fps,30);
  let smooth=mobileFrameBudget('low'),quality=mobileFrameBudget('high');
  for(let i=0;i<10;i++){
    const slow={mean:.064,p90:.088,ceiling:1.4};
    smooth=stepMobileBudget(smooth,slow);
    quality=stepMobileBudget(quality,slow);
  }
  assert.equal(smooth.ratio,.72);
  assert.equal(quality.ratio,1);
  assert.equal(mobileBudgetRatio(mobileFrameBudget('high'),1.1),1.1);
  assert.match(page,/renderer\.setPixelRatio\(MOBILE_GPU_MODE\?mobileCurrentPixelRatio:desktopRenderRatio\(\)\)/);
  const renderRatio=(desktopGraphicsMode,softwareGraphics)=>scriptFunction('desktopRenderRatio','function tickDesktopSceneScale(',{
    desktopGraphicsRatio,desktopGraphicsMode,softwareGraphics,devicePixelRatio:1.5
  });
  assert.equal(renderRatio('auto',false)(),1.5);
  assert.equal(renderRatio('auto',true)(),1.5*.82);
  for(const mode of ['low','medium','high'])assert.equal(renderRatio(mode,true)(),desktopGraphicsRatio(mode,1.5));
  assert.match(page,/worldDistanceProfile\(MOBILE_GPU_MODE\)/);
  assert.match(page,/withGasCameraShake\(view,f,draw\)/);
  const gas=readFileSync(new URL('../son-cikis/gas-comedy.mjs',import.meta.url),'utf8');
  assert.match(gas,/finally\{\s*view.position.copy\(p\);view.quaternion.copy\(q\);\s*view.updateWorldMatrix\(true,false\);/);
  assert.match(page,/if\(!MOBILE_GPU_MODE\|\|\(gameActive&&mobileLandscape\)\)\{if\(!renderRescueCamera\(sharedRescue,emergency,delta,timestamp\)&&!showGasCamera\(timestamp,delta\)&&!renderDealerShow\(delta,timestamp\)\)renderGameScene\(normalWalkRenderView\(\),timestamp\)/);
  assert.equal(desktopGraphicsRatio('auto',1.8),1.5);
  assert.equal(desktopGraphicsRatio('high',1),1);
  assert.ok(desktopGraphicsRatio('low',1)<desktopGraphicsRatio('medium',1));
  assert.equal(graphicsPointBudget('low',true),1);
  assert.equal(graphicsPointBudget('high',true),2);
  assert.equal(graphicsPointBudget('auto',false),4);
  assert.match(page,/if\(MOBILE_GPU_MODE\)batchMobileScenery/);
});

test('phone controls and compact text are scoped and keep accessible touch targets',()=>{
  const style=page.match(/<style id="mobile-game-style">([\s\S]*?)<\/style>/)?.[1];
  assert.ok(style);
  const rules=style.match(/[^\s{}][^{}]*(?=\{)/g).filter(x=>!x.startsWith('@media')&&!x.startsWith('/*'));
  for(const selector of rules)assert.ok(selector.split(',').some(s=>s.includes('.mobile-game')),selector);
  assert.match(style,/mobile-game #mobile-actions button\{[^}]*height:clamp\(44px/);
  assert.match(page,/aria-controls="shift-hud-content" aria-expanded="false"/);
  assert.match(page,/#shift-hud\.shift-hud-collapsed #shift-hud-content\{display:none/);
  assert.match(style,/mobile-game #game-hud-dock \.hud-dock-toggle\{min-height:44px/);
  assert.match(style,/mobile-game :is\(#prompt,#red-car-instruments\)\{max-width:48vw;font-size:10px/);
  assert.match(page,/#prompt,#red-car-instruments\{[^}]*pointer-events:none/);
  assert.match(page,/id="menu-control-help"/);
});

test('touch movement falls back correctly when coalesced events are absent or empty',()=>{
  const sample=scriptFunction('mobilePointerSample','function updateMobileLookGesture');
  const native={clientX:7,clientY:4};
  assert.equal(sample(native),native);
  const empty={...native,getCoalescedEvents:()=>[]};
  assert.equal(sample(empty),empty);
  const end={clientX:35,clientY:20};
  assert.equal(sample({...native,getCoalescedEvents:()=>[native,end]}),end);
});

test('camera drag threshold separates a single game-world tap from a swipe',()=>{
  const a=page.indexOf('function mobilePointerSample(');
  const b=page.indexOf('function createMobileLookTracker(',a);
  const {update,tap}=runInNewContext(page.slice(a,b)+';({update:updateMobileLookGesture,tap:isMobileLookTap})');
  const gesture={startX:100,startY:100,lastX:100,lastY:100,startedAt:0,dragging:false};
  assert.equal(update(gesture,{clientX:102,clientY:101}),null);
  assert.ok(tap(gesture,{type:'pointerup',clientX:102,clientY:101},250));
  assert.equal(tap(gesture,{type:'pointercancel',clientX:102,clientY:101},250),false);
  assert.equal(tap(gesture,{type:'pointerup',clientX:102,clientY:101},800),false);
  const delta=update(gesture,{clientX:110,clientY:95,getCoalescedEvents:()=>[]});
  assert.deepEqual({...delta},{dx:10,dy:-5});
  assert.equal(tap(gesture,{type:'pointerup',clientX:100,clientY:100},250),false);
  assert.match(page,/handleCheckoutWorldPointerDown\(event,true\)/);
  assert.match(page,/if\(event.pointerId!==joystickPointerId\)return/);
  assert.match(page,/return event.pointerId===owner\?delta:null/);
});

test('automatic mode switches to stable 30 under sustained overruns and sharpens slowly afterwards',()=>{
  const bad={mean:.030,p90:.044,ceiling:1.6};
  let state=mobileFrameBudget('auto');
  state=stepMobileBudget(state,bad);
  assert.equal(state.fps,60);
  state=stepMobileBudget(state,bad);
  assert.equal(state.fps,30);
  const lower=state.ratio;
  for(let i=0;i<18;i++)state=stepMobileBudget(state,{mean:.0334,p90:.035,ceiling:1.6});
  assert.equal(state.fps,30);
  assert.ok(state.ratio>lower&&state.ratio<=1.3);
  assert.ok(stepMobileBudget(mobileFrameBudget('auto'),{mean:.0167,p90:.059,ceiling:1.6}).ratio<1.10);
});

test('phone monitor hit slop helps small controls without activating pay or order outside their buttons',()=>{
  const hit=scriptFunction('findPhysicalMonitorButton','function touchStaffStockMonitor');
  const inc={x:10,y:50,w:16,h:12,action:'qty'},pay={x:100,y:60,w:20,h:20,action:'pay'};
  assert.equal(hit([inc,pay],7,54,0),undefined);
  assert.equal(hit([inc,pay],7,54,18),inc);
  assert.equal(hit([inc,pay],91,62,18),undefined);
  assert.equal(hit([inc,pay],101,62,18),pay);
  assert.match(page,/mobile-monitor-open #touch-look-area\{width:100vw\}/);
});

test('room and tasks share a dock and stay closed by default on every device',()=>{
  const initial=scriptFunction('initialShiftHudCollapsed','function setShiftHudCollapsed');
  assert.equal(initial(null,true),true);
  assert.equal(initial(null,false),true);
  assert.equal(initial('expanded',true),false);
  assert.equal(initial('collapsed',false),true);
  assert.match(page,/event.code==='KeyH'&&!event.repeat\)\{event.preventDefault\(\);toggleShiftHud\(\)/);
  assert.match(page,/shiftHudToggle.setAttribute\('aria-expanded',String\(!collapsed\)\)/);
  assert.match(page,/netHudToggle.setAttribute\('aria-expanded',String\(!collapsed\)\)/);
  assert.match(page,/aria-controls="net-hud-content" aria-expanded="false"/);
  assert.match(page,/#net-hud\.net-hud-collapsed #net-hud-content\{display:none/);
  assert.match(page,/event.code==='KeyJ'/);
  assert.match(page,/opening&&!MOBILE_GPU_MODE&&controls.isLocked\)controls.unlock\(\)/);
  assert.match(page,/#game-hud-dock\{[^}]*flex-direction:column/);

});

test('look owner hands off to a second held finger without a jump or stray tap',()=>{
  const a=page.indexOf('function mobilePointerSample(');
  const b=page.indexOf('function shouldSuppressGameBrowserUI(',a);
  const makeTracker=runInNewContext(page.slice(a,b)+';createMobileLookTracker');
  const tracker=makeTracker();
  const ev=(pointerId,clientX,clientY,type='pointermove')=>({pointerId,clientX,clientY,type});
  assert.equal(tracker.add(ev(4,130,100,'pointerdown'),10),true);
  assert.equal(tracker.add(ev(7,430,100,'pointerdown'),20),true);
  assert.equal(tracker.owner,4);
  assert.equal(tracker.move(ev(7,520,170)),null);
  assert.deepEqual({...tracker.move(ev(4,145,90))},{dx:15,dy:-10});
  assert.equal(tracker.end(ev(4,145,90,'pointerup'),50),false);
  assert.equal(tracker.owner,7);
  assert.deepEqual({...tracker.move(ev(7,525,164))},{dx:5,dy:-6});
  assert.equal(tracker.end(ev(7,525,164,'pointerup'),60),false);
  assert.equal(tracker.count,0);
  assert.equal(tracker.add(ev(8,100,100,'pointerdown'),100),true);
  assert.equal(tracker.end(ev(8,101,100,'pointerup'),200),true);
  tracker.add(ev(9,100,100,'pointerdown'),210);
  tracker.clear();
  assert.equal(tracker.owner,null);
});

test('browser menus are suppressed on game surfaces while text and menus stay usable',()=>{
  const guard=scriptFunction('shouldSuppressGameBrowserUI','function suppressGameBrowserUI');
  const surface={closest:s=>s.includes('.game-render-surface')?{}:null};
  const input={closest:s=>s.includes('input')?{}:null};
  const menu={closest:s=>s.includes('#start')?{}:null};
  assert.equal(guard(surface,true),true);
  assert.equal(guard(surface,false),false);
  assert.equal(guard({parentElement:surface},true),true);
  assert.equal(guard(input,true),false);
  assert.equal(guard(menu,true),false);
  assert.equal(guard({isContentEditable:true,closest:()=>({})},true),false);
  assert.match(page,/\['contextmenu','selectstart','dragstart'\]/);
  assert.match(page,/-webkit-touch-callout:none/);
  assert.match(page,/element\?\.closest\('#shift-panel,#game-hud-dock'\)\)return/);
});

test('the new menu exposes accessible views, keeps game entry IDs, and binds graphics on phones and desktops',()=>{
  for(const id of ['play','create-room','join-room','character-choice','shift-save-now','shift-save-host','mobile-performance-mode'])
    assert.equal((page.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
  for(const view of ['play','character','save','settings']){
    assert.match(page,new RegExp('id="menu-tab-'+view+'"[^>]*role="tab"[^>]*aria-controls="menu-view-'+view+'"'));
    assert.match(page,new RegExp('id="menu-view-'+view+'"[^>]*role="tabpanel"'));
  }
  assert.match(page,/menu-view-character'\)\?\.hidden/);
  assert.match(page,/>Grafik kalitesi<\/label>/);
  assert.match(page,/localStorage\.setItem\(MOBILE_GPU_MODE\?MOBILE_PERFORMANCE_KEY:DESKTOP_GRAPHICS_KEY,choiceMode\)/);
});
