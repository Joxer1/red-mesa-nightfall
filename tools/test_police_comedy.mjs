import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {COMIC_ARREST_MS,COMIC_CUFF_MS,comicBeat,roadsideConeProgress} from '../son-cikis/police-comedy.mjs';
const game=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('officer peeks and bounces just after the door opens, then returns to neutral',()=>{
  assert.equal(comicBeat('exiting-car',0).bounce,0);
  assert.equal(comicBeat('exiting-car',420).cue,'HOP!');
  assert.ok(comicBeat('exiting-car',420).bounce>.1);
  assert.ok(comicBeat('exiting-car',900).bounce<.001);
});
test('comic cuff click is in the arrest time window and does not change pursuit rules',()=>{
  assert.equal(comicBeat('arresting',COMIC_CUFF_MS-1).cue,'');
  assert.equal(comicBeat('arresting',COMIC_CUFF_MS).cue,'TIK!');
  assert.equal(comicBeat('escorted',600).cue,'BUYUR :)');
  assert.equal(comicBeat('arresting',COMIC_ARREST_MS).cue,'');
  assert.match(game,/npc\.hits>=THEFT_HITS/);
});
test('open-license cones are cosmetic, only pop in beside a stationary patrol car',()=>{
  assert.equal(roadsideConeProgress('incoming',500),0);
  assert.equal(roadsideConeProgress('officer-exit',0),0);
  assert.equal(roadsideConeProgress('parked',500),1);
  assert.equal(roadsideConeProgress('departing',500),0);
  assert.equal(roadsideConeProgress('boarding',500),0);
  const path=new URL('../son-cikis/assets/police-open/kenney-cone.glb',import.meta.url);
  assert.equal(readFileSync(path).subarray(0,4).toString(),'glTF');
});
function gltfHeader(file) {
  const buf=readFileSync(new URL('../son-cikis/assets/police-open/'+file,import.meta.url));
  assert.equal(buf.subarray(0,4).toString(),'glTF');
  return JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)).toString());
}
test('open assets ship with rig data and primary license attribution',()=>{
  const officer=gltfHeader('jtoastie-officer.glb'),cuffs=gltfHeader('cc0-handcuffs.glb');
  assert.ok(officer.animations.some(clip=>clip.name.toLowerCase().includes('walk')));
  assert.ok(officer.nodes.some(node=>node.name==='Hand.L'));
  assert.equal(cuffs.meshes.length,2);
  assert.equal(readFileSync(new URL('../son-cikis/assets/police-open/Textures/colormap.png',import.meta.url)).readUInt32BE(),0x89504e47);
  const credits=readFileSync(new URL('../son-cikis/assets/police-open/CREDITS.txt',import.meta.url),'utf8');
  for(const token of ['J-Toastie','creativecommons.org/licenses/by/3.0','3DAssets.dev','publicdomain/zero/1.0','Kenney'])assert.ok(credits.includes(token));
});

test('the three CC0 movements pack normalized full-rig keys and a floor-to-standing recovery',async()=>{
  const {ARREST_BONES:b,ARREST_MOTIONS:m}=await import('../son-cikis/assets/police-open/staged-arrest-data.mjs');
  assert.ok(['hips','leftleg','rightfoot','lefthand','head'].every(n=>b.includes(n)));
  for(const frames of Object.values(m))for(const f of frames){
    assert.equal(f.length,3+b.length*4);
    for(let i=3;i<f.length;i+=4)assert.ok(Math.abs(Math.hypot(...f.slice(i,i+4))-10000)<3);
  }
  assert.ok(m.fall.at(-1)[1]<-7000);
  assert.ok(m.rise[0][1]<-7000&&m.rise.at(-1)[1]>-1500);
  assert.ok(Math.min(...m.reach.map(f=>f[1]))<-4000);
  assert.match(game,/applyStagedBodyMotion/);
  assert.doesNotMatch(game,/tilt\)\*1\.46/);
  assert.match(game,/shiftSceneJointY\(copBones\.spine1,-.*bend\)/);
  const credits=readFileSync(new URL('../son-cikis/assets/police-open/STAGED-ARREST-CREDITS.txt',import.meta.url),'utf8');
  assert.match(credits,/Quaternius[\s\S]*CC0[\s\S]*Hit_Knockback/);
});
