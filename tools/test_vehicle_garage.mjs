import test from 'node:test';
import assert from 'node:assert/strict';
import {GARAGE_CATALOG,garageActiveId,garageFuelCheckpoint,garagePurchase,normalizeGarage} from '../son-cikis/vehicle-garage.mjs';
test('all four vehicles are automatic, bought once, and cannot change shared cash on duplicate requests',()=>{
  assert.equal(GARAGE_CATALOG.length,4);
  assert.deepEqual(GARAGE_CATALOG.map(a=>a.tankLitres),[66,82,100,64]);
  let garage=normalizeGarage({owned:['__proto__','station-sedan','station-sedan','fake']}),cash=60000;
  assert.deepEqual(garage.owned,['station-sedan']);
  for(const {id,price} of GARAGE_CATALOG){
    const bought=garagePurchase(garage,id,cash);
    assert.equal(bought.code,'bought');assert.equal(bought.cash,cash-price);
    const again=garagePurchase(bought.garage,id,bought.cash);
    assert.equal(again.code,'owned');assert.equal(again.cash,bought.cash);
    ({garage,cash}=bought);
  }
  assert.equal(garagePurchase(null,'rally-hatch',499).code,'funds');
  assert.equal(garagePurchase(null,'__proto__',90000).code,'invalid');
  assert.equal(garageActiveId('rally-hatch',garage),'rally-hatch');
  assert.equal(garageActiveId('rally-hatch',null),'station-sedan');
});
test('save fuel is bounded by actual owned vehicle, and cannot mint extra tank or unlock an unowned car',()=>{
  assert.deepEqual(garageFuelCheckpoint({vehicleId:'desert-suv',fuel:99,fuelByVehicle:{'desert-suv':80,'station-sedan':11}},null),
    {vehicleId:'station-sedan',fuel:11,fuelByVehicle:{'station-sedan':11}});
  assert.deepEqual(garageFuelCheckpoint({vehicleId:'utility-pickup',fuel:1000,fuelByVehicle:{'rally-hatch':-5}}, {owned:['utility-pickup','rally-hatch']}),
    {vehicleId:'utility-pickup',fuel:82,fuelByVehicle:{'rally-hatch':0}});
});
