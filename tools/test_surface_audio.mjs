import test from 'node:test';
import assert from 'node:assert/strict';
import {createSurfaceMap,tireContactMix,tireSurfaceLevels,synthSurfaceSamples,createSurfaceFootsteps} from '../son-cikis/surface-audio.mjs';
import {redCarSoundFrame,createRedCarSound} from '../son-cikis/assets/station-scenery/red-car-audio.mjs';

const layout={items:[
  {part:'ground-tile',position:[0,0,0],params:{width:10,length:6,surface:'gravel'}},
  {part:'ground-tile',position:[0,0,-8],rotY:90,params:{width:4,length:8,surface:'grass'}},
  {part:'convenience-store',position:[0,0,0],params:{width:3,depth:2}},
]};
const road={west:-60,east:60,z:8,width:8};
test('sound uses rotated turf, tile indoors, gravel, continuous highway and sand runout',()=>{
  const surface=createSurfaceMap(layout,road);
  assert.equal(surface(0,0,true),'tile');
  assert.equal(surface(0,0),'gravel');
  assert.equal(surface(3,-8),'grass');
  assert.equal(surface(0,-11.5),'sand');
  assert.equal(surface(-59.8,8),'asphalt');
  assert.equal(surface(-60.1,8),'sand');
  assert.equal(surface(30,3.9),'sand');
});
test('contact mixes four tire patches and distinguishes rolling from hard braking',()=>{
  const surface=createSurfaceMap(layout,road);
  assert.deepEqual(tireContactMix({x:30,z:4,yaw:Math.PI/2},surface),{asphalt:.5,sand:.5});
  const mixed=tireSurfaceLevels({speed:11,skid:.22},{asphalt:.5,sand:.5});
  assert.ok(mixed.sand.roll>mixed.asphalt.roll);
  assert.equal(mixed.sand.skid,.11);
  const grass=tireSurfaceLevels({speed:-8},{grass:1}).grass;
  assert.ok(grass.roll>.025&&grass.skid===0,'coasting/reversing still rolls with no skid');
  assert.deepEqual(tireSurfaceLevels({speed:12,skid:.9,disabled:true},{sand:1}),{});
  assert.deepEqual(tireSurfaceLevels({speed:.06},{sand:1}),{});
  const source={x:0,z:0};
  const state={speed:13,braking:1};
  const close=redCarSoundFrame(state,source,{x:3,z:0});
  const left=redCarSoundFrame(state,source,{x:-6,z:0});
  assert.ok(close.skid>.12&&close.pan<0&&left.pan>0);
  assert.equal(redCarSoundFrame(state,source,{x:43,z:0}).gain,0);
});
test('each surface foley is different, bounded and fades without a hard seam',()=>{
  for(const mode of ['step','roll','skid']){
    const samples=['sand','grass','asphalt','gravel'].map(kind=>synthSurfaceSamples(22050,kind,mode));
    for(const [i,array] of samples.entries()){
      assert.ok(array.some(v=>Math.abs(v)>.055));
      assert.ok(array.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
      assert.equal(array.at(-1),0);
      if(mode!=='step')assert.ok(array[0]===0);
      if(i)assert.notDeepEqual(array.subarray(300,450),samples[i-1].subarray(300,450));
    }
  }
});
function fakeAudio(){
  const starts=[],dest={};let stopped=0;
  const param=()=>({value:0,setTargetAtTime(v){this.value=v;}});
  const node=()=>({connect(){},disconnect(){}});
  const ctx={state:'running',currentTime:1,destination:dest,createBuffer:(_ch,len)=>({len,data:new Float32Array(len),getChannelData(){return this.data;}}),
    createGain:()=>({...node(),gain:param()}),
    createStereoPanner:()=>({...node(),pan:param()}),
    createBufferSource:()=>({...node(),playbackRate:param(),start(){starts.push(this)},stop(){stopped++;this.onended?.();}})};
  return {ctx,starts,stopped:()=>stopped};
}
test('near moving observers get one rolling loop, silent parked and cleaned up out of range',()=>{
  const {ctx,starts,stopped}=fakeAudio(),listener={x:-3,z:0};
  const car=createRedCarSound({getContext:()=>ctx,getListener:()=>listener,surfaceAt:()=> 'sand'});
  const pose={x:0,z:0,yaw:0};
  car.update(.016,{speed:0},pose);
  assert.equal(starts.length,0);
  for(let i=0;i<20;i++)car.update(.016,{speed:11},pose);
  assert.equal(starts.filter(x=>x.loop).length,1);
  listener.x=100;car.update(.016,{speed:11},pose);
  assert.equal(stopped(),1);
  const play=createSurfaceFootsteps(()=>ctx);
  assert.equal(play('grass'),true);assert.equal(starts.at(-1).loop,undefined);
  ctx.state='suspended';assert.equal(play('asphalt'),false);
});
