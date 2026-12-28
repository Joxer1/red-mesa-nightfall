import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {periodicNoise,surfaceHeight,normalPixels,surfaceNormalTexture,detailUV,applyModelSurfaceDetails} from '../son-cikis/surface-detail.mjs';
test('procedural height is seamless and deterministic in both axes',()=>{
 for(const k of ['sand','asphalt','plaster'])for(let i=0;i<=20;i++){
   const u=i/20;assert.ok(Math.abs(surfaceHeight(k,0,u)-surfaceHeight(k,1,u))<1e-10);assert.ok(Math.abs(surfaceHeight(k,u,0)-surfaceHeight(k,u,1))<1e-10);
 }
 assert.equal(periodicNoise(.34,.21,13,123),periodicNoise(.34,.21,13,123));
});
test('normal maps are bounded, varied and deterministic, no invalid values, cached',()=>{
 for(const kind of ['sand','asphalt','plaster']){
  const a=normalPixels(kind);assert.equal(a.length,128*128*4);assert.deepEqual(a,normalPixels(kind));let moved=0;
  for(let i=0;i<a.length;i+=4){assert.ok(a[i+3]>=0&&a[i+3]<=255);assert.ok(a[i+2]>128);if(a[i]!==128||a[i+1]!==128)moved++; const l=Math.hypot(a[i]/127.5-1,a[i+1]/127.5-1,a[i+2]/127.5-1);assert.ok(Math.abs(l-1)<.014);}
  assert.ok(moved>1000);assert.ok(new Set(Array.from(a.filter((_,i)=>i%4===3))).size>25);
  const t=surfaceNormalTexture(T,kind,1);assert.equal(t, surfaceNormalTexture(T,kind,1));assert.equal(t.channel,1);assert.equal(t.minFilter,T.LinearMipmapLinearFilter);assert.equal(t.colorSpace,T.NoColorSpace);assert.equal(t.generateMipmaps,true);
 }
});
test('independent detail UV preserves original palette, bounding positions, indexes; glass stays intact',()=>{
 const g=new T.BoxGeometry(2,3,4),base=g.getAttribute('uv').array.slice(),pos=g.getAttribute('position').array.slice(),ix=g.index.array.slice();
 assert.ok(detailUV(T,g,1));assert.deepEqual(g.getAttribute('uv').array,base);assert.deepEqual(g.getAttribute('position').array,pos);assert.deepEqual(g.index.array,ix);assert.equal(g.getAttribute('uv1').count,g.getAttribute('position').count);assert.equal(detailUV(T,g),false);
 const group=new T.Group(),m=new T.MeshStandardMaterial({color:0x123456}),wall=new T.Mesh(new T.BoxGeometry(),m);wall.name='wall_left';
 const glass=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({transparent:true}));glass.name='front_2';group.add(wall,glass);
 assert.equal(applyModelSurfaceDetails(T,group,'convenience-store',{mobile:true}),1);
 assert.equal(wall.material.normalMap.channel,1);assert.notEqual(wall.material,m);assert.equal(glass.material.normalMap,null);assert.equal(m.normalMap,null);const shader={fragmentShader:'#include <normal_fragment_maps>'};wall.material.onBeforeCompile(shader,{});assert.match(shader.fragmentShader,/packedDetail.a/);assert.equal((shader.fragmentShader.match(/texture2D\(normalMap,vNormalMapUv\)/g)||[]).length,1);
});
test('Kenney tangent clone cannot mutate authored geometry or original UV',()=>{
 const group=new T.Group(),g=new T.BoxGeometry();g.computeTangents();const mesh=new T.Mesh(g,new T.MeshStandardMaterial());mesh.name='building-type-g';group.add(mesh);
 assert.equal(applyModelSurfaceDetails(T,group,'village-house'),1);assert.notEqual(mesh.geometry,g);assert.ok(g.getAttribute('tangent'));assert.equal(mesh.geometry.getAttribute('tangent'),undefined);assert.ok(mesh.geometry.getAttribute('uv1'));
});
