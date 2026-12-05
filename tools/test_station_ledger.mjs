import test from 'node:test';
import assert from 'node:assert/strict';
import {makeStationLedger,tickStationLedger,chargeStationPoliceFine,payStationBill,
  STATION_DAY_MS as DAY} from '../son-cikis/station-ledger.mjs';

test('an invoice only cuts at the close of days 30, 60, ...',()=>{
  const ledger=makeStationLedger();
  const before=tickStationLedger(ledger,DAY*30-1,1250);
  assert.deepEqual(before,{cash:1250,invoices:[]});
  assert.equal(ledger.day,30);
  const {cash,invoices}=tickStationLedger(ledger,1,before.cash);
  assert.equal(ledger.day,31);
  assert.equal(cash,650);
  assert.deepEqual(invoices,[{day:30,electricity:600,police:0,arrears:0,total:600,paid:600,remaining:0}]);
  const saved=makeStationLedger(JSON.parse(JSON.stringify(ledger)));
  assert.deepEqual(saved,ledger);
  assert.deepEqual(tickStationLedger(saved,0,cash),{cash:650,invoices:[]});
  assert.deepEqual(tickStationLedger(saved,DAY*30,cash).invoices.map(i=>i.day),[60]);
});

test('police can charge available cash, and the rest joins one electricity invoice',()=>{
  const ledger=makeStationLedger({day:30});
  const cite=chargeStationPoliceFine(ledger,45.34);
  assert.deepEqual(cite,{cash:0,paid:45.34,deferred:104.66});
  assert.deepEqual(chargeStationPoliceFine(ledger,1000),{cash:850,paid:150,deferred:0});
  assert.equal(ledger.pendingPolice,104.66);
  const {cash,invoices}=tickStationLedger(ledger,DAY,850);
  assert.equal(cash,145.34);
  assert.equal(ledger.pendingPolice,0);
  assert.equal(invoices[0].police,104.66);
  assert.equal(tickStationLedger(ledger,DAY*30,cash).invoices[0].police,0);
});

test('underpaid bills carry over and can be paid in pieces',()=>{
  const ledger=makeStationLedger({day:30,pendingPolice:150});
  assert.deepEqual(tickStationLedger(ledger,DAY,50).invoices[0],
    {day:30,electricity:600,police:150,arrears:0,total:750,paid:50,remaining:700});
  assert.deepEqual(payStationBill(ledger,50.5),{cash:0,paid:50.5});
  assert.equal(ledger.due,649.5);
  const saved=makeStationLedger(ledger);
  assert.equal(saved.due,649.5);
  const next=tickStationLedger(saved,DAY*30,1500);
  assert.equal(next.cash,250.5);
  assert.deepEqual(next.invoices[0],
    {day:60,electricity:600,police:0,arrears:649.5,total:1249.5,paid:1249.5,remaining:0});
  assert.deepEqual(payStationBill(saved,50),{cash:50,paid:0});
});

test('legacy, corrupt and paused state cannot increment time or invent an invoice',()=>{
  const ledger=makeStationLedger({day:-5,elapsedMs:Infinity,pendingPolice:NaN,due:-8,lastInvoice:{day:30}});
  assert.deepEqual(ledger,makeStationLedger());
  for(const delta of [-100,Infinity,undefined,0])assert.deepEqual(tickStationLedger(ledger,delta,502),{cash:502,invoices:[]});
  assert.deepEqual(ledger,makeStationLedger());
});

test('a time advance crossing multiple cutoffs includes pending police only on the first',()=>{
  const ledger=makeStationLedger({pendingPolice:100});
  const result=tickStationLedger(ledger,DAY*60+1200,2000);
  assert.equal(ledger.day,61);
  assert.equal(ledger.elapsedMs,1200);
  assert.equal(result.cash,700);
  assert.deepEqual(result.invoices.map(i=>[i.day,i.police]),[[30,100],[60,0]]);
});

test('one full light cycle is twenty foreground minutes and old saves retain their hour',()=>{
  assert.equal(DAY,20*60*1000);
  const legacy=makeStationLedger({day:12,elapsedMs:135000,due:600,pendingPolice:35});
  assert.equal(legacy.day,12);
  assert.equal(legacy.elapsedMs,15*60*1000);
  assert.deepEqual(makeStationLedger(JSON.parse(JSON.stringify(legacy))),legacy);
  tickStationLedger(legacy,5*60*1000-1,700);
  assert.equal(legacy.day,12);
  tickStationLedger(legacy,1,700);
  assert.equal(legacy.day,13);
  assert.equal(legacy.due,600);
  assert.equal(legacy.pendingPolice,35);
});
