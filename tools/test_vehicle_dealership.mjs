import assert from 'node:assert/strict';
import test from 'node:test';
import {planVehicleDealership,nearVehicleDealer,dealershipContains,dealerView,DEALER_LINES} from '../son-cikis/vehicle-dealership.mjs';
import {createDesertHeightfield,desertHeightAt} from '../son-cikis/station-scenery.mjs';
const road={last:30,first:-30,z:18,width:8,y:-.012};
const layout=planVehicleDealership(road);
test('showroom uses authored road position and avoids the live lanes',()=>{
  assert.deepEqual([layout.x,layout.z],[58,2]);
  assert.equal(layout.maxZ<road.z-road.width/2,true);
  assert.equal(layout.pickup.x-layout.maxX>3,true);
  assert.equal(dealershipContains(layout,layout.pickup.x,layout.pickup.z),true);
  assert.equal(dealershipContains(layout,-6,1),false);
  assert.equal(dealershipContains(layout,layout.x,road.z),false);
  const moved=planVehicleDealership({...road,last:50,z:38});
  assert.deepEqual([moved.x-layout.x,moved.z-layout.z],[20,20]);
  assert.equal(planVehicleDealership({}),null);
});
test('interaction stops outside reachable horizontal and vertical space',()=>{
  const p=layout.dealer;
  assert(nearVehicleDealer(layout,p));
  assert(nearVehicleDealer(layout,{...p,x:p.x+2.52}));
  assert(!nearVehicleDealer(layout,{...p,x:p.x+2.7}));
  assert(!nearVehicleDealer(layout,{...p,y:p.y+2}));
});
test('mobile/desktop terrain stays under the lot and exact forecourt floor is walkable',()=>{
  const bounds={minX:-490,maxX:490,minZ:-165,maxZ:168};
  for(const mobile of [true,false]){
    const field=createDesertHeightfield(bounds,road,null,{mobile});
    for(const corner of [[layout.x,layout.z],[layout.minX+.2,layout.minZ+.2],[layout.maxX-.2,layout.maxZ-.2]]){
      assert(field.heightAt(...corner)<layout.y);
      assert.equal(field.walkHeightAt(...corner),layout.dealer.y);
    }
    assert(field.heightAt(layout.pickup.x,layout.pickup.z)<=layout.y);
  }
  assert.equal(desertHeightAt(layout.x,road.z,road,null),-.16);
});
test('buy, select, active and insufficient-funds states are distinct',()=>{
  const car={id:'rally-hatch',price:8500};
  assert.deepEqual(dealerView(car,{owned:[],cash:8500,active:'station-sedan'}),{action:'buy',label:'Satın al',available:true});
  assert.equal(dealerView(car,{owned:[],cash:8499,active:'station-sedan'}).available,false);
  assert.equal(dealerView(car,{owned:new Set(['rally-hatch']),cash:0,active:'station-sedan'}).action,'select');
  assert.equal(dealerView(car,{owned:['rally-hatch'],cash:0,active:'rally-hatch'}).action,'active');
  assert.equal(dealerView({id:'station-sedan',price:0},{owned:[],cash:0,active:'desert-suv'}).action,'select');
  assert.equal(new Set(Object.values(DEALER_LINES)).size,Object.keys(DEALER_LINES).length);
});
