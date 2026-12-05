import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  createFriendIdentity,createFriendBook,createFriendTransport,signFriendMessage,verifyFriendMessage,
  friendPeerId,normalizeFriendCode,formatFriendCode
} from '../son-cikis/friends.mjs';
const sample='12ACDE1490CAFE179032';
test('friend code formatting round-trips and does not accept a room code',()=>{
  assert.equal(normalizeFriendCode(formatFriendCode(sample).toLowerCase()),sample);
  assert.equal(normalizeFriendCode('ABC123'),'');
});
test('same saved profile keeps its identity and signatures are addressed to exactly one friend',async()=>{
  const a=await createFriendIdentity(),b=await createFriendIdentity(),other=await createFriendIdentity();
  const reopened=await createFriendIdentity(a.exported);
  assert.equal(a.code,reopened.code);
  const envelope=await signFriendMessage(reopened,b.code,'request',{name:'Diyar'});
  assert.equal(await verifyFriendMessage(envelope,b.code,friendPeerId(a.code)),true);
  assert.equal(await verifyFriendMessage(envelope,other.code,friendPeerId(a.code)),false);
  assert.equal(await verifyFriendMessage(envelope,b.code,friendPeerId(other.code)),false);
  assert.equal(await verifyFriendMessage({...envelope,name:'Başka biri'},b.code,friendPeerId(a.code)),false);
  assert.equal(await verifyFriendMessage({...envelope,key:other.exported.publicKey},b.code,friendPeerId(a.code)),false);
});
test('friendship requires acceptance of an existing pending request and survives reopening',()=>{
  const a='ABCDEFGHIJ'; // This non-hex value is intentionally not a valid code.
  const b='BB222222222222222222';
  const c='CC333333333333333333';
  const left=createFriendBook(),right=createFriendBook();
  assert.equal(left.request(a),false);
  assert.equal(left.receive({id:'unsolicited',from:b,name:'B',kind:'accept',at:Date.now()}),'');
  assert.equal(left.friends.size,0);
  assert.equal(left.request(b),true);
  const queued=left.pending()[0];
  assert.equal(left.request(b),false);
  const request={...queued,from:c,name:'C'};
  assert.equal(right.receive(request),'request');
  assert.equal(right.receive(request),'');
  assert.equal(right.respond(c,true),true);
  assert.equal(right.friends.get(c).name,'C');
  assert.equal(left.acknowledge(queued.id,c),null);
  assert.equal(left.acknowledge(queued.id,b),'request');
  assert.equal(left.outgoing.get(b).delivered,true);
  assert.equal(left.receive({...right.pending()[0],from:b,name:'B'}),'accept');
  assert.equal(createFriendBook(left.save()).friends.get(b).name,'B');
  assert.equal(createFriendBook(right.save()).friends.get(c).name,'C');
});
test('requests can be queued across reload, but invites expire and only friends can invite',async()=>{
  const a=await createFriendIdentity(),b=await createFriendIdentity();
  let now=Date.now();
  const state=createFriendBook({},()=>now);
  state.request(b.code);
  assert.equal(createFriendBook(state.save(),()=>now).pending()[0].kind,'request');
  assert.equal(state.receive({id:'old-invite',from:b.code,name:'B',kind:'invite',room:'ABC123',at:now}),'');
  state.receive({id:'accepted',from:b.code,name:'B',kind:'accept',at:now});
  assert.ok(state.invite(b.code,'ABC123'));
  assert.equal(createFriendBook(state.save(),()=>now).pending().length,0);
  const invitation=await signFriendMessage(b,a.code,'invite',{name:'B',room:'ABC123',at:now});
  assert.equal(await verifyFriendMessage(invitation,a.code,friendPeerId(b.code),now),true);
  assert.equal(await verifyFriendMessage(invitation,a.code,friendPeerId(b.code),now+300001),false);
  assert.equal(state.receive(invitation),'invite');
  assert.equal(state.invites.get(b.code).room,'ABC123');
  now+=300001;
  state.pending();
  assert.equal(state.invites.size,0);
  assert.equal(state.remove(b.code),true);
  assert.equal(state.friends.size,0);
  assert.equal(state.pending()[0].kind,'remove');
});
test('transport verifies the signed request and its acknowledgement on one channel',async()=>{
  const {EventEmitter}=await import('node:events');
  const peers=new Map();
  class Conn extends EventEmitter{
    constructor(peer){super();this.peer=peer;this.open=false;}
    send(data){if(this.open)setImmediate(()=>this.other.emit('data',structuredClone(data)));}
    close(){
      this.open=false;this.other.open=false;
      this.emit('close');this.other.emit('close');
    }
  }
  class Peer extends EventEmitter{
    constructor(id){super();this.id=id;peers.set(id,this);setImmediate(()=>this.emit('open'));}
    connect(id){
      const target=peers.get(id);
      if(!target)return null;
      const local=new Conn(id),remote=new Conn(this.id);
      local.other=remote;remote.other=local;
      setImmediate(()=>{
        target.emit('connection',remote);local.open=remote.open=true;
        local.emit('open');remote.emit('open');
      });
      return local;
    }
    destroy(){peers.delete(this.id);this.emit('close');}
  }
  const a=await createFriendIdentity(),b=await createFriendIdentity(),received=[];
  const open=identity=>new Promise(resolve=>{
    const transport=createFriendTransport({Peer,identity,getName:()=>identity.code===a.code?'Diyar':'Ece',
      onOpen:()=>resolve(transport),onStatus:()=>{},onMessage:message=>received.push(message)});
  });
  const [left,right]=await Promise.all([open(a),open(b)]);
  try{
    const queue=createFriendBook();
    queue.request(b.code);
    const entry=queue.pending()[0];
    assert.equal(await left.send(entry),true);
    assert.equal(received.length,1);
    assert.equal(received[0].name,'Diyar');
    assert.equal(received[0].to,b.code);
  }finally{left.destroy();right.destroy();}
});

