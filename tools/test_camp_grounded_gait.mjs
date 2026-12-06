import test from 'node:test';
import assert from 'node:assert/strict';
import {campBootTrack} from '../son-cikis/camp-grounded-gait.mjs';

test('camper left and right targets stay on their anatomical side in all headings',()=>{
  const from={x:12,z:-24};
  for(const yaw of [0,.37,1.57,2.22,3.14,-.63,-2.33]){
    const dx=Math.sin(yaw)*15,dz=Math.cos(yaw)*15,to={x:from.x+dx,z:from.z+dz};
    const left=campBootTrack(from,to,.37,'left');
    const right=campBootTrack(from,to,.37,'right');
    const across=(left.x-right.x)*Math.cos(yaw)-(left.z-right.z)*Math.sin(yaw);
    assert.ok(across>.22,JSON.stringify({yaw,across}));
  }
});
test('the planted boot does not skate; lifting a swing foot preserves a support foot',()=>{
  const from={x:0,z:0},to={x:0,z:14};
  for(const mode of ['walk','sneak','run']){
    const sameFootA=campBootTrack(from,to,.157,'left',mode);
    let previous=null,stayed=false,raised=false;
    for(let i=0;i<1000;i++){
      const left=campBootTrack(from,to,i/1000,'left',mode),right=campBootTrack(from,to,i/1000,'right',mode);
      assert.ok(left.plant||right.plant);
      if(previous&&left.plant&&previous.plant&&left.z===previous.z)stayed=true;
      if(left.height>.04||right.height>.04)raised=true;
      previous=left;
    }
    assert.ok(stayed&&raised);
    assert.deepEqual(campBootTrack(from,to,.157,'left',mode),sameFootA);
  }
});
test('nothing is planted for a degenerate movement',()=>{
  assert.equal(campBootTrack({x:1,z:2},{x:1,z:2.04},.5,'left'),null);
});
