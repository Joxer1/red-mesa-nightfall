import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNpcConversations,npcSpokenTask,npcLocalBridge} from '../son-cikis/assets/station-scenery/npc-conversation.mjs';
const pump={key:'pump-worker:pump-a1',label:'Pompacı',voice:'m'};
const cash={key:'cashier',label:'Kasiyer',voice:'f'};
test('spoken quantities use real digits and Turkish words, distinguish incompatible targets and negation',()=>{
  assert.deepEqual(npcSpokenTask('Pompacı','Şu müşteriye on beş litre benzin doldurur musun?'),
    {kind:'fuel',litres:15,other:false,unknownAmount:false});
  assert.equal(npcSpokenTask('Pompacı','Kırmızı arabama 12 litre doldur')?.other,true);
  assert.equal(npcSpokenTask('Pompacı','15 litre doldurma'),null);
  assert.equal(npcSpokenTask('Kasiyer','Biraz mola ver')?.kind,'break');
  assert.equal(npcSpokenTask('Sürücü','15 litre doldur'),null);
});
test('models get bounded per-character memory; model replies can never activate a game task',async()=>{
  const calls=[], effects=[];
  const c=createNpcConversations({
    reply:async (role,h)=>{calls.push([role,h]);return {reply:'Ben işi yaptım. Şimdi sıra sende.', action:'fuel'};},
    offer:()=>{throw Error('model triggered offer');}, apply:(...args)=>effects.push(args)
  });
  for(let i=0;i<7;i++)await c.turn(pump,'Çöl burada bugün nasıldı '+i);
  await c.turn(cash,'Çorba sever misin?');
  assert.equal(calls[6][1].length,8);
  assert.equal(calls[7][1].length,1);
  assert.deepEqual(effects,[]);
});
test('same actor, explicit agreement, fresh order and expiry scope every effect',async()=>{
  let time=0, actions=0, order=5;
  const c=createNpcConversations({now:()=>time,
    reply:async()=>({reply:'Konuşabiliriz.'}),offer:(p,r)=>({task:{id:order,litres:r.litres,target:p.key},reply:'Onaylıyor musun?'}),
    apply:(p,t)=>{if(t.id!==order)return 'Sipariş değişti.';actions++;return 'Tamam.';}
  });
  assert.match((await c.turn(pump,'15 litre doldur')).text,/Onay/);
  await c.turn(cash,'Evet');
  assert.equal(actions,0);
  assert.match((await c.turn(pump,'Evet lütfen')).text,/Tamam/);
  await c.turn(pump,'Evet');
  assert.equal(actions,1);
  await c.turn(pump,'15 litre doldur');
  time=36000;
  assert.match((await c.turn(pump,'Evet')).text,/zaman/);
  await c.turn(pump,'15 litre doldur');
  order=6;
  assert.match((await c.turn(pump,'Evet')).text,/değişti/);
  assert.equal(actions,1);
});
test('bridge only sends memory to loopback and never needs room credentials',async()=>{
  let event;
  const b=npcLocalBridge({key:'code',fetchImpl:async(url,init)=>{event={url,init};return {ok:true,json:async()=>({reply:'Merhaba!'})};}});
  assert.equal((await b.reply('Pompacı',[{role:'user',text:'Merhaba'}])).reply,'Merhaba!');
  assert.equal(event.url,'http://127.0.0.1:8736/chat');
  assert.equal(event.init.credentials,'omit');
  assert.equal(JSON.parse(event.init.body).role,'Pompacı');
});
test('in-game speech drives the existing host fuel state, not a second payment path',()=>{
  const forecourt=readFileSync(new URL('../son-cikis/forecourt.js',import.meta.url),'utf8');
  const game=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(forecourt,/voiceWorkerServe\(task\)[\s\S]+?active\.id!==task\.id[\s\S]+?customerFuelAction\(sale,[^\n]+action:'take'/);
  assert.match(game,/if\(isOnlineGuest\(\)\|\|task\.target!==person\.key\|\|!localNpcReach\(person\)\)/);
});
test('NVIDIA needs an explicit opt-in after provider discovery, unlike an older local bridge',async()=>{
  const calls=[];
  const bridge=npcLocalBridge({key:'helper-token',fetchImpl:async(url,init)=>{
    calls.push([url,JSON.parse(init.body)]);
    return {ok:true,json:async()=>url.endsWith('/status')?{ready:true,provider:'nvidia'}:{reply:'Merhaba'}};
  }});
  await bridge.ready();
  const recent=[{role:'user',text:'Selam'}];
  await assert.rejects(bridge.reply('Pompacı',recent),/NVIDIA bağlantısına izin ver/);
  assert.equal(calls.length,1);
  bridge.allowNvidia();
  assert.equal((await bridge.reply('Pompacı',recent)).reply,'Merhaba');
  assert.deepEqual(calls[1][1],{role:'Pompacı',history:recent,protocol:2,nvidiaConsent:true});
});
