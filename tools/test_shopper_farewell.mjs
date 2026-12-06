import test from 'node:test';
import assert from 'node:assert/strict';
import {shopperFarewellLine,shopperFarewellVariant} from '../son-cikis/store-economy.mjs';
import {selectNpcClip,timedDialogueBeat} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
import {checkoutConversation} from '../son-cikis/checkout-scripted-dialogue.mjs';

test('authoritative sale count produces distinct adjacent Turkish farewells with matching shopper cast',()=>{
  const expected=['Teşekkürler, kolay gelsin.','Sağ olun, iyi çalışmalar.','Teşekkür ederim, görüşürüz.'];
  for(const [model,voice] of [['gas-attendant-f','f'],['grandpa','m']]){
    for(let i=1;i<=12;i++){
      const variant=shopperFarewellVariant(i);
      const line=shopperFarewellLine(model,variant);
      assert.equal(selectNpcClip(line,'host').text,expected[(i-1)%3]);
      assert.equal(selectNpcClip(line,'host'),selectNpcClip(line,'guest'));
      assert.equal(selectNpcClip(line).bank,'shopper-'+voice);
      assert.notEqual(variant,shopperFarewellVariant(i+1));
    }
  }
});
test('invalid variant does not resolve a bank, and chatter cannot say goodbye before payment',()=>{
  for(const n of [-1,3,NaN,'.3',null]){
    assert.equal(shopperFarewellLine('barista',n),null);
    assert.equal(selectNpcClip({key:'shopper_done',voice:'f',variant:n}),null);
  }
  for(const cashier of [null,'f','m']){
    assert.ok(checkoutConversation(['Süt'],'order','f',cashier).every(line=>!line.key.endsWith('_bye')&&line.key!=='shopper_done'));
  }
  const clip=selectNpcClip(shopperFarewellLine('barista',0));
  assert.equal(timedDialogueBeat([{clip,at:.3}],.2),null);
  assert.equal(timedDialogueBeat([{clip,at:.3}],.6).line.clip.text,'Teşekkürler, kolay gelsin.');
});