test('room chat normalizes and bounds text with per-sender throttling',async()=>{
  const {roomChatText,createRoomChatThrottle,ROOM_CHAT_LIMIT}=await import('../son-cikis/assets/station-scenery/room-chat.mjs');
  assert.equal(roomChatText(' <b>selam</b>\u202e\u0000 '),'<b>selam</b>');
  assert.equal([...roomChatText('📻'.repeat(400))].length,ROOM_CHAT_LIMIT);
  assert.equal(roomChatText({text:'x'}),'');
  let now=100;const t=createRoomChatThrottle(()=>now);
  assert.equal(t.allows('a'),true);assert.equal(t.allows('a'),false);
  assert.equal(t.allows('b'),true);
  now+=750;assert.equal(t.allows('a'),true);t.remove('a');assert.equal(t.allows('a'),true);
});

test('voice is receive-only by default, verifies roster and stops capture on reset',async()=>{
  const {createRoomVoice}=await import('../son-cikis/assets/station-scenery/room-chat.mjs');
  const {EventEmitter}=await import('node:events');
  class Media extends EventEmitter{
    constructor(id,metadata){super();this.peer=id;this.metadata=metadata;this.closed=false;this.open=false;}
    answer(...args){this.open=true;this.answerArgs=args;}
    close(){if(this.closed)return;this.closed=true;this.emit('close');}
  }
  const peer=new EventEmitter();peer.id='me';const calls=[];
  peer.call=(id,stream,{metadata})=>{const call=new Media(id,metadata);calls.push(call);return call;};
  const track={stopCount:0,stop(){this.stopCount++;}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  let captured=0;const events=[],timers=new Map();let serial=0;
  const voice=createRoomVoice({getMic:async()=>{captured++;return stream;},onAudio:(...a)=>events.push(a),
    schedule(fn){timers.set(++serial,fn);return serial;},cancel(id){timers.delete(id);}});
  voice.bind(peer,'123ABC');voice.roster(['me','friend']);
  assert.equal(captured,0);assert.equal(calls.length,0);
  const incoming=(id,room='123ABC',session='s1')=>new Media(id,{feature:'red-mesa-room-voice-v1',room,session});
  const stranger=incoming('stranger');peer.emit('call',stranger);
  assert.equal(stranger.answerArgs,undefined);
  const otherRoom=incoming('friend','999ABC');peer.emit('call',otherRoom);assert.ok(otherRoom.closed);
  const ally=incoming('friend');peer.emit('call',ally);
  assert.deepEqual(ally.answerArgs,[]);ally.emit('stream',stream);
  assert.deepEqual(events,[['friend',stream]]);
  const newer=incoming('friend','123ABC','s2');peer.emit('call',newer);
  assert.ok(ally.closed);voice.closeIncoming('friend','s1');assert.equal(newer.closed,false);
  voice.closeIncoming('friend','s2');assert.ok(newer.closed);
  await voice.toggleMic();
  assert.equal(captured,1);assert.deepEqual(calls.map(c=>c.peer),['friend']);
  voice.reset();
  assert.ok(stranger.closed&&calls[0].closed);assert.equal(track.stopCount,1);assert.equal(timers.size,0);
});
test('leaving while microphone permission is pending immediately stops any late stream',async()=>{
  const {createRoomVoice}=await import('../son-cikis/assets/station-scenery/room-chat.mjs');
  let resolve,stopped=false;
  const micPermission=new Promise(r=>{resolve=r;});
  const voice=createRoomVoice({getMic:()=>micPermission});
  voice.bind({id:'self',on(){}},'A12345');
  const permission=voice.toggleMic();voice.reset();
  const track={stop(){stopped=true;}};resolve({getAudioTracks:()=>[track],getTracks:()=>[track]});
  await permission;assert.equal(stopped,true);
});

test('Turkish NPC requests expose only fixed intents and target IDs', async()=>{
  const {classifyNpcPhrase,npcTalkRequest,npcReactionFrame}=await import('../son-cikis/assets/station-scenery/npc-interact.mjs');
  assert.equal(classifyNpcPhrase('Selam, nasılsın?'),'greet');
  assert.equal(classifyNpcPhrase('TEŞEKKÜRLER!'),'thanks');
  assert.equal(classifyNpcPhrase('Kolay gelsin, iyi çalışmalar.'),'pleasant');
  assert.equal(classifyNpcPhrase('Lütfen acele et.'),'rude');
  assert.equal(classifyNpcPhrase('Selam ama biraz çabuk ol.'),'rude');
  assert.equal(classifyNpcPhrase('Bu benim özel, paylaşılmayan cümlem.'),null);
  assert.deepEqual(npcTalkRequest('fuel-driver:14','thanks'),{target:'fuel-driver:14',intent:'thanks'});
  assert.equal(npcTalkRequest('other-player','greet'),null);
  assert.equal(npcTalkRequest('shop:customer-1','__proto__'),null);
  assert.equal(npcTalkRequest('cashier','Bu benim metnim.'),null);
  assert.notEqual(npcReactionFrame('annoyed',625).yaw,0);
  assert.notEqual(npcReactionFrame('happy',625).pitch,0);
  assert.ok(Math.abs(npcReactionFrame('happy',1450).pitch)<1e-9);
});
