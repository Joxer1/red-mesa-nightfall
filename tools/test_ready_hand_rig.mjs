import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {READY_HANDS_URL} from '../son-cikis/ready-hand-rig.mjs';
import {firstPersonHandData,flashlightSwitchContact} from '../son-cikis/first-person-hand.mjs';
import {scannerTriggerContact} from '../son-cikis/checkout-scanner.js';

test('authored hand asset is unchanged CC0 with fifteen skin joints on each side',()=>{
  const file=readFileSync(new URL(READY_HANDS_URL));
  assert.equal(file.readUInt32LE(0),0x46546c67);
  assert.equal(createHash('sha256').update(file).digest('hex'),'580efbb0852bf0b41f82dd3e17eafec86b3d2a48f4a7acaa7e64d60e850f565d');
  const gltf=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
  const prim=gltf.meshes[0].primitives[0];
  assert.ok(gltf.accessors[prim.indices].count/3<=1250);
  for(const suffix of ['r','l'])for(const digit of ['index','middle','ring','pinky','thumb'])
    for(let i=1;i<=3;i++){
      const bone=gltf.nodes.findIndex(node=>node.name==='finger_'+digit+i+'.'+suffix);
      assert.ok(gltf.skins[0].joints.includes(bone));
    }
  assert.match(readFileSync(new URL('./LICENSE.txt',READY_HANDS_URL),'utf8'),/CC0 1\.0 Universal/);
});
test('retarget guides preserve flashlight switch and barcode trigger, with no extra digit motion',()=>{
  const end=(p)=>p.at(-1).slice(0,3);
  const s0=firstPersonHandData('right','scanner',0).paths,s1=firstPersonHandData('right','scanner',1).paths;
  assert.deepEqual(s0.slice(2),s1.slice(2));
  for(const [p,g] of [[0,s0],[1,s1]]){
    const c=scannerTriggerContact(p);
    assert.ok(Math.hypot(...end(g[1]).map((n,i)=>n-c[i]))<.006);
  }
  const f0=firstPersonHandData('left','flashlight',0).paths,f1=firstPersonHandData('left','flashlight',1).paths;
  assert.deepEqual(f0.slice(0,5),f1.slice(0,5));
  const click=flashlightSwitchContact(),thumbPad=f0[5].at(-2);
  assert.ok(Math.hypot(...click.map((n,i)=>n-thumbPad[i]))<.009);
});
