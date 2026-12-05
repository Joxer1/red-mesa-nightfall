import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRoomJoin,roomCodeFromInput} from '../son-cikis/room-connect.mjs';
test('room code and shared link route to exactly one six-character room',()=>{
  assert.equal(roomCodeFromInput(' ab-c123 '),'ABC123');
  assert.equal(roomCodeFromInput('https://example.org/son-cikis/?v=7&oda=ab347t'),'AB347T');
  assert.equal(roomCodeFromInput('https://example.org/son-cikis/'),'');
  assert.equal(roomCodeFromInput('LLABC123'),'');
});
function rig(){
  let id=0;
  const time=new Map(),conn=[],status=[],data=[],join=[];
  class Connection extends EventEmitter {close(){this.closed=true;this.emit('close');}}
  const peer={connect(name){assert.equal(name,'rm-abc123');const c=new Connection();conn.push(c);return c;}};
  const client=createRoomJoin({peer,roomId:'rm-abc123',sendJoin:c=>join.push(c),onStatus:s=>status.push(s),onData:m=>data.push(m),
    onConnection:()=>{},schedule:f=>{time.set(++id,f);return id;},cancel:i=>time.delete(i)});
  const tick=()=>{const entry=time.entries().next().value;time.delete(entry[0]);entry[1]();};
  return {time,conn,status,join,data,client,tick};
}
test('retry abandons dead connections and waits for a real game welcome',()=>{
  const {client,conn,join,status,data,time,tick}=rig();
  client.start();
  client.peerError({type:'peer-unavailable'});
  assert.ok(conn[0].closed);
  assert.deepEqual(status,['retry']);
  tick();conn[1].emit('open');
  conn[0].emit('data',{type:'welcome'});
  conn[1].emit('data',{type:'state'});
  assert.equal(data.length,0);
  conn[1].emit('data',{type:'welcome'});
  conn[1].emit('data',{type:'state'});
  assert.deepEqual(data.map(x=>x.type),['welcome','state']);
  assert.deepEqual(join,[conn[1]]);
  assert.equal(time.size,0);
});
test('no welcome is bounded; full rooms and cancelled attempts never retry',()=>{
  const r=rig();r.client.start();r.conn[0].emit('open');
  r.tick();r.tick();r.tick();r.tick();r.tick();
  assert.equal(r.status.at(-1),'blocked');assert.equal(r.time.size,0);
  const f=rig();f.client.start();f.conn[0].emit('data',{type:'room-full'});f.client.stop();
  assert.deepEqual(f.data,[{type:'room-full'}]);assert.equal(f.time.size,0);
});
