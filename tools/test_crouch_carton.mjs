import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const s=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const lift=runInNewContext('('+s.match(/function remoteCartonHeight\(crouch,lower\)\{[\s\S]*?\n\}/)[0]+')');
test('remote box follows the crouch blend and keeps a floor clearance during set-down',()=>{
  assert.equal(lift(0,0),1.02);
  assert.ok(Math.abs(lift(1,0)-.66)<1e-6);
  for(let i=0;i<=10;i++)assert.ok(lift(i/10,1)>=.19);
  assert.ok(lift(.4,0)<lift(.2,0));
});
test('first-person and remote carry both use actual carton grip frames, not fixed wrist offsets',()=>{
  assert.match(s,/updateFirstPersonCartonPose\(crate,hands,crateT,brace\)/);
  assert.match(s,/camera\.worldToLocal\(cartonContactGrip\(crate,-1\)\)/);
  assert.match(s,/setRemoteContactArm\(remote,'left',cartonContactGrip\(carton,-1\)/);
});

test('remote arms re-establish carton and shelf contact after grounding',()=>{
  const normalPose=s.slice(s.indexOf('      applyRemotePlayerPose(remote);'),s.indexOf('      applyRemoteCheckoutScannerPose(remote);',s.indexOf('      applyRemotePlayerPose(remote);')));
  assert.match(normalPose,/updateRemoteFootwearGrounding\(remote\);[\s\S]*?applyRemoteStockContact\(remote,delta\);\s*updateRemoteHeldPropTransforms\(remote\);/);
});
