import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createTurnSteps,turnAngle} from '../son-cikis/player-turn-steps.mjs';

test('wrapped yaw takes the short arc across both directions of the seam',()=>{
  const close=(f,g)=>assert.ok(Math.abs(f-g)<1e-8);
  close(turnAngle(Math.PI-.04,-Math.PI+.03),.07);
  close(turnAngle(-Math.PI+.03,Math.PI-.04),-.07);
  close(turnAngle(.42,.42+2*Math.PI*4),0);
});
test('both game paths layer turn feet only on stationary free standing poses',()=>{
  const entry=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const body=readFileSync(new URL('../son-cikis/local-player-body.mjs',import.meta.url),'utf8');
  assert.match(body,/turnSteps\.pose\(delta,turningAllowed&&!moving&&amount<\.025\)/);
  assert.match(body,/turnSteps\.restore\(\)/);
  assert.match(entry,/if\(canTurn\)remote\.turnSteps\?\.pose\(delta\)/);
  assert.match(entry,/!moving&&!seatedVisual&&!boarding&&!homeFrame&&!activeRescue/);
  assert.match(entry,/captureRemoteMixerPose\(remote\);[\s\S]*?if\(canTurn\)remote\.turnSteps/);
});
const THREE_DIR=process.env.THREE_MODULE_DIR,ASSETS=process.env.SON_CIKIS_CHARACTER_ASSETS;
const lib=THREE_DIR&&ASSETS?await import(pathToFileURL(resolve(THREE_DIR,'build/three.module.js'))):null;
const gltfLoader=lib?await import(pathToFileURL(resolve(THREE_DIR,'examples/jsm/loaders/GLTFLoader.js'))):null;
function nakedGlb(buf){
  const end=20+buf.readUInt32LE(12),json=JSON.parse(buf.subarray(20,end));
  for(const key of ['images','textures','samplers'])delete json[key];
  for(const material of json.materials||[])for(const row of [material,material.pbrMetallicRoughness||{}])
    for(const key of Object.keys(row))if(key.endsWith('Texture'))delete row[key];
  const s=JSON.stringify(json),chunk=Buffer.from(s.padEnd((s.length+3)&~3,' ')),header=Buffer.from(buf.subarray(0,20));
  header.writeUInt32LE(20+chunk.length+buf.length-end,8);header.writeUInt32LE(chunk.length,12);
  const clean=Buffer.concat([header,chunk,buf.subarray(end)]);
  return clean.buffer.slice(clean.byteOffset,clean.byteOffset+clean.byteLength);
}
test('native local and witness rigs alternate planted feet through 360° across ±π and restore the imported gait', {skip:!lib},async()=>{
  for(const [id,local,side] of [['office-worker',true,1],['gas-attendant-f',true,-1],['camper',false,1],['cashier',false,-1]]){
    const {scene:actor,animations}=await new gltfLoader.GLTFLoader().parseAsync(nakedGlb(await readFile(resolve(ASSETS,id+'.glb'))),'');
    const origin=new lib.Group();origin.add(actor);
    const mixer=new lib.AnimationMixer(actor);mixer.clipAction(animations.find(a=>a.name==='idle')).play();mixer.update(0);
    const keys=['Left','Right'].map(s=>actor.getObjectByName('mixamorig'+s+'Foot'));
    assert.ok(keys.every(Boolean),id+' has both genuine bones');
    const read=()=>keys.map(b=>b.getWorldPosition(new lib.Vector3()));
    const ground=(x,z)=>.025*x+.013*z;
    const steps=createTurnSteps(lib,actor,{groundAt:ground});
    let p0=null,last=null,phases=new Set(),supportError=0,peakLift=0,peakTransition=0,lead=null;
    for(let i=0;i<190;i++){
      steps.restore();mixer.update(1/60);
      // Use rewrapped world yaw and the same local-camera back offset.
      const raw=(i<12?3.14:3.14+side*Math.min((i-12)/132,1)*Math.PI*2);
      const turn=Math.atan2(Math.sin(raw),Math.cos(raw));
      if(local){
        origin.rotation.y=turn*.8;actor.rotation.y=turn*.2+Math.PI;
        actor.position.set(Math.sin(turn*.2)*.18,0,Math.cos(turn*.2)*.18);
      }else actor.rotation.y=turn+Math.PI;
      const f=steps.pose(1/60),p=read();
      if(f?.swingSide!==null&&f?.swingSide!==undefined){
        if(lead===null)lead=f.swingSide;
        phases.add(f.swingSide);peakLift=Math.max(peakLift,f.lift);
        const stance=1-f.swingSide;
        if(last?.swingSide===f.swingSide&&f.weight>.99&&last.weight>.99)
          supportError=Math.max(supportError,p[stance].distanceTo(p0[stance]));
      }
      if(p0)peakTransition=Math.max(peakTransition,Math.max(...p.map((p,j)=>p.distanceTo(p0[j]))));
      p0=p;last=f;
    }
    assert.equal(lead,side>0?0:1,id+' leads toward the actual turn');
    assert.deepEqual([...phases].sort(),[0,1],id+' alternates');
    assert.ok(peakLift>.065,id+' step visibly lifts '+peakLift);
    assert.ok(supportError<.026,id+' grounded support frame error '+supportError.toFixed(4));
    assert.ok(peakTransition<.12,id+' no jump across heading seam '+peakTransition.toFixed(4));
    assert.equal(last,null,id+' settles back to its native idle');
    steps.restore();mixer.update(0);
    const before=read();
    assert.equal(steps.pose(1/60,false),null);
    assert.deepEqual(read().map(x=>x.toArray()),before.map(x=>x.toArray()));
  }
});
