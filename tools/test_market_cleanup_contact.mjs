import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {cartonPickupFrame} from '../son-cikis/market-cleanup-contact.mjs';
test('floor carton does not move until a reach has met it, then lifts while knees extend',()=>{
  for(const t of [0,.2,.32,.39,.42])assert.equal(cartonPickupFrame(t).lift,0);
  assert.equal(cartonPickupFrame(.42).reach,1);
  assert.ok(cartonPickupFrame(.42).bend>.98);
  assert.ok(cartonPickupFrame(.67).lift>0);
  assert.ok(cartonPickupFrame(.67).bend<cartonPickupFrame(.42).bend);
  assert.deepEqual(cartonPickupFrame(1),{bend:0,reach:1,lift:1});
});
test('single shared mop draws from a state packet and scrubs with its real lower vertices on the floor',()=>{
  const s=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(s,/cleanupMopBaseY\(THREE,m.userData.floorSamples,m.position,m.quaternion,stockCartonSupportY\)/);
  assert.match(s,/cleanupMopRoot=makeMarketCleanupTool\('mop',mop\)/);
  assert.match(s,/applyCleanupMopVerb\(peerId,payload.verb\)/);
  assert.match(s,/pose=remote.stockContactFrame;[\s\S]*?plantedRemoteCleanup\(remote,direction,pose.bend\);[\s\S]*?cartonPickupGrip/);
});
