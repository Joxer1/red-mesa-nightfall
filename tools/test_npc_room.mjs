import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNpcRoomHost,createNpcRoomGuest} from '../son-cikis/assets/station-scenery/npc-room.mjs';
const id='a'.repeat(24), target='cashier';
const message=(more={})=>({type:'room-npc-submit',id,target,text:'Nasılsın?',consent:true,...more});
const alice={peer:'alice'},bob={peer:'bob'}, outsider={peer:'alice'};
function fixture(reply=async()=>({reply:'İyiyim.'})){
  let time=0, share=true, near=true, provider='nvidia';
  const sent=[],calls=[];
  const bridge={get provider(){return provider;},reply:(...args)=>{calls.push(args);return reply(...args);}};
  const host=createNpcRoomHost({allowed:c=>share&&[alice,bob].includes(c),lookup:()=>near?'Kasiyer':null,
    bridge:()=>bridge,deliver:(c,m)=>sent.push([c,m]),now:()=>time});
  return {host,sent,calls,time:v=>time=v,share:v=>share=v,near:v=>near=v,provider:v=>provider=v};
}
test('relay rejects unadmitted connections and invalid, far or unconsented turns without NVIDIA calls',async()=>{
  const s=fixture();
  await s.host.submit(outsider,message());
  await s.host.submit(alice,message({consent:false}));
  await s.host.submit(alice,message({target:'fake'}));
  await s.host.submit(alice,message({text:'x'.repeat(121)}));
  s.provider('ollama');await s.host.submit(alice,message());s.provider('nvidia');
  s.share(false);await s.host.submit(alice,message());s.share(true);
  s.near(false);await s.host.submit(alice,message());
  assert.equal(s.calls.length,0);
  assert.deepEqual(s.sent,[[alice,{type:'room-npc-result',id,status:'far'}]]);
});
test('reply is direct to sender; histories by peer, and no packet echoes secrets, audio, role, or instructions',async()=>{
  const s=fixture();
  await s.host.submit(alice,message({text:'Birinci.',key:'never send me',audio:'no',role:'no'}));
  await s.host.submit(bob,message({text:'İkinci.'}));
  s.time(11000);
  await s.host.submit(alice,message({text:'Üçüncü.'}));
  assert.deepEqual(s.calls.map(([role,history])=>[role,history.map(h=>h.text)]),[
    ['Kasiyer',['Birinci.']],['Kasiyer',['İkinci.']],['Kasiyer',['Birinci.','İyiyim.','Üçüncü.']]]);
  assert.deepEqual(s.sent.map(([c,m])=>[c,Object.keys(m),m.text]),[
    [alice,['type','id','status','text'],'İyiyim.'],[bob,['type','id','status','text'],'İyiyim.'],
    [alice,['type','id','status','text'],'İyiyim.']]);
});
test('cooldown is retained on reconnect and toggle; hourly cap stops real calls',async()=>{
  const s=fixture();
  await s.host.submit(alice,message());
  s.host.remove(alice.peer);s.host.reset();await s.host.submit(alice,message());
  assert.equal(s.sent.at(-1)[1].status,'wait');
  for(let i=1;i<60;i++){s.time(i*11000);assert.equal(await s.host.submit(alice,message()),true);}
  s.time(670000);await s.host.submit(alice,message());
  assert.equal(s.calls.length,60);
  assert.equal(s.sent.at(-1)[1].status,'limit');
});
test('revoking sharing or leaving cancels upstream and suppresses late replies',async()=>{
  let resolve;
  const s=fixture(()=>new Promise(r=>resolve=r));
  const turn=s.host.submit(alice,message());
  s.share(false);s.host.reset();
  assert.equal(s.calls[0][2].aborted,true);
  resolve({reply:'should not be sent'});
  assert.equal(await turn,false);
  assert.deepEqual(s.sent,[]);
});
test('guest opt-in, matching result id, toggle revocation and no sent audio',async()=>{
  const sent=[];
  const c=createNpcRoomGuest({send:m=>(sent.push(m),true),makeId:()=>id,timeout:1000});
  const signal=new AbortController().signal;
  c.offer(true);
  assert.equal(await c.ask(target,'Selam',signal),null);
  c.allow(true);
  const response=c.ask(target,'Selam',signal);
  c.receive({status:'ok',id:'b'.repeat(24),text:'Ignored'});
  c.receive({status:'ok',id,text:'Hoş geldin.'});
  assert.deepEqual(await response,{text:'Hoş geldin.',matchedVoice:false});
  assert.deepEqual(sent,[{type:'room-npc-submit',id,target,text:'Selam',consent:true}]);
  const pending=c.ask(target,'Burada mısın?',signal);
  c.offer(false);
  await assert.rejects(pending,/kapandı/);
  c.offer(true);
  assert.equal(c.permitted(),false);
});
