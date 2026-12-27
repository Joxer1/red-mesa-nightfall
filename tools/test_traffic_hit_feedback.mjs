import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trafficImpactFrame,IMPACT_MS} from '../son-cikis/traffic-hit-feedback.mjs';
test('contact effect is brief, decays and never shakes reduced-motion players',()=>{
 const first=trafficImpactFrame(0),middle=trafficImpactFrame(180),last=trafficImpactFrame(IMPACT_MS-1);
 assert.ok(first.flash>middle.flash&&middle.flash>last.flash);
 assert.ok(first.ring<middle.ring&&middle.ring<last.ring);
 assert.equal(trafficImpactFrame(180,true).shake,0);
 assert.equal(trafficImpactFrame(180,true).tilt,0);
 assert.equal(trafficImpactFrame(IMPACT_MS),null);
 assert.equal(trafficImpactFrame(-1),null);
 assert.equal(trafficImpactFrame(NaN),null);
});
test('authored sports prop is embedded, low poly, and does not expand on impact',()=>{
 const asset=readFileSync(new URL('../son-cikis/assets/station-scenery/traffic-bat/baseball-bat.glb',import.meta.url));
 assert.equal(asset.toString('utf8',0,4),'glTF');assert.equal(asset.readUInt32LE(8),asset.length);
 const json=JSON.parse(asset.toString('utf8',20,20+asset.readUInt32LE(12)));
 assert.equal(json.accessors[0].count/3,320);assert.equal(json.images[0].mimeType,'image/png');assert.ok(asset.length<50000);
 const src=readFileSync(new URL('../son-cikis/traffic-skid-crash.mjs',import.meta.url),'utf8');
 assert.match(src,/bat\.scale\.setScalar\(1\)/);
 assert.match(src,/batSource\.clone\(true\)/);
});
test('late traffic pose is applied after guest interpolation, so remote held props remain visible',()=>{
 const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const begin=src.indexOf('forecourt?.updateServiceVisual(now);'),late=src.indexOf('forecourt?.lateTrafficPose?.();');
 assert.ok(begin>=0&&late>begin);
 assert.equal(src.match(/forecourt\?\.lateTrafficPose\?\.\(\);/g)?.length,1);
});
