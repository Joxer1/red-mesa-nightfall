import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {MOP_GRIPS,MOP_RANGES,garageMopDock,mopStroke,mopDropFrame,mopTileProgress,mopScrubFrame} from '../son-cikis/mop-cleaning.mjs';
import {createMarketCleanup,syncMarketCleanup} from '../son-cikis/market-cleanup.mjs';
import {firstPersonHandData,MOP_HAND_CENTER} from '../son-cikis/first-person-hand.mjs';

test('photo corner keeps the wringer footprint inside both depot walls',()=>{
  const c=garageMopDock(-6.95,8.77);
  assert.ok(c.x-.23>-6.95+.2&&c.z+.19<8.77-.15);
});
test('sponge stays planted during an overlapping figure-eight, lifts only at its ends',()=>{
  const origin={x:0,z:0},spot={x:0,z:.72};
  const phases=[0,.14,.23,.32,.41,.50,.59,.68,.77,.86,1];
  const frames=phases.map(mopScrubFrame);
  assert.ok(frames[0].floorContact===0&&frames.at(-1).floorContact===0);
  assert.ok(frames.slice(1,-1).every(f=>f.floorContact===1&&f.tracks));
  const head=frames.map(f=>mopStroke(origin,spot,f));
  assert.ok(head.some(f=>f.x<-.2)&&head.some(f=>f.x>.2));
  assert.ok(head.slice(1,-1).every(f=>f.lift===0&&f.tilt<.64));
  assert.equal(mopTileProgress(origin,spot,20,20,.8),0);
  assert.ok(mopTileProgress(origin,spot,0,.72,.50)>.9);
  const grid=Array.from({length:35},(_,i)=>mopTileProgress(origin,spot,((i%7)-3)*.084,.72+(Math.floor(i/7)-2)*.07,.86));
  assert.ok(grid.filter(p=>p>.5).length>=29);
  assert.ok(MOP_GRIPS.right-MOP_GRIPS.left>.16&&MOP_RANGES.shaftRadius===.016);
  for(const side of ['left','right']){
    const shape=firstPersonHandData(side,'mop');
    assert.notDeepEqual(shape.position,firstPersonHandData(side,'flashlight').position);
    assert.equal(shape.paths.length,6);
    assert.ok(shape.paths[1].some(r=>Math.abs(r[2]-MOP_HAND_CENTER[2])<.026));
  }
});
test('drop falls and bounces, shares the host landing point and docks after ten seconds',()=>{
  const first=mopDropFrame(0),settled=mopDropFrame(.95);
  assert.ok(first.lift>.19&&settled.lift<.001);
  assert.ok(mopDropFrame(.28).lift>0&&settled.tilt===Math.PI*.5);
  const home={x:0,y:0,z:0},spot={x:0,y:0,z:1,id:'floor',kind:'mop'};
  const player={x:0,y:0,z:.4,yaw:Math.PI,dropTarget:{x:.3,y:.02,z:.5}};
  const world=createMarketCleanup({fresh:true,mopHome:home,spots:[spot]});
  assert.equal(world.useMop('host','take',player,0),true);
  assert.equal(world.start('host',spot.id,player,.5).ok,true);
  assert.deepEqual(syncMarketCleanup(null,world.snapshot(1),28).actions[0].origin,{x:0,y:0,z:.4});
  assert.equal(world.useMop('host','drop',player,1),false,'cannot drop during a reserved scrub');
  world.tick(1.1,()=>({...player,z:8}));
  assert.equal(world.useMop('host','drop',player,1.2),true);
  const g=syncMarketCleanup(null,world.snapshot(1.3),31).mop;
  assert.equal(g.state,'dropped');assert.equal(g.x,.3);assert.equal(g.motion.kind,'drop');assert.equal(g.yaw,Math.PI);
  assert.equal(world.tick(11.01,()=>player).length,0);
  assert.equal(world.tick(11.21,()=>player)[0].mop,true);
  assert.equal(world.snapshot(11.21).mop.state,'home');
});
test('both self-contained assets are shipped and preserve licensed animated component names',async()=>{
  const parse=async name=>{
    const raw=await readFile(new URL('../son-cikis/assets/station-scenery/market-setup/'+name,import.meta.url));
    assert.equal(raw.toString('ascii',0,4),'glTF');
    const json=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
    assert.ok(json.buffers[0].uri===undefined);
    return json.nodes.map(n=>n.name);
  };
  const mop=await parse('sponge-floor-mop.glb'),bucket=await parse('mop-wringer-bucket.glb');
  assert.ok(mop.includes('Wide absorbent sponge')&&mop.includes('Rubber hand grip'));
  assert.ok(bucket.includes('Wringer squeeze handle')&&bucket.includes('Open mop-bucket shell'));
});
