
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const repo=fileURLToPath(new URL('../son-cikis/',import.meta.url));
const assets=resolve(process.argv[2]||repo+'assets/polymolly');
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const gradient={addColorStop(){}};
globalThis.document={createElement:()=>({getContext:()=>new Proxy({},{get:(_o,key)=>key.startsWith('create')?()=>gradient:()=>{},set:()=>true})})};
const {campBootTrack}=await import('../son-cikis/camp-grounded-gait.mjs');
const {createDesertRoutineView}=await import('../son-cikis/desert-routines-view.mjs');
const {createCampDay,campFrame,planCampMap}=await import(pathToFileURL(repo+'desert-routines.mjs').href);
const {createDesertHeightfield}=await import(pathToFileURL(repo+'station-scenery.mjs').href);
const {stationRoadPlan}=await import(pathToFileURL(repo+'station-traffic.mjs').href);
const layout=JSON.parse(fs.readFileSync(assets+'/gas-station-diner.json'));
const road=stationRoadPlan(layout);
const hf=createDesertHeightfield({minX:road.west-20,maxX:road.east+20,minZ:-100,maxZ:120},road,null);
const groundAt=(x,z)=>hf.walkHeightAt(x,z);
const map=planCampMap(road,()=>false,groundAt);
assert.ok(map);
const day=0,profile=1,mode=0;
const seed=Array.from({length:40},(_,i)=>i).find(s=>createCampDay(map,s,day,{profile,surveyMode:mode}).some(p=>p.activity==='chase'));
const dayPlan=createCampDay(map,seed,day,{profile,surveyMode:mode});
const utf8=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
const packed={};
for(const id of ['camper','camper-f'])packed[id]=fs.readFileSync(assets+'/characters/'+id+'.glb');
function bonesOf(o){const b={};o.traverse(n=>{if(n.isBone)b[n.name.toLowerCase().replace('mixamorig','')]=n;});return b;}
function swing(b,c,target,w){
  const at=b.getWorldPosition(new THREE.Vector3());
  const old=c.getWorldPosition(new THREE.Vector3()).sub(at),desired=target.clone().sub(at);
  if(old.lengthSq()<1e-8||desired.lengthSq()<1e-8)return;
  const q=new THREE.Quaternion().setFromUnitVectors(old.normalize(),desired.normalize()).multiply(b.getWorldQuaternion(new THREE.Quaternion()));
  if(b.parent)q.premultiply(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
  b.quaternion.slerp(q,w);b.updateWorldMatrix(true,true);
}
function footMesh(o,side){
  const nm=side==='left'?'_L':'_R';return ['foot','toe'].map(name=>o.getObjectByName(name+nm));
}
const point=new THREE.Vector3();
const shoe=(o,side)=>Math.min(...footMesh(o,side).map(m=>{
 let min=Infinity;
 for(let i=0;i<m.geometry.getAttribute('position').count;i++){
  m.getVertexPosition(i,point).applyMatrix4(m.matrixWorld);
  min=Math.min(min,point.y-groundAt(point.x,point.z));
 }
 return min;
}));
async function rig(factory){
 const layer=new THREE.Group(),models={};
 for(const id of Object.keys(packed))models[id]=await new GLTFLoader().parseAsync(utf8(packed[id]),'');
 const slots=[];
 const setAnimation=(o,clip)=>{
  const ctl=o.userData.animationController;
  const a=ctl.mixer.clipAction(ctl.clips.find(c=>c.name===clip));
  ctl.current?.stop();a.reset().play();ctl.current=a;
 };
 const view=factory({THREE,root:layer,loader:{load(){}},map,groundAt,createActor:([id])=>{
  const {scene,animations}=models[id];const mixer=new THREE.AnimationMixer(scene);
  scene.userData.animationController={mixer,clips:animations};
  const box=new THREE.Box3().setFromObject(scene);const lift=.012-box.min.y;
  scene.userData.characterGroundOffsetY=lift>.008&&lift<.12?lift:0;
  slots.push(scene);layer.add(scene);setAnimation(scene,'idle');return scene;
 },setAnimation,bonesOf,swingBone:swing,perform(){}});
 return {view,layer,slots};
}
{
 const {view,layer,slots}=await rig(createDesertRoutineView);
 const metrics={walk:[],sneak:[],chase:[]};
 for(const phase of dayPlan.filter(p=>['walk','sneak','chase'].includes(p.activity))){
  for(let f=0;f<30;f++){
   const t=f/30*phase.duration,model=campFrame(map,phase,t);
   view.reset();
   view.sync({seed,day,mode,profile,ageMs:Math.round((phase.start+t)*1000)});
   view.tick(.001,map.camp,{guest:true});layer.updateMatrixWorld(true);view.applyPoses();layer.updateMatrixWorld(true);
   for(const [i,rig] of slots.entries()){
    const fp=campFrame(map,phase,0).actors[i].pos,last=campFrame(map,phase,phase.duration).actors[i].pos;
    const actor=model.actors[i],fullDist=Math.hypot(phase.point.x-phase.from.x,phase.point.z-phase.from.z);
    const sideMode=actor.run?'run':actor.sneak?'sneak':'walk';
    const feet=['left','right'].map(side=>campBootTrack(fp,last,actor.walkMeters/fullDist,side,sideMode));
    if(!feet.some(p=>p?.plant))continue;
    const h=['left','right'].map(side=>shoe(rig,side));
    const b=bonesOf(rig),L=b.leftfoot.getWorldPosition(new THREE.Vector3()),R=b.rightfoot.getWorldPosition(new THREE.Vector3());
    const orient=new THREE.Vector3(last.z-fp.z,0,fp.x-last.x).normalize(),sep=L.clone().sub(R).dot(orient);
    const bend=['left','right'].map(side=>{
     const j=b[side+'leg'].getWorldPosition(new THREE.Vector3());
     const a=b[side+'upleg'].getWorldPosition(new THREE.Vector3()).sub(j);
     const c=b[side+'foot'].getWorldPosition(new THREE.Vector3()).sub(j);
     return 180-a.angleTo(c)*180/Math.PI;
    });
    const hips=b.hips.getWorldPosition(new THREE.Vector3()).y-groundAt(rig.position.x,rig.position.z);
    const min=Math.min(...h);metrics[phase.activity].push({min,sep,phase:phase.index,actor:i,progress:f/30,feet,bend,hips});
   }
  }
 }
 for(const [k,m] of Object.entries(metrics)){
  const best=[...m].sort((a,b)=>a.min-b.min);
  const top=best.at(-1),bottom=best[0];
  const p95=best[Math.floor(best.length*.95)];
  const crossed=m.filter(x=>x.sep<.08).length;
  console.log(k,m.length,{worst:top?.min,lowest:bottom?.min,p95:p95?.min,crossed,worstPhase:top?.phase,worstActor:top?.actor});
  const middle=m.filter(r=>r.progress>.15&&r.progress<.85);
  const lightestBend=middle.map(r=>Math.min(...r.bend.filter((_,i)=>r.feet[i].plant)));
  const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.floor(values.length*p)];
  const mid=percentile(lightestBend,.5),upper=percentile(lightestBend,.75);
  console.log(k+' planted knee flex degrees', {median:mid,p75:upper});
  if(k==='walk'){
    for(const id of [0,1]){
      const perRig=middle.filter(r=>r.actor===id).map(r=>Math.min(...r.bend.filter((_,i)=>r.feet[i].plant)));
      assert.ok(percentile(perRig,.50)<31,'this camper must extend the supporting knee: '+id);
    }
    assert.ok(mid>12&&mid<30&&upper<34,'walk should roll over a flexible, near-extended knee');
    assert.ok(p95.min<.008,'new hip height does not break real foot contact');
  }
  if(k==='sneak')assert.ok(mid>42,'sneak must retain its deliberate posture');
  if(k==='chase')assert.ok(mid>28&&mid<56,'running still absorbs the push-off with soft knees');
  {
   assert.ok(m.length>35,k+' did not run sufficiently');
   assert.ok(crossed===0,k+' crosses '+crossed);
   assert.ok(top.min<.017,k+' floats '+top.min);
   assert.ok(bottom.min>-.020,k+' sinks '+bottom.min);
  }
 }
}
