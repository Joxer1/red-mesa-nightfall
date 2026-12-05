import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const at=(file)=>new URL('../'+file,import.meta.url);
test('Kenney low-poly visitor car has bundled texture, separate driver window and CC0 credit',()=>{
  const model=readFileSync(at('son-cikis/assets/fuel-visitors/kenney-sedan-window.glb'));
  assert.equal(model.toString('ascii',0,4),'glTF');
  const spec=JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12)));
  assert.ok(spec.nodes.some(node=>node.name==='DriverPane'));
  assert.ok(spec.images.length&&spec.images.every(img=>Number.isInteger(img.bufferView)&&!img.uri));
  let triangles=0;
  for(const mesh of spec.meshes)for(const prim of mesh.primitives){
    if((prim.mode??4)===4)triangles+=(spec.accessors[prim.indices??prim.attributes.POSITION].count/3);
  }
  assert.ok(triangles>150&&triangles<7000,triangles);
  assert.match(readFileSync(at('son-cikis/assets/fuel-visitors/KENNEY-LICENSE.txt'),'utf8'),/Kenney[\s\S]*CC0/i);
});
test('the pump loads an existing seated character, with one host-chosen driver for all peers',()=>{
  const page=readFileSync(at('son-cikis/index.html'),'utf8');
  const court=readFileSync(at('son-cikis/forecourt.js'),'utf8');
  const driver=readFileSync(at('son-cikis/fuel-customer-car.mjs'),'utf8');
  assert.match(page,/getFuelCharacters:\(\)=>activeCharacters/);
  assert.match(court,/customerCar\.update\([^)]*\)[\s\S]{0,75}sale\.driverIndex/);
  assert.match(driver,/cloneSkinned\(gltf.scene\)/);
  assert.match(driver,/DriverPane/);
});
