import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SHOP_PICK_CONTACT,SHOP_PICK_DURATION,shelfPickEnvelope,shelfPickupApproachRadii} from '../son-cikis/shop-shelf-pickup.mjs';
import {SHOP_PICK,SHOP_PICK_BONES} from '../son-cikis/assets/station-scenery/shop-pick/motion.mjs';
const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('real Quaternius crouch and table samples survive packaged conversion',()=>{
  assert.deepEqual(Object.keys(SHOP_PICK),['crouchIn','crouchOut','table']);
  assert.equal(SHOP_PICK_BONES.length,22);
  for(const data of Object.values(SHOP_PICK))for(const sample of data.samples)
    assert.ok(sample.length===91&&sample.every(Number.isFinite));
  assert.ok(SHOP_PICK.crouchIn.samples.at(-1)[1]<-3500);
  assert.ok(SHOP_PICK.crouchOut.samples[0][1]<SHOP_PICK.crouchOut.samples.at(-1)[1]);
});
test('both feet are planted at the product handoff, deeper shelves use more crouch',()=>{
  const low=shelfPickEnvelope(SHOP_PICK_CONTACT,.48),high=shelfPickEnvelope(SHOP_PICK_CONTACT,1.30);
  assert.equal(low.stance,1);assert.equal(low.contact,1);
  assert.ok(low.low>high.low);
  assert.equal(shelfPickEnvelope(0,.48).stance,0);
  assert.equal(shelfPickEnvelope(1,.48).stance,0);
  assert.equal(shelfPickEnvelope(1,.48).phase,'crouchOut');
  assert.ok(SHOP_PICK_DURATION>=1000);
});
test('solo/front and queue pick at the same checkpoint and project from a close, valid approach',()=>{
  assert.match(html,/t>=\(taking\?SHOP_PICK_CONTACT:CHECKOUT_CONTACT\)/);
  assert.match(html,/t>=SHOP_PICK_CONTACT&&!shop\.transferred/);
  assert.match(html,/shelfPickupApproachRadii\(near\)/);
  assert.match(html,/front\.x\*dx\+front\.z\*dz<\.67/);
  assert.match(html,/reach=shopperPickupReach\(body,bones,shop\.target,t,shelf\)/);
  assert.doesNotMatch(html,/function crouchCustomerToPackage/);
  assert.ok(shelfPickupApproachRadii().slice(0,3).every(r=>r<.7));
});
