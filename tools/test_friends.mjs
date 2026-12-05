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

test('an invite can be acknowledged again after a lost receipt, but only for an accepted friend',async()=>{
  const a=await createFriendIdentity(),b=await createFriendIdentity();
  const state=createFriendBook();
  const entry=await signFriendMessage(b,a.code,'invite',{room:'ABC123'});
  assert.equal(state.receive(entry),'');
  state.request(b.code);
  state.receive(await signFriendMessage(b,a.code,'accept'));
  assert.equal(state.receive(entry),'invite');
  assert.equal(state.receive(entry),'invite-duplicate');
  assert.equal(state.invites.get(b.code).room,'ABC123');
  state.remove(b.code);
  assert.equal(state.receive(entry),'');
});
