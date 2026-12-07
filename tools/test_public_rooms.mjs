import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {normalizePublicRoom,createPublicRoomTable,hostPublicRoom,fetchPublicRooms,DIRECTORY_TTL} from '../son-cikis/public-rooms.mjs';
import {ROOM_MAX_PLAYERS} from '../son-cikis/assets/station-scenery/room-chat.mjs';

const pause=ms=>new Promise(r=>setTimeout(r,ms));
const row=(code,count)=>({code,name:'Diyar',count});
function fakePeerNetwork(){
  let idGenerator=0;
  const peers=new Map();
  class Link extends EventEmitter{
    constructor(owner,peer,metadata){super();this.owner=owner;this.peer=peer;this.metadata=metadata;this.open=false;this.ended=false;}
    send(message){if(!this.open||this.ended)throw Error('closed');const other=this.other;queueMicrotask(()=>{if(!other.ended)other.emit('data',structuredClone(message));});}
    close(){if(this.ended)return;this.ended=true;this.open=false;this.owner.links.delete(this);this.emit('close');this.other?.close();}
  }
  class Peer extends EventEmitter{
    constructor(id){super();this.id=id??'browser-'+(++idGenerator);this.links=new Set();this.open=false;
      queueMicrotask(()=>{
        if(this.destroyed)return;
        if(peers.has(this.id)){this.emit('error',{type:'unavailable-id'});this.destroy();return;}
        peers.set(this.id,this);this.open=true;this.emit('open',this.id);
      });
    }
    connect(id,{metadata}={}){
      const link=new Link(this,id,metadata);this.links.add(link);
      queueMicrotask(()=>{
        if(link.ended)return;
        const target=peers.get(id);
        if(!target){this.emit('error',{type:'peer-unavailable'});return;}
        const other=new Link(target,this.id,metadata);target.links.add(other);other.other=link;link.other=other;
        target.emit('connection',other);
        if(!link.ended){other.open=link.open=true;other.emit('open');link.emit('open');}
      });
      return link;
    }
    destroy(){
      if(this.destroyed)return;this.destroyed=true;this.open=false;
      if(peers.get(this.id)===this)peers.delete(this.id);
      [...this.links].forEach(link=>link.close());this.emit('close');
    }
  }
  return {Peer,peers};
}

test('listing accepts only matching room identities, reports fullness and expires stale rows',()=>{
  let time=30;
  const table=createPublicRoomTable(()=>time),a={},b={};
  assert.equal(ROOM_MAX_PLAYERS,8);
  assert.equal(normalizePublicRoom(row('ABCDEF',9)),null);
  assert.equal(normalizePublicRoom(row('A/CDEF',3)),null);
  assert.equal(table.announce('rm-xbcdef',row('ABCDEF',4),a),false);
  assert.equal(table.announce('rm-abcdef',row('ABCDEF',8),a),true);
  assert.equal(table.announce('rm-ghijkl',row('GHIJKL',3),b),true);
  assert.deepEqual(table.rows().map(x=>x.code),['GHIJKL','ABCDEF']);
  time+=400;
  assert.equal(table.announce('rm-ghijkl',row('GHIJKL',4),a),true);
  table.remove('rm-ghijkl',b); // a superseded connection closing cannot delist a new heartbeat
  assert.equal(table.rows()[0].count,4);
  time+=DIRECTORY_TTL-300;
  assert.deepEqual(table.rows(),[row('GHIJKL',4)]);
  table.remove('rm-ghijkl',a);
  assert.deepEqual(table.rows(),[]);
});

