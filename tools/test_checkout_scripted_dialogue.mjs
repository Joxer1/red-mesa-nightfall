import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {
  CHECKOUT_SCRIPTED_CLIPS,checkoutConversation,checkoutConversationForTopic,checkoutProductTopic
} from '../son-cikis/checkout-scripted-dialogue.mjs';
const data=JSON.parse(readFileSync(new URL('./checkout-scripted-turkish.json',import.meta.url)));
test('choose only actual labels, keep same match for a given order regardless of order listing',()=>{
  const items=[{label:'Kahve',kind:'product-bottle'},{label:'Çikolata',kind:'product-box'}];
  const first=checkoutProductTopic(items,'store-A-1');
  assert.ok(['coffee','chocolate'].includes(first));
  assert.equal(checkoutProductTopic(items.slice().reverse(),'store-A-1'),first);
  assert.equal(checkoutProductTopic(['2 × Soğuk su'],'x'),'water');
  assert.equal(checkoutProductTopic([{kind:'premium-box'}],'x'),'gourmet-biscuit');
  assert.equal(checkoutProductTopic([{label:'Domates',kind:'product-bag'}],'x'),'basket');
  assert.equal(checkoutProductTopic([],'x'),null);
  assert.deepEqual(checkoutConversationForTopic('fake'),[]);
});
test('only fiction speaks when the player is at checkout, and hired cashier gets alternating voiced turns',()=>{
  const manual=checkoutConversation(['Süt'],'order','f',null);
  assert.deepEqual(manual.map(l=>[l.name,l.voice]),Array(3).fill(['Müşteri','f']));
  const auto=checkoutConversation(['Süt'],'order','f','m');
  assert.deepEqual(auto.map(l=>[l.name,l.voice]),[['Müşteri','f'],['Kasiyer','m'],['Müşteri','f'],['Kasiyer','m']]);
  assert.match(CHECKOUT_SCRIPTED_CLIPS[auto[0].key].f[0].text,/Sütü/);
});
test('all authored topics have usable Turkish text, timing and variant audio for both fictional voices',()=>{
  const root=new URL('../son-cikis/assets/station-scenery/voices/',import.meta.url);
  for(const topic of Object.keys(data)){
    for(const group of [checkoutConversationForTopic(topic,'f','m'),checkoutConversationForTopic(topic,'m','f'),
                        checkoutConversationForTopic(topic,'f',null),checkoutConversationForTopic(topic,'m',null)]){
      let total=0;
      for(const line of group){
        const clip=CHECKOUT_SCRIPTED_CLIPS[line.key]?.[line.voice]?.[0];
        assert.ok(clip?.duration>1&&clip.duration<18&&clip.at>=.10,JSON.stringify(line));
        assert.ok(clip.text.length>=25&&clip.text.length<=180);
        assert.match(clip.bank,/^checkout-scripted-(shopper|cashier)-[mf]$/);
        assert.equal(clip.bank.at(-1),line.voice);
        assert.ok(statSync(new URL(clip.bank+'.mp3',root)).size>10000);
        total+=clip.duration;
      }
      assert.ok(total>=12,'conversation too short: '+topic);
    }
  }
});
