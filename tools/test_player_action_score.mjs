import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stockActionScore,cartonActionScore,tapActionScore,doorActionScore,torchActionScore,
  barcodeActionScore,mopBodyActionScore,playfulStrikeScore} from '../son-cikis/player-action-score.mjs';
import {remoteStockPose,STOCK_PLACE_CONTACT,STOCK_TAKE_CONTACT} from '../son-cikis/rig-contact.mjs';

test('each stock animation has distinct preparation, exact shared contact and withdrawal',()=>{
  for(const [kind,hit] of [['take-product',STOCK_TAKE_CONTACT],['place-product',STOCK_PLACE_CONTACT]]){
    const a=stockActionScore(kind,0),b=stockActionScore(kind,.28),c=stockActionScore(kind,hit),d=stockActionScore(kind,1);
    assert.equal(a.reach,0);assert.equal(d.reach,0);
    assert.ok(b.reach>0&&b.hover>0);
    assert.equal(c.reach,1);assert.equal(c.hover,0);
    assert.equal(remoteStockPose({type:kind},hit,true).reach,c.reach);
    assert.ok(c.lead>.85);
  }
  assert.ok(stockActionScore('take-product',.48).closure>.80);
  assert.ok(stockActionScore('place-product',.78).closure<.03);
  assert.notDeepEqual(stockActionScore('take-product',.33),stockActionScore('place-product',.33));
});
test('carton waits on floor; leans before lift, settles into an upright hold',()=>{
  assert.equal(cartonActionScore(.42).lift,0);
  assert.equal(cartonActionScore(.42).reach,1);
  assert.ok(cartonActionScore(.42).bend>.98);
  assert.ok(cartonActionScore(.55).tip<0);
  assert.ok(cartonActionScore(.88).tip>0);
  assert.deepEqual(cartonActionScore(1),{bend:0,reach:1,lift:1,brace:0,tip:0});
});
test('index press, threshold grasp, trigger, and torch have stable contact holds',()=>{
  for(const f of [.43,.50,.55])assert.equal(tapActionScore(f,.4,.57).amount,1);
  assert.ok(tapActionScore(.12,.4,.57).prep>.8&&tapActionScore(.73,.4,.57).pull>.9);
  assert.equal(doorActionScore(.22,'home').reach,1);
  assert.equal(doorActionScore(.77,'staff').reach,1);
  assert.equal(doorActionScore(.91,'garage').reach,0);
  assert.ok(doorActionScore(.53,'staff').brace>.95);
  assert.ok(barcodeActionScore(.42).press>.97);
  assert.equal(barcodeActionScore(1).reach,0);
  assert.ok(torchActionScore(.42).lift>.06);
  assert.equal(torchActionScore(.78).draw,1);
  assert.ok(playfulStrikeScore(.413).strike>.99);
  assert.ok(mopBodyActionScore(.24).guide>0&&mopBodyActionScore(.8).guide<0);
});
