import {readFile} from 'node:fs/promises';
import {contactTriangle} from '../son-cikis/rig-contact.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceDealerViewer,dealerCameraFrame,dealerViewerRoute,dealerWalkRoute,measureDealerCar,measureDealershipPlanters,sampleDealerWalk} from '../son-cikis/dealership-performance.mjs';
import {createVehicleDealership,nearVehicleDealer,nearVehicleDealerTour,planVehicleDealership} from '../son-cikis/vehicle-dealership.mjs';

const dep=process.env.THREE_MODULE_DIR;
const T=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
const load=async id=>{
  const b=await readFile(new URL('../son-cikis/assets/station-scenery/dealership/'+id+'.glb',import.meta.url));
  return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;
};
const plan=planVehicleDealership({last:45,z:16,width:8,y:0});
const shell=await load('showroom');
shell.position.set(plan.x,plan.y,plan.z);shell.scale.setScalar(plan.scale);
const planters=measureDealershipPlanters(T,shell,{minZ:plan.z+4.40,seatY:plan.dealer.y});
const colliders=[{x:plan.x,z:plan.z-2.98,halfX:9.95,halfZ:6.45}];
const vehicles=await Promise.all(['rally-hatch','utility-pickup','desert-suv'].map(load));
const stages=vehicles.map((vehicle,i)=>{
  const p=plan.display[i];
  vehicle.position.set(p.x,plan.y+.12,p.z);vehicle.rotation.y=p.yaw;
  const stage=measureDealerCar(T,vehicle,i===0?-1:1,plan.dealer.y);
  const size=new T.Box3().setFromObject(vehicle).getSize(new T.Vector3());
  colliders.push({x:p.x,z:p.z,halfX:size.x*.5+.08,halfZ:size.z*.5+.08});
  return stage;
});
const options={cars:stages,planters,colliders};

test('gallery tour authorizes the forecourt, not the road, with narrow initial interaction range',()=>{
  assert(nearVehicleDealer(plan,plan.dealer));
  assert(nearVehicleDealerTour(plan,plan.dealer));
  assert(!nearVehicleDealerTour(plan,{x:plan.x,y:0,z:plan.z+13}));
  assert(!nearVehicleDealerTour(plan,{x:plan.x,y:0,z:plan.z+1}));
});
for(const [i,car] of stages.entries()){
  test('real car '+i+' has rubber contact and a continuous safe observer path',()=>{
    assert.equal(car.hasRubberContact,true);
    assert(car.tire.z>car.stage.z-.65);
    assert(Math.abs(car.tireNormal.dot(car.tireToe))<1e-6);
    assert(car.tire.y-car.seatY>.08&&car.tire.y-car.seatY<.24);
    const previous=stages[(i+1)%stages.length];
    const pathStart=dealerViewerRoute(plan.dealer,previous,plan,options);
    assert(pathStart);
    for(const origin of [{...plan.dealer,x:plan.dealer.x-.82,z:plan.dealer.z+1.85},pathStart.at(-1)]){
      const route=dealerViewerRoute(origin,car,plan,options);
      assert(route,'viewer route exists from counter and from another preview');
      let p={...origin},progress=1,visited=0;
      for(let n=0;n<680;n++){
        const f=advanceDealerViewer(route,progress,p,1/60);
        assert(f);
        if(!f.moving){visited=f.index;break;}
        assert(Math.hypot(p.x-f.x,p.z-f.z)<.043);
        progress=f.index;p.x=f.x;p.z=f.z;
        assert(nearVehicleDealerTour(plan,p));
        assert(!colliders.some(b=>Math.abs(p.x-b.x)<b.halfX+.29&&Math.abs(p.z-b.z)<b.halfZ+.29));
      }
      assert.equal(visited,route.length);
      assert(Math.hypot(p.x-route.at(-1).x,p.z-route.at(-1).z)<.05);
    }
  });
  test('real car '+i+' and moving seller both stay inside the landscape cinematic frame',()=>{
    for(const from of [plan.dealer,stages[(i+1)%3].stage]){
      const track=dealerWalkRoute(from,car.stage,{cars:stages,obstacles:planters,laneZ:plan.z+10.24,minZ:plan.z+4.4,maxZ:plan.maxZ+.78});
      assert(track);
      for(let step=0;step<=18;step++){
        const t=step/18, moving=sampleDealerWalk(track,t).position;
        const frame=dealerCameraFrame(T,car,step===18?3.5:0,t,{dealer:moving,aspect:1.6});
        const camera=new T.PerspectiveCamera(frame.fov,1.6,.05,160);
        camera.position.copy(frame.position);camera.lookAt(frame.target);camera.updateMatrixWorld(true);
        const v=new T.Vector3(moving.x,car.seatY+1.57,moving.z).project(camera);
        const item=car.eye.clone().project(camera);
        assert(Math.abs(v.x)<.90&&Math.abs(v.y)<.88,'seller should stay in frame: '+[i,step,v.x,v.y]);
        assert(Math.abs(item.x)<.82&&Math.abs(item.y)<.75,'car should stay in frame');
        if(step===18){
          for(const action of [car.hood,car.tire]){
            const q=action.clone().project(camera);
            assert(q.x<.22&&q.x>-.85&&Math.abs(q.y)<.85,'hood and rubber remain clear of dealer controls');
          }
        }
      }
    }
  });
}

