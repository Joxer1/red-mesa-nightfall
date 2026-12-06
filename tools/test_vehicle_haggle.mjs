import assert from 'node:assert/strict';
import {test} from 'node:test';
import {GARAGE_CATALOG} from '../son-cikis/vehicle-garage.mjs';
import {VEHICLE_HAGGLE,beginVehicleHaggle,clearVehicleHaggle,makeVehicleHaggleSessions,
  normalizeVehicleHaggleStyle,offerVehicleHaggle,vehicleHagglePurchasePrice} from '../son-cikis/vehicle-haggle.mjs';

const begin=(sessions,fields={})=>beginVehicleHaggle(sessions,{
  actor:'host',vehicleId:'rally-hatch',session:'host-1',now:1000,...fields,
});
const offer=(sessions,fields={})=>offerVehicleHaggle(sessions,{
  actor:'host',vehicleId:'rally-hatch',session:'host-1',style:'firm',seq:1,now:1000,...fields,
});
const price=(sessions,fields={})=>vehicleHagglePurchasePrice(sessions,{
  actor:'host',vehicleId:'rally-hatch',session:'host-1',revision:0,now:1000,...fields,
});

test('uses only a valid catalog listing and never accepts an offered price',()=>{
  const sessions=makeVehicleHaggleSessions();
  assert.equal(begin(sessions,{vehicleId:'station-sedan'}),null);
  assert.equal(begin(sessions,{vehicleId:'missing'}),null);
  assert.equal(begin(sessions,{price:1}).price,8500);
  assert.equal(price(sessions,{price:0}),8500);
  const result=offer(sessions,{price:-99});
  assert.equal(result.status,'discount');
  assert.equal(result.quote.price,8211);
  assert.equal(price(sessions,{price:1,revision:1}),8211);
});

test('small integer concessions diminish and have a hard seven-percent ceiling',()=>{
  for(const listing of GARAGE_CATALOG){
    const sessions=makeVehicleHaggleSessions();
    const start=begin(sessions,{vehicleId:listing.id});
    let previous=start.price,lastChange=Infinity;
    for(let step=0;step<VEHICLE_HAGGLE.maxAttempts;step++){
      const result=offer(sessions,{vehicleId:listing.id,seq:1+step,now:1000+step*750});
      assert.equal(result.status,'discount');
      assert.ok(Number.isSafeInteger(result.quote.price));
      assert.ok(result.quote.price>=Math.ceil(listing.price*.93));
      assert.ok(previous-result.quote.price<=lastChange);
      lastChange=previous-result.quote.price;previous=result.quote.price;
    }
    assert.equal(offer(sessions,{vehicleId:listing.id,seq:6,now:5000}).status,'limit');
  }
});

test('offer replay and cooldown never consume a second concession',()=>{
  const sessions=makeVehicleHaggleSessions();begin(sessions);
  const first=offer(sessions);assert.equal(first.status,'discount');
  assert.equal(offer(sessions).status,'duplicate');
  assert.equal(offer(sessions,{seq:2,now:1200}).status,'cooldown');
  assert.equal(offer(sessions,{seq:2,now:2000}).status,'duplicate');
  assert.equal(offer(sessions,{seq:1,now:2000}).status,'stale');
  assert.equal(offer(sessions,{seq:3,now:2000}).quote.attempts,2);
  assert.equal(offer(sessions,{session:'old',seq:500,now:2000}).status,'stale');
});

test('only repeated lowballs trigger a single walkout; quote resets and can cool down',()=>{
  const sessions=makeVehicleHaggleSessions();begin(sessions);
  assert.equal(offer(sessions,{style:'absurd'}).status,'lowball');
  assert.equal(offer(sessions,{style:'modest',seq:2,now:1750}).quote.anger,0);
  assert.equal(offer(sessions,{style:'absurd',seq:3,now:2500}).status,'lowball');
  assert.equal(offer(sessions,{style:'absurd',seq:4,now:3250}).status,'lowball');
  const explosion=offer(sessions,{style:'absurd',seq:5,now:4000});
  assert.equal(explosion.status,'exploded');
  assert.equal(explosion.quote.price,8500);
  assert.equal(price(sessions,{revision:5,now:4000}),null);
  assert.equal(begin(sessions,{vehicleId:'utility-pickup',session:'host-2',now:5000}),null);
  assert.equal(offer(sessions,{style:'absurd',seq:6,now:10000}).status,'walkout');
  assert.equal(price(sessions,{revision:5,now:12000}),8500);
});

test('sessions are per actor, expire, and an explicit purchase needs a current quote revision',()=>{
  const sessions=makeVehicleHaggleSessions();
  assert.equal(price(sessions),null);
  const original=begin(sessions);
  assert.equal(begin(sessions,{session:'reroll',now:1200}).session,original.session);
  const guest=begin(sessions,{actor:'guest',session:'guest-1'});
  offer(sessions);
  assert.equal(price(sessions,{actor:'guest',session:guest.session}),guest.price);
  assert.equal(price(sessions),null);
  assert.equal(price(sessions,{revision:1}),8211);
  assert.equal(clearVehicleHaggle(sessions,'host','wrong'),false);
  assert.equal(price(sessions,{revision:1,now:61000}),null);
  assert.equal(begin(sessions,{session:'host-2',now:62000}).price,8500);
  assert.equal(clearVehicleHaggle(sessions,'host','host-2'),true);
  assert.equal(price(sessions,{session:'host-2',now:62000}),null);
});
test('only the three authored offer styles normalize',()=>{
  assert.equal(normalizeVehicleHaggleStyle(' Firm '),'firm');
  assert.equal(normalizeVehicleHaggleStyle('absurd'),'absurd');
  assert.equal(normalizeVehicleHaggleStyle(800),null);
  assert.equal(normalizeVehicleHaggleStyle('999,999'),null);
});
