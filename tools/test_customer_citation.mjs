import {makeStationLedger,chargeStationPoliceFine} from '../son-cikis/station-ledger.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const production=name=>{
  const m=source.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'));
  assert.ok(m,name);return m[0];
};
function load(names,scope){
  runInNewContext(names.map(production).join('\n'),scope);
  return scope;
}
test('each player gets two warnings, then just one queued citation until it resolves',()=>{
  const {addCustomerCitationHit:hit}=load(['addCustomerCitationHit'],{CUSTOMER_FINE_HITS:3});
  const counts=new Map(),queue=[];
  assert.equal(hit(counts,queue,null,'a','A').count,1);
  assert.equal(hit(counts,queue,null,'b','B').count,1);
  assert.equal(hit(counts,queue,null,'a','A').count,2);
  assert.equal(queue.length,0);
  assert.equal(hit(counts,queue,null,'a','A').status,'queue');
  assert.deepEqual(Array.from(queue,v=>v.actorId),['a']);
  assert.equal(counts.get('b'),1);
  assert.equal(hit(counts,queue,null,'a','A').status,'pending');
  const active=queue.shift();
  assert.equal(hit(counts,queue,active,'a','A').status,'pending');
  assert.equal(queue.length,0);
});
test('the actual fine is deducted only once and the shared till cannot go negative',()=>{
  const stationLedger=makeStationLedger();
  const {debitCustomerCitation:debit}=load(['debitCustomerCitation'],{CUSTOMER_FINE:150,stationLedger,chargeStationPoliceFine});
  const citation={};
  let balance=debit(citation,490);
  assert.equal(balance.cash,340);
  assert.equal(balance.charged,150);
  assert.equal(debit(citation,balance.cash).cash,340);
  assert.equal(debit(citation,balance.cash).charged,0);
  balance=debit({},45);
  assert.equal(balance.cash,0);
  assert.equal(balance.charged,45);
  assert.equal(balance.deferred,105);
  assert.equal(stationLedger.pendingPolice,105);
});
test('only a normal customer contact accepted by the existing hit validator records a warning',()=>{
  let hitThief=true,arc=true,warnings=0;
  const customer={instance:{getWorldPosition:()=>({x:0,z:0})}};
  const {tryHitCustomer:hit}=load(['tryHitCustomer'],{
    shiftState:{customer},tryHitThief:()=>hitThief,customerStunned:()=>false,
    inPunchArc:()=>arc,punchLineBlocked:()=>false,collisionBoxes:[],THREE:{Vector3:class{}},
    CUSTOMER_STUN_MS:1750,recordAcceptedCustomerHit:()=>warnings++
  });
  assert.equal(hit({id:'a',x:1,z:1},1000),true);assert.equal(warnings,0);
  hitThief=false;arc=false;
  assert.equal(hit({id:'a',x:1,z:1},4000),false);assert.equal(warnings,0);
  arc=true;
  assert.equal(hit({id:'a',x:1,z:1},4000),true);assert.equal(warnings,1);
});
test('the patrol waits for the thief and the thief waits for a citation patrol',()=>{
  const queue=[{actorId:'a'}];
  const state={customerCitationQueue:queue,marketThief:{},marketOfficer:null,marketPolice:null,
    marketCitation:null,storePosition:{},storeRotation:0,THREE:{},citationSerial:0,citationNotice:()=>{},
    createPoliceDispatch:()=>({step:()=>{}}),thiefPlayMs:0,thiefCanAppear:()=>{throw Error('thief must be deferred')},
    citationOfficer:null,thiefNPC:()=>null,setPatrolSeat:()=>{},businessClosed:false};
  const api=load(['tickCustomerCitation','thiefProcess'],state);
  api.tickCustomerCitation(.1,1000);
  assert.equal(state.marketCitation,null);
  assert.equal(queue.length,1);
  state.marketThief=null;
  api.tickCustomerCitation(.1,2000);
  assert.equal(state.marketCitation.phase,'incoming');
  assert.equal(queue.length,0);
  api.thiefProcess(.1,2300);
});