class FakeElement extends EventTarget {
  constructor(){super();this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){},remove(){}};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(){}
  focus(){}
  remove(){}
}
class FakeDocument extends EventTarget {
  constructor(){super();this.head=new FakeElement();this.body=new FakeElement();}
  createElement(){return new FakeElement();}
  querySelector(){return null;}
}
test('both clients render one dealer at the synced incident origin while only the buyer camera moves',async()=>{
  const ids=['rally-hatch','utility-pickup','desert-suv'];
  function client(){
    const scene=new T.Scene(),document=new FakeDocument(),shots=[],actors=[];
    const gallery=createVehicleDealership({
      THREE:T,scene,document,plan,catalog:ids.map(id=>({id,name:id,price:10})),
      loadShowroom:()=>shell,loadPreview:id=>vehicles[ids.indexOf(id)],
      createDealer:()=>{const actor=new T.Group();actors.push(actor);return actor;},
      onCinematic:frame=>shots.push(frame),poseFace(){},voiceEnabled:()=>false,
    });
    return {gallery,document,shots,actors};
  }
  const buyer=client(),guest=client();
  await Promise.all([buyer.gallery.prepare(),guest.gallery.prepare()]);
  const player={...plan.dealer,z:plan.dealer.z+1.12},other={...plan.dealer,x:plan.dealer.x+1.2};
  buyer.gallery.update(1/60,player);guest.gallery.update(1/60,other);
  assert(buyer.gallery.interact(player));
  const panel=buyer.document.body.children[1].children[0];
  const items=panel.children.find(n=>n.className==='vehicle-dealer-list').children;
  items[2].dispatchEvent(new Event('click'));
  assert(guest.gallery.presentRemote(ids[2],player,other));
  for(let i=0;i<240;i++){
    buyer.gallery.update(1/60,player);guest.gallery.update(1/60,other);
    const f=buyer.gallery.followFrame(player,1/60);
    if(f?.moving){player.x=f.x;player.z=f.z;}
  }
  assert(player.x>plan.dealer.x+3);
  assert(buyer.gallery.isOpen());
  assert(buyer.shots.some(Boolean));
  assert(!guest.shots.some(Boolean));
  assert.equal(buyer.actors.length,1);assert.equal(guest.actors.length,1);
  const driver=buyer.gallery.actorPosition();
  const incident={id:1,source:'dealer',driver,victim:player,age:550};
  for(const [client,local] of [[buyer,player],[guest,other]]){
    client.gallery.setIncidentActive(true,incident);
    client.gallery.update(.03,local);
    assert.deepEqual(client.gallery.actorPosition(),driver);
    assert.equal(client.actors[0].visible,true);
    assert.equal(client.gallery.isOpen(),false);
    assert.equal(client.gallery.followFrame(local,.016),null);
  }
});