test('a stranger lists two opted-in hosts, sees fullness, and a new director takes over',async()=>{
  const {Peer}=fakePeerNetwork(),directory='local-test-directory';
  const A=new Peer('rm-aaaaaa'),B=new Peer('rm-bbbbbb'),privateRoom=new Peer('rm-cccccc');
  let a,b,count=4;
  try{
    await pause(0);
    const opts={Peer,directory,heartbeat:20,retry:15,lease:40};
    a=hostPublicRoom({...opts,roomPeer:A,getRoom:()=>row('AAAAAA',1)});
    b=hostPublicRoom({...opts,roomPeer:B,getRoom:()=>row('BBBBBB',count)});
    const list=()=>fetchPublicRooms({Peer,directory,timeout:80});
    await pause(10);
    assert.deepEqual(await list(),[row('BBBBBB',4),row('AAAAAA',1)]);
    count=8;b.update();
    assert.deepEqual(await list(),[row('AAAAAA',1),row('BBBBBB',8)]);
    a.stop();A.destroy();await pause(40);
    assert.deepEqual(await list(),[row('BBBBBB',8)]);
    b.stop();B.destroy();await pause(20);
    assert.deepEqual(await list(),[]);
  }finally{a?.stop();b?.stop();A.destroy();B.destroy();privateRoom.destroy();}
});

test('cancelled list opens no peers and a private-room click never starts advertising',async()=>{
  const {Peer,peers}=fakePeerNetwork();
  await assert.rejects(fetchPublicRooms({Peer,signal:AbortSignal.abort()}),/aborted/);
  assert.equal(peers.size,0);
  const html=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(html,/if\(listed&&!fromSave\)startPublicRoom\(peer\)/);
  assert.match(html,/getElementById\('create-room'\).addEventListener\('click',\(\)=>createOnlineRoom\(\)\)/);
  assert.match(html,/joinOnlineRoom\(\{publicListing:true\}\)/);
  assert.match(html,/if\(online.publicJoin\)\{online.publicJoin=false;clearTimeout\(publicJoinTimer\);startGame\('guest'\);\}/);
  assert.match(html,/title\.textContent=row\.name/);
});

test('production host admission allows host plus seven guests and rejects the next via normal join',async()=>{
  const html=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const take=name=>html.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'))[0];
  const admitted=new Map(),connections=new Map(),acceptedChatPeers=new WeakSet(),timers=[];
  const online={connections,remotePlayers:admitted,monitorLocks:{}};
  const env={online,acceptedChatPeers,MAX_PLAYERS:ROOM_MAX_PLAYERS,SPAWN_POSITION:{x:1,y:0,z:2},SPAWN_YAW:0,
    updateRemotePlayer:p=>admitted.set(p.id,p),sendConnection:(c,m)=>c.send(m),
    localPlayerState:()=>({id:'host'}),snapshotAllPlayers:()=>[...admitted.values()],
    snapshotSharedWorldState:()=>({}),updateRemoteCount:()=>{},publishRoomVoiceRoster:()=>{},
    roomChatThrottle:{remove(){}},releaseMonitorLocksForPeer(){},removeRemotePlayer:id=>admitted.delete(id),
    setTimeout:fn=>timers.push(fn),clearTimeout(){}};
  const build=new Function(...Object.keys(env),
    take('hostHandleMessage')+take('attachHostConnection')+take('sendToAllGuests')+';return attachHostConnection;');
  const attach=build(...Object.values(env));
  const make=id=>Object.assign(new EventEmitter(),{peer:id,inbox:[],send(m){this.inbox.push(m);},close(){this.emit('close');}});
  const roster=Array.from({length:9},(_,i)=>make('guest-'+i));
  roster.forEach(attach);
  // Waiters do not consume seats. A ninth connection also stays unadmitted.
  for(let i=0;i<8;i++)roster[i].emit('data',{type:'join',player:{name:'Oyuncu'}});
  assert.equal(admitted.size,7);
  assert.equal(roster[6].inbox.find(m=>m.type==='welcome').players.length,7);
  assert.equal(roster[7].inbox.at(-1).type,'room-full');
  assert.equal(roster[8].inbox.length,0);
  roster[0].emit('data',{type:'leave'});
  roster[8].emit('data',{type:'join'});
  assert.equal(admitted.size,7);assert.equal(roster[8].inbox[0].type,'welcome');
});
