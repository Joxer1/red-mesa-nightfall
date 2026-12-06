import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {CUSTOMER_PHONE_IDENTITIES,customerPhoneLine,phoneCallFrame,createCustomerPhoneSchedule,customerPhonePacket,readCustomerPhone} from '../son-cikis/customer-phone.mjs';
test('eight identities have three distinct prerecorded calls each, with an amplitude timeline',async()=>{
  assert.equal(CUSTOMER_PHONE_IDENTITIES.length,8);
  const texts=new Set(),files=new Set();
  for(const role of CUSTOMER_PHONE_IDENTITIES)for(let i=0;i<3;i++){
    const clip=customerPhoneLine(role,i);
    assert.ok(clip.duration>3&&clip.duration<12);
    assert.match(clip.envelope,/^[a-f\d]+$/);
    assert.ok(Math.abs(clip.envelope.length-clip.duration*25)<2);
    assert.ok(!texts.has(clip.text));texts.add(clip.text);
    assert.ok(!files.has(clip.url));files.add(clip.url);
    assert.ok((await readFile(new URL(clip.url))).length>10000);
  }
  assert.equal(customerPhoneLine('missing',0),null);
});
test('an occasional call rotates variants and validates the multiplayer age',()=>{
  const selection=createCustomerPhoneSchedule(),sequence=[];
  for(let i=0;i<20;i++){const result=selection.next('office-worker',i);if(result)sequence.push(result);}
  assert.deepEqual(sequence.map(x=>x.index),[0,1,2,0,1]);
  const sent=customerPhonePacket(sequence[0],'office-worker',1101);
  assert.deepEqual(sent,{index:0,age:1100});
  const mirror=readCustomerPhone(sent,'office-worker',6100);
  assert.equal(mirror.at,5000);
  assert.equal(readCustomerPhone(sent,'office-worker',6300,mirror),mirror);
  assert.equal(readCustomerPhone({index:9,age:0},'office-worker',100),null);
  assert.equal(readCustomerPhone({index:0,age:55555},'office-worker',100),null);
});
test('the phone raises, holds to the ear during speech, then lowers without clipping the line',()=>{
  const start=phoneCallFrame('student',1,0);
  assert.equal(start.contact,0);assert.equal(start.speaking,false);
  const held=phoneCallFrame('student',1,1080);
  assert.equal(held.contact,1);assert.equal(held.speaking,true);
  const listening=phoneCallFrame('student',1,(.66+held.line.duration+.15)*1000);
  assert.equal(listening.speaking,false);assert.equal(listening.contact,1);
  const lower=phoneCallFrame('student',1,(.66+held.line.duration+.85)*1000);
  assert.ok(lower.contact>0&&lower.contact<1);
  assert.equal(phoneCallFrame('student',1,99999),null);
});