test('the real salesman stands on one planted leg and touches the lower tire without folding the knees',async t=>{
  const charPath=process.env.SON_CIKIS_CHARACTER_ASSETS?
    resolve(process.env.SON_CIKIS_CHARACTER_ASSETS,'office-worker.glb'):
    new URL('../son-cikis/assets/polymolly/characters/office-worker.glb',import.meta.url);
  let bytes;
  try{bytes=await readFile(charPath);}catch(error){if(error.code==='ENOENT')return t.skip('runtime character not downloaded');throw error;}
  const rig=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const {clone}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/utils/SkeletonUtils.js')):'three/addons/utils/SkeletonUtils.js');
  const html=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const helpers=html.slice(html.indexOf('const contactBoneMaps=new WeakMap()'),html.indexOf('function resetContactRoot(remote)'));
  const {contactBones,solveContactArm}=new Function('THREE','contactTriangle',helpers+
    'return {contactBones,solveContactArm};')(T,contactTriangle);
  const ids=['rally-hatch','utility-pickup','desert-suv'];
  const document=new FakeDocument();
  const scene=new T.Scene();let actor,fullBrace=false;
  const d=createVehicleDealership({THREE:T,scene,document,plan,catalog:ids.map(id=>({id,name:id,price:10})),
    loadShowroom:()=>shell,loadPreview:id=>vehicles[ids.indexOf(id)],
    createDealer(){
      actor=clone(rig.scene);
      const lift=.012-new T.Box3().setFromObject(actor).min.y;
      actor.userData.characterGroundOffsetY=actor.position.y+(lift>.008&&lift<.12?lift:0);
      actor.userData.animationController={mixer:new T.AnimationMixer(actor)};
      return actor;
    },
    setAnimation(node,name){
      const clip=rig.animations.find(c=>c.name.toLowerCase()===name)||rig.animations[0],mixer=node.userData.animationController.mixer;
      mixer.stopAllAction();mixer.clipAction(clip).reset().play();
    },
    bonesOf:contactBones,
    solveArm(root,a,b,c,target,weight,...rest){
      const result=solveContactArm(root,a,b,c,target,weight,...rest);
      if(weight>.999&&/foot$/i.test(c.name))fullBrace=true;
      return result;
    },
    poseFace(){},voiceEnabled:()=>false
  });
  await d.prepare();
  const pos={...plan.dealer,x:plan.dealer.x-.6,z:plan.dealer.z+1.85};
  d.update(.016,pos);assert(d.interact(pos));
  const btns=document.body.children[1].children[0].children.find(n=>n.className==='vehicle-dealer-list').children;
  const bones=contactBones(actor),at=name=>bones[name].getWorldPosition(new T.Vector3());
  for(const [i,id] of ids.entries()){
    btns[i].dispatchEvent(new Event('click'));
    let checked=0;
    for(let n=0;n<490;n++){
      fullBrace=false;d.update(1/60,pos);
      const f=d.followFrame(pos,1/60);if(f?.moving){pos.x=f.x;pos.z=f.z;}
      if(!fullBrace)continue;
      const sides=['left','right'];
      const legs=sides.map(side=>{
        const hip=at(side+'upleg'),knee=at(side+'leg'),ankle=at(side+'foot'),hand=at(side+'hand');
        return {ankle,kneeAngle:hip.sub(knee).angleTo(ankle.clone().sub(knee)),clearance:hand.distanceTo(knee)};
      });
      const lift=legs.reduce((a,b)=>a.ankle.y>b.ankle.y?a:b);
      const other=legs.find(x=>x!==lift);
      if(lift.ankle.y<other.ankle.y+.021)continue;
      checked++;
      assert(lift.kneeAngle>1.71,id+' lifted knee should not fold'); // >98 degrees
      assert(other.kneeAngle>1.71,id+' standing knee stays extended');
      assert(legs.every(r=>r.clearance>.245),id+' wrists remain separated from knees');
    }
    assert(checked>8,id+' mid-brace sampled on real rig');
  }
});
