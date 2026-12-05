import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
function scriptFunction(name,next){
  const start=page.indexOf('function '+name+'('),end=page.indexOf(next,start);
  assert.ok(start>=0&&end>start,name);
  return runInNewContext('('+page.slice(start,end).trim()+')');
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
  const next=scriptFunction('nextMobileFrame','function nextMobilePixelRatio');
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

test('mobile resolution responds to load, while desktop keeps its render settings',()=>{
  const next=scriptFunction('nextMobilePixelRatio','function updateMobileRenderQuality');
  assert.ok(next(.78,.88,.05)<.78);
  assert.equal(next(.50,.88,.07),.50);
  assert.equal(next(.88,.88,.033),.88);
  assert.equal(next(.78,.88,.036),.78);
  assert.match(page,/renderer\.setPixelRatio\(MOBILE_GPU_MODE\?mobileCurrentPixelRatio:Math\.min\(devicePixelRatio,1\.5\)\)/);
  assert.match(page,/MOBILE_GPU_MODE\?160:220/);
  assert.match(page,/if\(!MOBILE_GPU_MODE\|\|\(gameActive&&mobileLandscape\)\)renderer\.render\(scene,camera\)/);
});

test('phone controls and compact text are scoped and keep accessible touch targets',()=>{
  const style=page.match(/<style id="mobile-game-style">([\s\S]*?)<\/style>/)?.[1];
  assert.ok(style);
  const rules=style.match(/[^\s{}][^{}]*(?=\{)/g).filter(x=>!x.startsWith('@media')&&!x.startsWith('/*'));
  for(const selector of rules)assert.ok(selector.split(',').some(s=>s.includes('.mobile-game')),selector);
  assert.match(style,/mobile-game #mobile-actions button\{[^}]*height:clamp\(44px/);
  assert.match(page,/aria-controls="shift-stats" aria-expanded="false"/);
  assert.match(style,/mobile-game #shift-stats\{display:none/);
  assert.match(style,/mobile-game #shift-hud\.mobile-stats-open #shift-stats\{display:block/);
  const prompt=scriptFunction('useMobilePrompt','function setShiftHudText');
  assert.equal(prompt('[ E ] KASAYI KULLAN'),'KASAYI KULLAN');
  assert.equal(prompt('Pompa hazır'),'Pompa hazır');
});
