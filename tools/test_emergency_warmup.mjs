import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src=readFileSync(new URL('../son-cikis/flashlight-emergency.mjs',import.meta.url),'utf8');
const index=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('emergency and arrival flashes stay out of the global shader-light state',()=>{
  assert.doesNotMatch(src,/new\s+THREE\.(?:PointLight|SpotLight|DirectionalLight)/);
  assert.match(src,/new THREE\.Sprite\(new THREE\.SpriteMaterial/);
  assert.match(src,/van\.userData\.beacon\.material\.opacity/);
  assert.match(src,/flash\.material\.opacity/);
});
test('emergency vehicle, two medics, prop and sounds warm before the incident',()=>{
  assert.match(index,/warmVisual:warmVehicleVisual,scheduleWarmup:scheduleArrivalWarmup/);
  for(const object of ['van','prop','flash','actor'])assert.ok(src.includes(`warmVisual(${object})`));
  assert.match(src,/scheduleWarmup\(\(\)=>\{ensureMedics\(\);prepareAudio\(\);\}\)/);
  assert.match(src,/sounds\.set\(name,sound\);sound\.load\?\.\(\)/);
});
