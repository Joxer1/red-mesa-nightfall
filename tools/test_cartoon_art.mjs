import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {cartoonLightWeights,CARTOON_MESAS,cartoonSkyGeometry,createCartoonArt} from '../son-cikis/cartoon-art.mjs';

test('the illustrated lighting separates peak day, dawn, dusk and night',()=>{
  assert.deepEqual(cartoonLightWeights(12),{twilight:1,daylight:1,phase:'dusk'});
  assert.deepEqual(cartoonLightWeights(0),{twilight:0,daylight:0,phase:'dawn'});
  assert.equal(cartoonLightWeights(6).phase,'dawn');
  assert.equal(cartoonLightWeights(18).phase,'dusk');
  assert.equal(cartoonLightWeights(6).daylight<.04,true);
  assert.equal(cartoonLightWeights(23).daylight,0);
  assert.equal(new Set(CARTOON_MESAS).size,4);
});

test('the color phases wrap at midnight, are continuous and reuse the frame state',()=>{
  const out={};
  assert.equal(cartoonLightWeights(-1,out),out);
  assert.deepEqual(out,cartoonLightWeights(23));
  for(let hour=0;hour<24;hour+=.05){
    const before=cartoonLightWeights(hour),next=cartoonLightWeights(hour+.05);
    for(const key of ['twilight','daylight'])assert.ok(Math.abs(before[key]-next[key])<.05);
  }
});

test('distant sky shares one deterministic geometry with mobile budget and no texture',()=>{
  const high=cartoonSkyGeometry(THREE),again=cartoonSkyGeometry(THREE),mobile=cartoonSkyGeometry(THREE,true);
  assert.deepEqual(high.getAttribute('position').array,again.getAttribute('position').array);
  assert.ok(high.index.count/3<9200);
  assert.ok(mobile.index.count/3<3300);
  assert.ok(mobile.index.count<high.index.count/2);
  for(const g of [high,mobile]){
    const normals=g.getAttribute('cloudNormal'),types=new Set();
    for(let i=0;i<normals.count;i++){
      const kind=normals.getW(i);types.add(kind);
      if(kind===1)assert.ok(Math.abs(Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i))-1)<1e-5);
    }
    assert.deepEqual(types,new Set([0,1,2]));
  }
});
test('all times reuse the same draw object, including night stars and haze matching the fog',()=>{
  const scene=new THREE.Scene();scene.background=new THREE.Color();scene.fog=new THREE.Fog(0,40,108);
  const lights={ambient:new THREE.HemisphereLight(),key:new THREE.DirectionalLight(),
    warm:new THREE.PointLight(),store:new THREE.PointLight()};
  const art=createCartoonArt(THREE,scene,lights);
  assert.equal(scene.children.length,1);
  const sky=scene.children[0],u=sky.material.uniforms;
  const edge=()=>u.edge.value.getHex();
  art.setHour(6.6);const dawn=edge();
  art.setHour(18.6);const dusk=edge();
  art.setHour(23);const night=edge();
  assert.equal(new Set([dawn,dusk,night]).size,3);
  assert.equal(scene.fog.color.getHex(),night);
  assert.equal(scene.background.getHex(),night);
  assert.ok(u.nightAmount.value>.9);
  assert.ok(Object.values(u).every(uniform=>!uniform.value?.isTexture));
  assert.strictEqual(scene.children[0],sky);
});
