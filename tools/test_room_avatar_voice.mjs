import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomAvatarVoice,createRoomVoiceMeters,roomVoiceRms,stepRoomVoiceEnvelope} from '../son-cikis/room-avatar-voice.mjs';
import {createRoomVoice} from '../son-cikis/assets/station-scenery/room-chat.mjs';

function stream(amp=.075){
  const track={readyState:'live',muted:false,enabled:true,stops:0,stop(){this.stops++;this.readyState='ended';}};
  return {amp,track,getAudioTracks:()=>[track],getTracks:()=>[track]};
}
function fakeAudio(){
  const stats={created:0,reads:0,disconnects:0,zero:[]};
  const node=source=>({source,connect(next){next.source=this.source;},disconnect(){stats.disconnects++;}});
  const context={
    state:'running',destination:{},
    createMediaStreamSource(source){stats.created++;return node(source);},
    createAnalyser(){return {...node(),getFloatTimeDomainData(data){stats.reads++;for(let i=0;i<data.length;i++)data[i]=this.source.amp*Math.sin(i*.509);}};},
    createGain(){const gain={value:1};stats.zero.push(gain);return {...node(),gain};}
  };
  return {context,stats};
}
const drive=(m,id,start,end)=>{let last;for(let t=start;t<=end;t+=42)last=m.read(id,t);return last;};
test('only actual voiced room audio opens the envelope; dc, silence and soft noise do not',()=>{
  assert.equal(roomVoiceRms(new Float32Array(512).fill(.09)),0);
  let state={};for(let i=0;i<9;i++)state=stepRoomVoiceEnvelope(state,.004,.042);
  assert.equal(state.active,false);
  for(let i=0;i<6;i++)state=stepRoomVoiceEnvelope(state,.09,.042);
  assert.ok(state.active&&state.level>.63);
  for(let i=0;i<11;i++)state=stepRoomVoiceEnvelope(state,0,.042);
  assert.equal(state.active,false);assert.equal(state.level,0);
});
test('consented tracks are tapped silently, rate-limited, muted independently and never stopped by the meter',()=>{
  const {context,stats}=fakeAudio(),m=createRoomVoiceMeters(()=>context);
  assert.equal(m.read('friend',40),0);assert.equal(stats.created,0);
  const local=stream(),other=stream();
  assert(m.voiceStream('friend',other));
  assert(m.voiceStream('me',local,{local:true}));
  assert.ok(drive(m,'friend',100,500)>.4);
  assert.ok(drive(m,'me',100,500)>.4);
  const reads=stats.reads;
  for(let i=0;i<10;i++)m.read('me',485);
  assert.equal(stats.reads,reads);
  assert.equal(stats.created,2);assert.ok(stats.zero.every(g=>g.value===0));
  m.setMuted(true);assert.equal(m.read('friend',600),0);
  assert.ok(m.read('me',600)>.4);assert.equal(stats.disconnects,3);
  assert.equal(other.track.stops,0);
  m.setMuted(false);
  other.track.muted=true;
  assert.equal(m.read('friend',660),0);
  other.track.muted=false;assert.ok(drive(m,'friend',710,980)>.4);
  other.track.enabled=false;assert.equal(m.read('friend',1000),0);
  m.voiceStream('friend',null);m.voiceStream('friend',null);
  m.reset();m.reset();
  assert.equal(stats.disconnects,stats.created*3);
  assert.equal(other.track.stops+local.track.stops,0);
});
test('the guest model animates only on incoming voice, closes on quiet/mute/unavailable audio and disposes once',()=>{
  const {context}=fakeAudio(),frames=[],closed=[];
  const face={
    apply(avatar,frame){frames.push({avatar,...frame});return true;},
    dispose(avatar){closed.push(avatar);}
  };
  const m=createRoomAvatarVoice({getAudio:()=>context,faceController:face});
  const avatar={visible:true},guest=stream(.090);
  assert.equal(m.pose('room-guest',avatar,40),false);assert.equal(frames.length,0);
  m.voiceStream('room-guest',guest);
  for(let t=100;t<400;t+=42)m.pose('room-guest',avatar,t);
  assert.ok(frames.at(-1).speaking&&frames.at(-1).speechLevel>.4);
  guest.amp=0;
  for(let t=400;t<870;t+=42)m.pose('room-guest',avatar,t);
  assert.equal(frames.at(-1).speaking,false);
  assert.equal(frames.at(-1).speechLevel,0);
  guest.amp=.09;
  for(let t=1000;t<1350;t+=42)m.pose('room-guest',avatar,t);
  assert.ok(frames.at(-1).speaking);
  m.setMuted(true);m.pose('room-guest',avatar,1360);
  assert.equal(frames.at(-1).speaking,false);
  m.setMuted(false);
  for(let t=1500;t<1860;t+=42)m.pose('room-guest',avatar,t);
  assert.ok(frames.at(-1).speaking);
  context.state='suspended';m.pose('room-guest',avatar,1890);
  assert.equal(frames.at(-1).speechLevel,0);
  m.reset();m.dispose(avatar);m.dispose(avatar);
  assert.deepEqual(closed,[avatar]);
});
test('room chat reports existing media and never obtains a microphone until its existing user toggle',async()=>{
  const events=[],peerSignals=new Map(),tracks=stream();
  let asks=0,calls=0;
  const wire=createRoomVoice({getMic:async()=>{asks++;return tracks;},onLocalStream:(...args)=>events.push(args),
    onAudio:(...args)=>events.push(args),schedule:()=>0,cancel(){}});
  const peer={id:'host',on:(n,fn)=>peerSignals.set(n,fn),off:n=>peerSignals.delete(n),call:()=>{calls++;return {on(){},close(){},open:true};}};
  wire.bind(peer,'SALE');wire.roster(['traveller']);
  assert.equal(asks,0);
  const handlers={},remote=stream();
  const call={peer:'traveller',metadata:{feature:'red-mesa-room-voice-v1',room:'SALE',session:'abc'},on:(n,fn)=>handlers[n]=fn,answer(){},close(){}};
  peerSignals.get('call')(call);handlers.stream(remote);
  assert.deepEqual(events,[['traveller',remote]]);assert.equal(asks,0);
  await wire.toggleMic();
  assert.equal(asks,1);assert.equal(calls,1);
  assert.deepEqual(events.at(-1),['host',tracks]);
  wire.reset();wire.reset();
  assert.deepEqual(events.slice(-2),[['host',null],['traveller',null]]);
  assert.equal(tracks.track.stops,1);assert.equal(remote.track.stops,0);
});
