import test from 'node:test';
import assert from 'node:assert/strict';
import {STORE_TRASH_LABEL, STORE_TRASH_BIN_SCALE, STORE_TRASH_MOUTH_Y,storeTrashCollider,storeTrashWrap} from '../son-cikis/store-trash-bin.mjs';
test('authored waste-bin grows on the floor and the matching collider/top grows with it',()=>{
  const source={size:{x:.3,y:.42,z:.3},center:{x:0,y:.21,z:0},name:'bin'};
  const b=storeTrashCollider(source);
  assert.equal(b.center.y-b.size.y/2,0);
  assert.equal(b.size.x,.3*STORE_TRASH_BIN_SCALE.x);
  assert.equal(b.size.z,.3*STORE_TRASH_BIN_SCALE.z);
  assert.ok(b.size.x>.7&&b.size.y>.9);
  assert.equal(STORE_TRASH_MOUTH_Y*STORE_TRASH_BIN_SCALE.y,.9);
  assert.equal(source.size.x,.3);
});
test('label fits high on twelve facets, facing out, with a full wrapped UV and sealed seam',()=>{
  const {positions,uv,indices}=storeTrashWrap();
  assert.equal(STORE_TRASH_LABEL,'ÇÖP');
  assert.equal(positions.length,78);
  assert.equal(uv.length,52);
  assert.equal(indices.length,72);
  for(let i=0;i<6;i++)assert.ok(Math.abs(positions[i]-positions[72+i])<1e-12);
  assert.deepEqual(uv.slice(0,4),[0,0,0,1]);assert.deepEqual(uv.slice(-4),[1,0,1,1]);
  for(let i=0;i<12;i++){
    const [a,b,c]=indices.slice(i*6,i*6+3).map(index=>positions.slice(index*3,index*3+3));
    const n=[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
    assert.ok(n[0]*a[0]+n[1]*a[2]>0);
    assert.ok(a[1]>.23&&c[1]<STORE_TRASH_MOUTH_Y);
  }
});
