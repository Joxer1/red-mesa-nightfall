import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {createMobileLightBudget,graphicsPointBudget} from '../son-cikis/assets/station-scenery/mobile-budget.mjs';

const visibleLights=(scene,camera,type)=>{
  const result=[];
  scene.traverseVisible(obj=>{if(obj[type]&&obj.layers.test(camera.layers))result.push(obj);});
  return result;
};
test('moving NPCs, late-arriving vehicle lights and open rooms keep the same shader light count',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
  const room=new THREE.Group(),car=new THREE.Group();scene.add(room,car);
  const porch=new THREE.PointLight(0xff0000,8,8,2);room.add(porch);room.visible=false;
  const sky=new THREE.HemisphereLight();scene.add(sky);
  const playerTorch=new THREE.SpotLight(0xffffff,2,18);
  const budget=createMobileLightBudget(THREE,scene,{isPriority:l=>l===playerTorch});
  budget.setPointLimit(graphicsPointBudget('auto',false));
  const update=(now,points=4,spots=3)=>{
    budget.update(camera,now);
    const p=visibleLights(scene,camera,'isPointLight'),s=visibleLights(scene,camera,'isSpotLight');
    assert.equal(p.length,points);assert.equal(s.length,spots);
    assert.deepEqual(visibleLights(scene,camera,'isHemisphereLight'),[sky]);
    return {p,s};
  };
  assert.ok(update(0).p.every(l=>l.intensity===0));
  room.visible=true;
  const hi=new THREE.SpotLight(0xaabbcc,40,12);hi.target.position.set(1,2,3);car.add(hi,hi.target);
  scene.add(playerTorch);
  let next=update(1);
  assert.ok(next.p.some(l=>l.intensity===8&&l.color.getHex()===0xff0000));
  assert.ok(next.s.some(l=>l.intensity===40&&l.target.position.equals(hi.target.position)));
  assert.equal(next.s[0].intensity,2,'player flashlight has first priority even when weaker');
  car.visible=room.visible=false;
  assert.ok(update(2).p.every(l=>l.intensity===0));
  assert.equal(update(3).s.filter(l=>l.intensity>0).length,1);
  car.remove(hi);update(1200);
  assert.equal(hi.layers.mask,1,'detached objects recover their original layer');
  scene.add(hi);assert.equal(update(1201).s.filter(l=>l.intensity>0).length,2);
  budget.setPointLimit(2);
  next=update(1202,2,1);
  assert.equal(next.s[0].intensity,2,'mobile mode reserves its single spot for the local torch');
});
