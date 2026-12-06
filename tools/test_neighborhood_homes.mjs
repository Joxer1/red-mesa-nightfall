import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planNeighborhoodHomes} from '../son-cikis/neighborhood-homes.mjs';
import {createDesertHeightfield} from '../son-cikis/station-scenery.mjs';
const road={z:18,y:0,width:8,approach:10,first:-30,last:30,west:-215,east:215};
const far={x:-56,z:23.3},bounds={minX:-222,maxX:222,minZ:-120,maxZ:118};
const between=(x,a,b)=>x>=Math.min(a,b)&&x<=Math.max(a,b);
test('all homes physically connect porch and real front door to the same far footway',()=>{
  for(const mobile of [true,false]){
    const surface=createDesertHeightfield(bounds,road,{},{mobile});
    const plan=planNeighborhoodHomes(road,{far,groundAt:surface.walkHeightAt});
    assert.deepEqual(plan.far,far);
    assert.ok(plan.homes.length>=3);
    assert.equal(new Set(plan.homes.map(h=>h.id)).size,plan.homes.length);
    assert.equal(new Set(plan.homes.map(h=>h.palette)).size,plan.homes.length);
    for(const h of plan.homes){
      assert.deepEqual(h.out.slice(0,3),[h.inside,h.threshold,h.porch]);
      assert.deepEqual(h.out.at(-1),far);
      assert.deepEqual(h.back,[...h.out].reverse());
      assert.ok(h.out.every(p=>p.z>=far.z));
      assert.ok(plan.reserve(h.x,h.z));
      assert.ok(plan.reserve((h.branch.x+far.x)*.5,h.branch.z));
      assert.ok(h.inside.z>h.threshold.z&&h.porch.z<h.threshold.z);
      for(let n=1;n<h.out.length;n++){
        const a=h.out[n-1],b=h.out[n];
        assert.ok(between((a.x+b.x)/2,h.x,far.x));
        assert.ok(Number.isFinite(surface.walkHeightAt(b.x,b.z)));
      }
    }
    assert.equal(plan.reserve(15,-2),false);
  }
});
test('placement will not assign a household behind an unreachable shared entrance',()=>{
  assert.equal(planNeighborhoodHomes(road,{far,blocked:(x,z)=>z<far.z+4}).homes.length,0);
  assert.equal(planNeighborhoodHomes(road,{far:{x:-56,z:16}}),null);
  assert.equal(planNeighborhoodHomes({z:NaN}),null);
});

test('customer house floors sit above uneven lots and scenery uses footprint clearance',async()=>{
  const {neighborhoodFloor}=await import('../son-cikis/neighborhood-homes.mjs');
  const surface=createDesertHeightfield(bounds,road,{});
  const plan=planNeighborhoodHomes(road,{far,groundAt:surface.walkHeightAt});
  for(const home of plan.homes){
    const floor=neighborhoodFloor(home,surface.walkHeightAt);
    assert.ok(floor.top>home.y);
    assert.ok(floor.halfWidth>2.8&&floor.depth>4);
    assert.equal(plan.reserve(home.x+home.width*.52,home.z+floor.depth,1.2),true);
  }
});
