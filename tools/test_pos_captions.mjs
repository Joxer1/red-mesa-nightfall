import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {checkoutScreenDistance} from '../son-cikis/monitor-touch.mjs';
const load=path=>readFileSync(new URL('../son-cikis/'+path,import.meta.url),'utf8');
test('the physical POS leaves room above the price and payment surfaces for captions on short and tall screens',()=>{
  for(const height of [235,320,390,430,720,1080]){
    const tan=Math.tan(49*Math.PI/360);
    const distance=checkoutScreenDistance(1.07,.78,1.9,49,height);
    assert.ok(height*(1-.78/(2*tan*distance))/2>=54-1e-6);
    assert.ok(distance>=checkoutScreenDistance(1.07,.78,1.9,49));
  }
});
test('game subtitles dock only in the checkout view and never supply the pointer target',()=>{
  const page=load('index.html'),css=load('assets/station-scenery/pos-captions.css');
  assert.match(page,/pos-captions\.css\?v=1/);
  assert.match(page,/function enterPhysicalPosZoom[^]*?classList\.add\('pos-caption-dock'\)/);
  assert.match(page,/function exitPhysicalPosZoom[^]*?classList\.remove\('pos-caption-dock'\)/);
  assert.match(page,/checkoutScreenDistance\(size.width,size.height,camera.aspect,fov,height\)/);
  assert.match(css,/:root\.pos-caption-dock #npc-dialogue-caption:not\(\[hidden\]\)/);
  assert.match(css,/pointer-events:\s*none !important/);
});
