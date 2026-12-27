import {CAMPERS,campFrame,createCampRoutine,campObserverNear,campPhaseNear,campDiscoveryPoint,campStashPoint,campRabbitStash} from './desert-routines.mjs?v=expedition1';
import {campRabbitPoints,ease,preferAnimalClip} from './camp-motion.mjs?v=1';
import {createCampFacialActing} from './camp-facial-acting.mjs?v=1';
import {CAMP_DIALOGUE_RANGE} from './assets/station-scenery/npc-dialogue.mjs?v=masteraudio1';
import {campDialogueSpeechLevel} from './camp-dialogue.mjs?v=2';
import {campFoleyCues,createCampFoley} from './camp-foley.mjs?v=masteraudio1';
import {campWaterPoint} from './camp-douse.mjs?v=1';
import {campBootTrack,campMocapPhase,createCampBootGrounding} from './camp-grounded-gait.mjs?v=upright1';
import {installCampReadyMotion,campReadyMode,campReadySample} from './camp-ready-motion.mjs?v=shared-walk1';
const at=(p,x,z)=>({x:p.x+x,z:p.z+z});
const filenames={hearth:'campfire_stones',embers:'campfire_logs',seat:'log_large',pile:'log_stack',shelter:'tent_smallOpen',
  'find-east':'rock_smallD','find-west':'log_large',wood:'log_large',hare:'rabbit',cover:'rock_smallD',obstacle:'rock_smallD',torch:'torch',waterCup:'glass'};
export function createDesertRoutineView({THREE,root,loader,map,groundAt,createActor,setAnimation,bonesOf,solveArm,swingBone,perform,mobile=false,getAudio,viewYaw}){
  const clock=createCampRoutine({map}), actors=[null,null], models={}, props={};
  const face=createCampFacialActing(THREE),foley=createCampFoley({getAudio,viewYaw});
  const boots=createCampBootGrounding(THREE,groundAt);
  let activeGaitRoute=null,gaitRoutes=null;
  const storyProps=new Map();
  const basePose=new Map(), quat=new THREE.Quaternion(), tmp=new THREE.Vector3(), tmp2=new THREE.Vector3(), world=new THREE.Vector3();
  const down=new THREE.Vector3(0,-1,0),forward=new THREE.Vector3(0,0,1);
  let listenerPosition=null,stage=null,current=null,viewReady=false,nextLoad=0,loaded=false,savedHare=null;
  let localCamp=false,localHare=false,visualDt=0;
  const inRange=(p,listener,range)=>p&&listener&&Math.hypot(listener.x-p.x,listener.z-p.z)<range;
  function terrain(p){return groundAt(p.x,p.z)||0;}
  function model(key,p,extent,vertical=false){
    if(!models[key])return null;
    const {gltf,box}=models[key];
    const obj=gltf.scene.clone(true);
    const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    const s=extent/Math.max(.001,vertical?size.y:Math.max(size.x,size.z));
    const group=new THREE.Group();
    obj.scale.multiplyScalar(s);obj.position.addScaledVector(new THREE.Vector3(center.x,box.min.y,center.z),-s);
    obj.traverse(n=>{if(n.isMesh){n.castShadow=false;n.receiveShadow=false;}});
    group.add(obj);
    if(p)group.position.set(p.x,terrain(p),p.z);
    stage.add(group);return group;
  }
  if(!map)return {tick(){},sync(){},snapshot(){return null;},reset(){},applyPoses(){},restore(){},timeline(){return null;}};
  stage=new THREE.Group();stage.name='Selin ve Mert’in kamp rotası';stage.visible=false;root.add(stage);
  const beam=new THREE.SpotLight(0xffedbf,0,12,.26,.60,1.55);
  root.add(beam,beam.target);beam.intensity=0;
  const light=new THREE.PointLight(0xff9639,0,5.5,2);
  light.position.set(map.camp.x,terrain(map.camp)+.43,map.camp.z);
  if(!mobile)root.add(light);
  // One billboard sprite effect, not a new 3D model. The actual stone hearth uses a Kenney prefab.
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=96;
  const ctx=canvas.getContext('2d');
  const glow=ctx.createRadialGradient(32,66,2,32,66,31);
  glow.addColorStop(0,'#ffb45aa0');glow.addColorStop(1,'#ff542b00');
  ctx.fillStyle=glow;ctx.fillRect(0,0,64,96);
  const grad=ctx.createLinearGradient(32,83,32,13);
  grad.addColorStop(0,'#fffcc9');grad.addColorStop(.44,'#ffc14d');grad.addColorStop(.80,'#ff822e');grad.addColorStop(1,'#ff542b40');
  ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(32,82);
  ctx.bezierCurveTo(13,84,12,62,20,49);ctx.bezierCurveTo(21,58,27,58,26,44);
  ctx.bezierCurveTo(23,32,37,30,34,12);ctx.bezierCurveTo(48,34,34,51,48,52);
  ctx.bezierCurveTo(54,69,46,84,32,82);ctx.fill();
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  const flame=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,color:0xffb65b}));
  stage.add(flame);flame.visible=false;flame.name='Kamp ateşi';
  function spray(count,color,size){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(count*3),3).setUsage(THREE.DynamicDrawUsage));
    const effect=new THREE.Points(geometry,new THREE.PointsMaterial({color,size,opacity:0,transparent:true,depthWrite:false}));
    effect.frustumCulled=false;effect.visible=false;stage.add(effect);return effect;
  }
  const water=spray(mobile?26:46,0x9bddff,.047),steam=spray(mobile?12:24,0xd9f0ff,.119);
  const mistTile=document.createElement('canvas');mistTile.width=mistTile.height=24;
  const mip=mistTile.getContext('2d'),ramp=mip.createRadialGradient(12,12,1,12,12,12);
  ramp.addColorStop(0,'#ffffff');ramp.addColorStop(1,'#ffffff00');
  mip.fillStyle=ramp;mip.fillRect(0,0,24,24);
  const mist=new THREE.CanvasTexture(mistTile);
  steam.material.map=mist;
  water.name='Kamp suyu · bardak ağzından korlara';steam.name='Kamp ateşi sönme buharı';
  const cupSite=at(map.camp,-.74,.82);
  function warm(){
    if(loaded)return;loaded=true;
    for(const [key,file] of Object.entries(filenames)){
      const url=key==='torch'?'./assets/flashlight-social/counter-torch.glb':key==='waterCup'?'./assets/station-home/interior/cup.glb':'./assets/station-scenery/camp-'+file+'.glb?v=1';
      loader.load(url,gltf=>{
        const box=new THREE.Box3().setFromObject(gltf.scene);
        if(box.isEmpty())return;
        models[key]={gltf,box};
        if(key==='hare'){
          // Move the source skeleton itself into the scene rather than cloning disconnected bones.
          const wrapper=new THREE.Group(),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
          const scale=.37/Math.max(.02,size.y);const rabbit=gltf.scene;
          rabbit.scale.multiplyScalar(scale);rabbit.position.addScaledVector(new THREE.Vector3(center.x,box.min.y,center.z),-scale);
          rabbit.traverse(n=>{if(n.isSkinnedMesh)n.frustumCulled=false;});
          wrapper.name='Tavşan · kamp rotası';wrapper.add(rabbit);stage.add(wrapper);wrapper.visible=false;
          const mixer=new THREE.AnimationMixer(rabbit),clips=gltf.animations;
          const actions={
            idle:preferAnimalClip(clips,['idle','graze']),
            walk:preferAnimalClip(clips,['walk','hop']),
            run:preferAnimalClip(clips,['run','gallop','hop','walk'])
          };
          for(const k of Object.keys(actions))if(actions[k]){actions[k]=mixer.clipAction(actions[k]);actions[k].play();actions[k].paused=true;}
          const ears=['LeftEar','RightEar'].map(name=>rabbit.getObjectByName(name));
          const head=rabbit.getObjectByName('Head'),spine=rabbit.getObjectByName('Spine');
          savedHare={wrapper,rabbit,mixer,actions,ears,head,spine};
        }
      },undefined,error=>console.warn('Kamp modeli yüklenemedi:',file,error));
    }
  }
  const anchor=i=>{
    const a=actors[i]?.instance;
    return a?.visible?{x:a.position.x,y:a.position.y+(actors[i].pose?.resting>.75?1.10:1.60),z:a.position.z}:null;
  };
  function prep(){
    for(let i=0;i<CAMPERS.length;i++)if(!actors[i]){
      const info=CAMPERS[i],instance=createActor([info.model]);
      if(instance){
        instance.name=info.name+' · '+info.role;instance.userData.campIdentity=info;
        actors[i]={instance,facing:null,clip:null,pose:null,lamp:0,ready:installCampReadyMotion(THREE,instance,bonesOf(instance))};
      }
    }
    props.hearth??=model('hearth',map.camp,1.02);
    props.waterCup??=model('waterCup',cupSite,.31,true);
    if(props.waterCup)props.waterCup.name='Kamp su bardağı';
    props.embers??=model('embers',map.camp,.67);
    const logPositions=[at(map.camp,-1.06,1.19),at(map.camp,1.09,1.18)];
    for(let i=0;i<2;i++){
      props['seat'+i]??=model('seat',logPositions[i],.41,true);
      const log=props['seat'+i];
      if(log)log.rotation.y=i===0?.85:-.85;
    }
    props.pile??=model('pile',at(map.camp,-1.96,.22),1.04);
    props.shelter??=model('shelter',at(map.camp,2.60,1.75),1.85);
    props.obstacle??=model('obstacle',map.obstacle,.37);
    props.cover??=model('cover',campRabbitPoints(map,false).cover,1.15);
    if(!props.torch){props.torch=model('torch',null,.19,true);if(props.torch)props.torch.visible=false;}
    for(const key of ['find-east','find-west','wood']){
      if(!props['carry-'+key]){
        const item=model(key,null,key==='find-east'?.16:.49);
        if(item){item.visible=false;props['carry-'+key]=item;}
      }
    }
  }
  function animalPose(h,age,carry=0){
    if(!savedHare)return;
    const {actions,mixer,ears,head,spine}=savedHare;
    const run=Math.max(0,Math.min(1,h?.run||0)), walk=h?.mode==='stalk'?.56:0;
    for(const [k,w] of [['idle',1-Math.max(run,walk)],['walk',walk],['run',run]]){
      const a=actions[k];if(!a)continue;
      a.setEffectiveWeight(w);
      a.time=((k==='idle'?age*.60:h?.clock||0)+.01)%Math.max(.01,a.getClip().duration);
    }
    mixer.update(0);
    if(head){head.rotateX((h?.alert||0)*-.20+carry*.21);head.rotateY(carry*.12);}
    if(spine)spine.rotateX((h?.load||0)*-.23+carry*.15);
    for(let i=0;i<ears.length;i++)ears[i]?.rotateX((h?.alert||0)*-.33+.12*Math.sin(age*7+i*1.9)+carry*.34);
  }
  function placeHare(frame){
    if(!savedHare)return;
    const {wrapper}=savedHare,h=frame.rabbit,p=h?.pos;
    wrapper.visible=Boolean(p&&localHare&&inRange(p,listenerPosition,mobile?27:40));
    if(!wrapper.visible)return;
    animalPose(h,current.age);
    wrapper.position.set(p.x,terrain(p)+(h.rise||0),p.z);
    wrapper.rotation.set(h.pitch||0,h.yaw,0,'YXZ');
  }
  function remember(b){
    if(b&&!basePose.has(b))basePose.set(b,[b.position.clone(),b.quaternion.clone()]);
  }
  function restore(){
    for(const [b,[p,q]] of basePose){b.position.copy(p);b.quaternion.copy(q);}
    basePose.clear();
  }
  function solveFoot(b,side,dest,front,w){
    const upper=b[side+'upleg'],shin=b[side+'leg'],foot=b[side+'foot'],toe=b[side+'toebase'];
    if(!upper||!shin||!foot||!dest||w<=.01)return;
    remember(upper);remember(shin);remember(foot);
    const start=upper.getWorldPosition(tmp);
    const upperLen=start.distanceTo(shin.getWorldPosition(tmp2)),lowerLen=shin.getWorldPosition(tmp2).distanceTo(foot.getWorldPosition(world));
    const ray=dest.clone().sub(start);
    if(ray.lengthSq()<1e-7)return;
    const reach=THREE.MathUtils.clamp(ray.length(),Math.abs(upperLen-lowerLen)+.006,Math.max(.04,upperLen+lowerLen-.006));
    ray.normalize();
    const bend=front.clone().addScaledVector(ray,-front.dot(ray)).normalize();
    const a=(upperLen*upperLen-lowerLen*lowerLen+reach*reach)/(2*reach);
    const knee=start.clone().addScaledVector(ray,a).addScaledVector(bend,Math.sqrt(Math.max(0,upperLen**2-a**2)));
    const reachable=start.clone().addScaledVector(ray,reach);
    swingBone(upper,shin,knee,w);
    swingBone(shin,foot,reachable,w);
    if(toe){
      const ankle=foot.getWorldPosition(world),level=ankle.clone().addScaledVector(front,.15).addScaledVector(down,.032);
      level.y+=THREE.MathUtils.clamp(terrain(level)-terrain(ankle),-.070,.070);
      swingBone(foot,toe,level,w);
    }
  }
  function poseLower(body,b,pose,actorIndex){
    const hip=b.hips,spine=b.spine,t=pose.trip;
    const sit=pose.resting,crouch=pose.crouch||(!pose.moving&&pose.sneak?.40:0), w=Math.max(sit,crouch,t?.hit||0);
    const grab=current.frame.activity==='hunt-end'&&current.frame.rabbit&&pose===current.frame.actors[0]?pose.reach:0;
    const ground=terrain(pose.pos);
    body.getWorldQuaternion(quat);
    const f=forward.clone().applyQuaternion(quat),r=new THREE.Vector3(1,0,0).applyQuaternion(quat);
    if(hip&&w>.01){
      const hipPos=hip.getWorldPosition(new THREE.Vector3());
      const seatedTarget=ground+.465,crouchTarget=grab?ground+.28:hipPos.y-(pose.reach?.55:.26);
      remember(hip);
      hipPos.y=THREE.MathUtils.lerp(hipPos.y,sit>=crouch&&sit>.01?seatedTarget:crouchTarget,Math.max(sit,crouch));
      hipPos.y-=.12*(t?.hit||0);
      hipPos.addScaledVector(f,.16*(t?.lean||0)+.16*grab);hip.position.copy(hip.parent.worldToLocal(hipPos));
    }
    if(spine&&w>.01){
      remember(spine);spine.rotateX((pose.reach?.53:.10)*Math.max(sit,crouch)+(t?.lean||0)+.49*grab);
      if(t)spine.rotateZ(-.26*t.hit);
    }
    let bootTargets=null,track=null,weight=0;
    if(pose.moving&&pose.feet&&current.phase.from&&pose.plantWeight>.01){
      if(activeGaitRoute!==current.id){
        activeGaitRoute=current.id;
        gaitRoutes=[campFrame(map,current.phase,0).actors,campFrame(map,current.phase,current.phase.duration).actors];
      }
      const [from,to]=gaitRoutes.map(frame=>frame[actorIndex].pos);
      const mode=pose.run?'run':pose.sneak?'sneak':'walk';
      track=['left','right'].map(side=>campBootTrack(from,to,pose.gaitProgress,side,mode));
      const stanceY=boots.ankleHeight(body);
      bootTargets=track.map(p=>p?new THREE.Vector3(p.x,terrain(p)+stanceY+p.height,p.z):null);
      // Blend over a brief physical contact transition, not a percentage of
      // a long route that can leave the first several steps in a crouch.
      weight=pose.plantWeight;
      boots.settleHips(b,bootTargets,weight,remember,mode,t?.hit,track);
      for(const [i,side] of ['left','right'].entries())if(track[i]&&!track[i].plant)track[i].clearance=boots.guideSwing(b,side,bootTargets[i],track[i].height,mode);
    }
    for(const [i,side] of ['left','right'].entries()){
      let strength=0,dest,normalWalk=false;
      if(bootTargets?.[i]){dest=bootTargets[i];strength=weight;normalWalk=true;}
      if(w>.01&&(sit>0||crouch>0)&&!pose.moving){
        const sitDist=i===0?.41:.39;
        dest=new THREE.Vector3(pose.pos.x,ground,pose.pos.z).addScaledVector(f,sit>=crouch?sitDist:.16).addScaledVector(r,i===0?.14:-.14);
        dest.y=terrain(dest)+.074;strength=Math.max(sit,crouch);
      }
      if(t?.hit>.01){
        const obstacle=map.obstacle;
        if(i===0&&t.toeLock>.01){
          const snag=new THREE.Vector3(obstacle.x,terrain(obstacle)+.10,obstacle.z);
          dest=(dest||snag.clone()).lerp(snag,t.toeLock);strength=Math.max(strength,t.toeLock);normalWalk=false;
        }else if(i===1&&t.recover>.01){
          const brace=new THREE.Vector3(map.tripTo.x-.53,0,map.tripTo.z+.43);
          brace.y=terrain(brace)+.075+.08*(1-t.recover);
          dest=(dest||brace.clone()).lerp(brace,t.recover);strength=Math.max(strength,t.recover);normalWalk=false;
        }
      }
      solveFoot(b,side,dest,f,strength);
      if(normalWalk)boots.fit(body,b,side,dest,f,strength,track[i].clearance??track[i].height,solveFoot);
    }
  }
  const v3=(x,y,z)=>new THREE.Vector3(x,y,z);
  const grounded=(p,h=0)=>v3(p.x,terrain(p)+h,p.z);
  function handAt(body,b,side,aim,weight){
    const hand=b[side+'hand'],arm=b[side+'arm'],fore=b[side+'forearm'];
    if(!hand)return null;
    if(arm&&fore)solveArm(body,arm,fore,hand,aim,weight,side==='right'?1:-1);
    return hand.getWorldPosition(new THREE.Vector3());
  }
  function holdPosition(body,b,side,local,weight){
    const target=body.localToWorld(v3(...local));
    return handAt(body,b,side,target,weight);
  }
  function put(obj,worldPos,yaw=0,roll=0,pitch=0){
    if(!obj||!worldPos)return;
    obj.position.copy(stage.worldToLocal(worldPos.clone()));obj.rotation.set(pitch,yaw,roll,'YXZ');obj.visible=true;
  }
  const storyMat=new Map();
  function storyItem(kind,actor){
    const key=kind+'-'+actor;
    if(storyProps.has(key))return storyProps.get(key);
    const prop=new THREE.Group();prop.name='Kamp eşyası · '+kind;stage.add(prop);
    function piece(geometry,color,x=0,y=0,z=0,glow=false){
      if(!storyMat.has(color))storyMat.set(color,glow?new THREE.MeshBasicMaterial({color}):
        new THREE.MeshStandardMaterial({color,roughness:.87}));
      const mesh=new THREE.Mesh(geometry,storyMat.get(color));mesh.position.set(x,y,z);prop.add(mesh);return mesh;
    }
    const box=(w,h,d,c,x,y,z)=>piece(new THREE.BoxGeometry(w,h,d),c,x,y,z);
    const drum=(top,bottom,h,c,y)=>{
      return piece(new THREE.CylinderGeometry(top,bottom,h,10),c,0,y,0);
    };
    const metal=0x8e9a97,leather=0x655749,canvas=0xe1c596;
    if(kind==='map'){
      box(.32,.022,.24,canvas,0,0,.07);
      for(let i=0;i<4;i++){
        const ink=box(.085,.002,.012,0x815c44,-.09+i*.055,.012,.032+i*.022);
        ink.rotation.y=i%2?.60:-.44;
      }
      box(.028,.003,.026,0xa8523c,.10,.013,.119);
    }else if(kind==='compass'){
      drum(.084,.084,.031,metal,.005);
      drum(.071,.071,.006,canvas,.024);
      box(.09,.007,.022,0xb74f39,0,.028,0).rotation.y=.74;
    }else if(kind==='cup'){
      const rim=drum(.060,.049,.11,0xd2ba85,.054);
      rim.name='Kamp kupası';
      drum(.051,.051,.006,0x493d35,.113);
      piece(new THREE.TorusGeometry(.029,.008,5,10),metal,.063,.067,0);
    }else if(kind==='flask'){
      drum(.057,.057,.22,0x697d6e,.045);
      drum(.041,.043,.065,metal,.179);
    }else if(kind==='rope'){
      for(let i=0;i<3;i++)piece(new THREE.TorusGeometry(.064+i*.009,.014,6,13),canvas,0,i*.017,0);
    }else if(kind==='lamp'){
      drum(.077,.077,.040,leather,-.035);
      piece(new THREE.CylinderGeometry(.056,.069,.13,8),0xffda86,0,.048,0,true);
      drum(.074,.071,.029,leather,.125);
      piece(new THREE.TorusGeometry(.054,.007,5,12,Math.PI),metal,0,.129,0);
    }else{
      box(.055,.16,.051,leather,0,0,0);
      box(.104,.041,.033,metal,0,.097,0);
    }
    storyProps.set(key,prop);
    return prop;
  }
  function moveEpisodeItem(body,b,pose,index,t){
    const {item,motion,target,weight}=pose.scene;
    if(weight<.015)return;
    const arm=target[0]<0?'left':'right';
    const joint=[...target];
    if(motion==='repair')joint[1]+=.075*Math.sin(t*7);
    if(motion==='pull')joint[2]+=.07*Math.sin(t*4);
    if(motion==='drink')joint[1]+=.09*ease((weight-.7)/.3);
    const palm=holdPosition(body,b,arm,joint,weight);
    if(motion==='read')holdPosition(body,b,'left',[-.19,.91,.44],weight*.87);
    if(!item||!palm)return;
    const tilt=motion==='pour'?-.84*weight:motion==='drink'?-.36*weight:0;
    const prop=storyItem(item,index);
    palm.y+=item==='map'?.035:.016;
    put(prop,palm,body.rotation.y,tilt,0);
  }
  function moveFound(body,b,pose,action,mode){
    const item=props['carry-'+pose.carrying];
    if(!item)return;
    const stash=campStashPoint(map), spot=campDiscoveryPoint(current.phase.point), p=pose.carryProgress;
    const destination=(action==='search'||action==='gather')?spot:action==='light'?stash:null;
    const low=destination?grounded(destination,.095):null;
    const high=body.localToWorld(v3(.28,.93,.30));
    const haveSpine=b.spine2??b.spine,orientation=body.getWorldQuaternion(quat);
    const strap=haveSpine?.getWorldPosition(new THREE.Vector3())??body.localToWorld(v3(.1,1.29,0));
    strap.add(v3(.24,-.14,-.34).applyQuaternion(orientation));
    const stow=pose.stowed||0;
    if(stow>.997){put(item,strap,body.rotation.y+.17,-.24,.21);return;}
    const aim=(low?low.clone().lerp(high,p):high).lerp(strap,stow*.92);
    const hand=mode==='carry'&&!stow?b.righthand?.getWorldPosition(new THREE.Vector3()):
      handAt(body,b,'right',aim,mode==='pickup'?.74*(1-p):.98);
    if(!hand)return;
    const grip=hand.clone();grip.y-=.046;
    // Keep the same entity at the contact point until the hand has closed.
    const itemPos=(low?grounded(destination).lerp(grip,p):grip).lerp(strap,stow);
    put(item,itemPos,body.rotation.y+.3,.23*p-.45*stow,.21*stow);
  }
  function moveGame(body,b,pose,frame,mode){
    if(!savedHare)return;
    const animal=savedHare.wrapper,action=frame.activity,p=pose.gameCarry;
    const place=action==='light'?campRabbitStash(map):campRabbitPoints(map,true).grip;
    const low=action==='hunt-end'||action==='light'?grounded(place,.19):null;
    const high=body.localToWorld(v3(-.25,.84,.36));
    const hand=mode==='carry'?b.righthand?.getWorldPosition(new THREE.Vector3()):
      handAt(body,b,mode==='pickup'?'right':'left',low?low.clone().lerp(high,p):high,mode==='pickup'?.72*(1-p):.98);
    if(!hand)return;
    animalPose({alert:.40},current.age,p);
    hand.y-=.08;
    const currentPos=low?grounded(place).lerp(hand,p):hand;
    const initial=frame.rabbit?.yaw??body.rotation.y;
    const delta=Math.atan2(Math.sin(body.rotation.y-initial),Math.cos(body.rotation.y-initial));
    put(animal,currentPos,initial+delta*p,-.93*p,.19*p);
  }
  function drawTorch(body,b,p,w){
    if(!props.torch||w<.015)return false;
    const q=p.look;
    const aim=grounded(q,p.lookHeight*.51+.20);
    const palm=holdPosition(body,b,'left',[-.26,1.05+.12*w,.27+.06*w],w*.9);
    if(!palm)return false;
    const d=aim.clone().sub(palm);
    if(d.lengthSq()<.01)d.set(0,0,1).applyQuaternion(body.getWorldQuaternion(quat));
    d.normalize();
    put(props.torch,palm);
    props.torch.quaternion.setFromUnitVectors(v3(0,1,0),d);
    const lens=palm.clone().addScaledVector(d,.19);
    beam.intensity=(mobile?13:23)*w;
    beam.position.copy(root.worldToLocal(lens));beam.target.position.copy(root.worldToLocal(aim));
    beam.target.updateMatrixWorld();
    return true;
  }
  function douseCamp(body,b,phase,t){
    const cup=props.waterCup;
    if(!cup)return;
    const hearth=grounded(map.camp,.15);
    const bottom=grounded(cupSite);
    const beside=bottom.clone().add(v3(0,.145,0));
    const heading=hearth.clone().sub(beside);heading.y=0;heading.normalize();
    const raised=beside.clone().addScaledVector(heading,.38);raised.y+=.74;
    const reach=beside.clone().lerp(raised,phase.lift);
    const hand=handAt(body,b,'right',reach,phase.grab);
    if(!hand)return;
    const tilt=phase.tilt*Math.PI*.565;
    const axis=v3(0,Math.cos(tilt),0).addScaledVector(heading,Math.sin(tilt));
    const bottomFromPalm=hand.clone().addScaledVector(axis,-.135);
    const possession=ease((t-1.65)/.17)*ease((4.86-t)/.28);
    const held=bottom.clone().lerp(bottomFromPalm,possession);
    put(cup,held);
    cup.quaternion.setFromUnitVectors(v3(0,1,0),axis);
    if(phase.pour>.02){
      const spout=held.clone().addScaledVector(axis,.307).add(v3(0,-.055*phase.tilt,0));
      const points=water.geometry.attributes.position;
      for(let j=0;j<points.count;j++){
        const u=((t-2.62)*3.55+j*.61803398875)%1,spread=Math.sin(j*12.13)*phase.pour;
        const drop=campWaterPoint(spout,hearth,u,spread);
        points.setXYZ(j,drop.x,drop.y,drop.z);
      }
      points.needsUpdate=true;water.visible=true;water.material.opacity=phase.pour*.88;
    }
    if(phase.steam>.02){
      const points=steam.geometry.attributes.position;
      for(let j=0;j<points.count;j++){
        const q=((t-2.78)*.83+j*.139)%1,ring=.12+q*.29;
        points.setXYZ(j,hearth.x+Math.cos(j*3.81+q)*ring,hearth.y+q*.90,hearth.z+Math.sin(j*4.83+q)*ring);
      }
      points.needsUpdate=true;steam.visible=true;steam.material.opacity=phase.steam*.29;
    }
  }
  function showProps(frame){
    const t=current?.t??0,g=localCamp?frame?.fire||0:0;
    flame.visible=g>.008;
    light.intensity=g*(6.0+.85*Math.sin(t*9.6));
    if(flame.visible){
      flame.material.opacity=g*(.7+.16*Math.sin(t*10.1)+.11*Math.cos(t*6.4));
      flame.scale.set((.57+.10*Math.sin(t*12))*(.48+.52*g),(.88+.13*Math.sin(t*9))*(.25+.75*g),1);
      flame.position.set(map.camp.x,terrain(map.camp)+.39,map.camp.z);
    }
    placeHare(frame??{});
  }
  function creatureRest(frame){
    animalPose({alert:.18},current.age);
    put(savedHare.wrapper,grounded(campRabbitStash(map)),.78,0,0);
  }
  return {
    tick(dt,listener,{guest=false,enabled=true,render=true,hour,observers=null}={}){
      listenerPosition=render?listener:null;
      const nearby=Boolean(listenerPosition&&campObserverNear(map,listenerPosition));
      // A guest-only region consumes exactly the host's scalar schedule.
      // Only the player actually nearby materializes terrain/rig poses.
      const observed=enabled&&(observers?observers.some(p=>campObserverNear(map,p)):nearby);
      const viewDistance=mobile?29:43, decorDistance=mobile?33:48;
      const campNear=Boolean(nearby&&inRange(map.camp,listenerPosition,decorDistance));
      const obstacleNear=Boolean(nearby&&inRange(map.obstacle,listenerPosition,decorDistance));
      const coverNear=Boolean(nearby&&inRange(map.finish,listenerPosition,decorDistance));
      const rabbitNear=campNear||coverNear||Boolean(nearby&&inRange(map.brush,listenerPosition,decorDistance));
      current=clock.tick(dt,{guest,enabled,observed,hour,
        sample:(phase,t)=>nearby&&(campPhaseNear(phase,t,listenerPosition,viewDistance)||(rabbitNear?'props':false))});
      const frame=current?.frame;
      const actorNear=frame?.actors.some(p=>inRange(p.pos,listenerPosition,viewDistance));
      const visible=Boolean(actorNear||campNear||obstacleNear||coverNear);
      localCamp=campNear;localHare=rabbitNear;visualDt=Math.min(.075,Math.max(0,dt||0));
      if(visible){
        warm();
        if(!viewReady||(nextLoad-=dt)<=0){prep();viewReady=true;nextLoad=.65;}
      }
      stage.visible=visible;
      if(!visible){beam.intensity=0;light.intensity=0;}
      for(const key of ['hearth','embers','seat0','seat1','pile','shelter','waterCup'])
        if(props[key])props[key].visible=campNear;
      if(props.obstacle)props.obstacle.visible=obstacleNear;
      if(props.cover)props.cover.visible=coverNear;
      for(let i=0;i<actors.length;i++){
        const a=actors[i];if(!a)continue;
        const {instance}=a,p=frame?.actors[i];
        const shown=Boolean(p&&inRange(p.pos,listenerPosition,viewDistance));
        const wasVisible=instance.visible;
        instance.visible=shown;
        if(!shown){a.pose=null;a.facing=null;a.lamp=0;a.faceAt=null;continue;}
        const o=p.pos;
        a.pose=p;
        if(!wasVisible)a.lamp=p.lamp;
        else a.lamp+=(p.lamp-a.lamp)*(1-Math.exp(-Math.min(dt,.2)*7));
        instance.position.set(o.x,terrain(o)+(instance.userData.characterGroundOffsetY||0),o.z);
        const d=p.yaw-(a.facing??p.yaw);
        a.facing=(a.facing??p.yaw)+Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*8);
        instance.rotation.y=a.facing;
        const motion=campReadyMode(frame,p,current.t,i,a.ready);
        a.readyMotion=motion;
        if(a.clip!==motion.clip){setAnimation(instance,motion.clip);a.clip=motion.clip;}
      }
      if(visible){
        showProps(frame);
        if(frame){
          const {t,id,phase}=current;
          for(const cue of campFoleyCues(phase,frame))if(t>=cue.at&&t<cue.at+.18){
            const point=cue.hare?frame.rabbit?.pos:frame.actors[cue.actor]?.pos;
            foley.cue(cue.id,id+'-'+cue.id,point,listenerPosition);
          }
        }
      }
      // On frames with only scenery/no local pose, do not leave behind
      // attached props, fire light, or a previously activated flashlight.
      if(!actorNear){beam.intensity=0;water.visible=steam.visible=false;
        if(props.torch)props.torch.visible=false;
        for(const item of storyProps.values())item.visible=false;
        for(const key of ['find-east','find-west','wood'])if(props['carry-'+key])props['carry-'+key].visible=false;
      }
    },
    episodeCaption(listener){
      if(!stage.visible||!current?.frame?.episode||current.t<.9||current.t>5||!listener)return null;
      return current.frame.actors.some(p=>Math.hypot(p.pos.x-listener.x,p.pos.z-listener.z)<9)?current.frame.episode:null;
    },
    upcoming(listener){
      if(!current?.frame||!current?.next||!stage.visible||!listener||current.phase.duration-current.t>4.5)return [];
      if(!current.next.lines.length||!current.frame.actors.some(p=>Math.hypot(p.pos.x-listener.x,p.pos.z-listener.z)<CAMP_DIALOGUE_RANGE+3))return [];
      return current.next.lines;
    },
    timeline(listener,earHeight=1.66){
      if(!listener||!stage.visible||!current?.frame||!current.phase.lines.length)return null;
      const {phase,t,id}=current;
      const ear={x:listener.x,y:listener.y+earHeight,z:listener.z};
      const a=anchor(0),b=anchor(1);
      const close=[a,b].find(p=>p&&Math.hypot(p.x-ear.x,p.y-ear.y,p.z-ear.z)<CAMP_DIALOGUE_RANGE);
      if(!close)return null;
      return {id:'camp-'+id,elapsed:t,x:close.x,z:close.z,worldVoice:'camp',listener:ear,
        lines:phase.lines.map(({who,...line})=>({...line,anchor:()=>anchor(who)}))};
    },
    applyPoses(){
      if(!stage.visible||!current?.frame)return;
      const {frame,t}=current;
      for(const item of storyProps.values())item.visible=false;
      water.visible=steam.visible=false;
      if(props.waterCup){
        props.waterCup.position.set(cupSite.x,terrain(cupSite),cupSite.z);
        props.waterCup.quaternion.identity();
      }
      beam.intensity=0;if(props.torch)props.torch.visible=false;
      if(localCamp&&frame.gameAtCamp&&savedHare){
        creatureRest(frame);
      }
      for(const key of ['find-east','find-west','wood']){
        const obj=props['carry-'+key];if(obj){obj.visible=false;obj.rotation.z=0;}
      }
      const shown=frame.discovery, deposit=frame.deposit;
      if(shown||deposit!=null){
        const key=shown?.wood||deposit==='wood'?'wood':(shown?.branch??deposit)===0?'find-east':'find-west';
        const obj=props['carry-'+key];
        const pos=shown?campDiscoveryPoint(shown.point):campStashPoint(map);
        if(obj){obj.position.set(pos.x,terrain(pos),pos.z);obj.visible=true;}
      }
      for(let i=0;i<actors.length;i++){
        const a=actors[i];if(!a?.pose)continue;
        const body=a.instance,p=a.pose,b=bonesOf(body);
        const controller=body.userData.animationController,base=controller?.current;
        controller?.mixer.update(visualDt);
        if(base){
          const span=base.getClip().duration;
          if(span>0){
            const motion=a.readyMotion;
            base.time=motion?.mode==='fallback'&&p.moving?
              campMocapPhase(p.walkMeters,p.run?'run':p.sneak?'sneak':'walk')*span:
              campReadySample(motion?.mode,span,p.walkMeters,current.age,i,motion?.pickup);
          }
          controller.mixer.update(0);
        }
        const mode=a.readyMotion?.mode;
        const sourced=mode&&mode!=='fallback'&&mode!=='idle';
        const lookingAt={...p.look,y:terrain(p.look)+p.lookHeight};
        for(const side of ['left','right'])for(const bone of [b[side+'arm'],b[side+'forearm'],b[side+'hand']])remember(bone);
        if(sourced&&!(p.trip?.hit>.015)){
          // Preserve the borrowed leg, knee and arm curves. Small height-only
          // correction seats the actual boot soles on our sloping desert.
          body.updateMatrixWorld(true);
          const gap=Math.min(boots.soleDistance(body,'left'),boots.soleDistance(body,'right'));
          if(Number.isFinite(gap)&&b.hips){
            const correction=THREE.MathUtils.clamp(.003-gap,mode==='run'?0:-.045,.24);
            if(Math.abs(correction)>.002){
              remember(b.hips);
              const hip=b.hips.getWorldPosition(new THREE.Vector3());hip.y+=correction;
              b.hips.position.copy(b.hips.parent.worldToLocal(hip));
            }
          }
        }else poseLower(body,b,p,i);
        perform(body,{lookAt:lookingAt,gesture:sourced?'listen':p.gesture,speaking:p.speaking,weight:p.speaking?.74:p.moving?.28:.62,elapsed:current.age+i*.31});
        if(p.trip?.arm>.03){
          holdPosition(body,b,'right',[.35,.92,.61],p.trip.arm);
          holdPosition(body,b,'left',[-.37,1.07,.49],p.trip.arm);
        }else if(p.companionTrip?.hit>.08)holdPosition(body,b,'left',[-.43,1.12,.38],p.companionTrip.hit*.72);
        if(frame.activity==='night-listen'&&!p.speaking&&i===1&&t>.8&&t<3.3)holdPosition(body,b,'right',[.26,1.60,.08],.72*ease((t-.8)/.38)*ease((3.3-t)/.51));
        if(p.darkSearch&&frame.activity==='survey'&&i===1&&!p.speaking)holdPosition(body,b,'left',[-.23,1.47,.24],.46);
        const pick=i===0&&frame.activity==='hunt-end'&&frame.rabbit;
        if(p.reach>.02&&(!p.carrying||pick)){
          const q=pick?frame.rabbit.pos:shown?campDiscoveryPoint(shown.point):at(map.camp,-.14,.49);
          const strength=mode==='pickup'?p.reach*.75*ease(((a.readyMotion?.pickup??0)-.19)/.17)*ease((.63-(a.readyMotion?.pickup??0))/.16):p.reach;
          handAt(body,b,pick&&mode!=='pickup'?'left':'right',grounded(q,pick?.19:shown?.095:.22),strength);
        }
        if(p.scene)moveEpisodeItem(body,b,p,i,t);
        if(p.carrying)moveFound(body,b,p,frame.activity,mode);
        if(p.gameBag)moveGame(body,b,p,frame,mode);
        if(i===0){
          drawTorch(body,b,p,a.lamp*(p.stance>.35?1-p.stance:1));
          if(localCamp&&frame.douse?.grab>.004)douseCamp(body,b,frame.douse,t);
        }
        if(listenerPosition&&Math.hypot(p.pos.x-listenerPosition.x,p.pos.z-listenerPosition.z)<(mobile?14:23)&&
            (!Number.isFinite(a.faceAt)||Math.abs(current.age-a.faceAt)>(mobile?.054:.036))){
          a.faceAt=current.age;const line=frame.line;
          face.apply(body,{time:current.age,role:i,look:lookingAt,action:frame.activity,actionElapsed:t,
            expression:p.trip?.hit>.19?'trip':p.companionTrip?.hit>.29?'startle':undefined,
            speaking:Boolean(p.speaking),lineElapsed:line?t-line.at:0,lineDuration:line?.duration,lineText:line?.text||'',
            speechLevel:line&&p.speaking?campDialogueSpeechLevel(line.key,t-line.at):0});
        }
      }
    },
    restore,snapshot:clock.snapshot,sync:clock.sync,
    reset(){restore();clock.reset();foley.reset();current=null;activeGaitRoute=null;stage.visible=false;beam.intensity=0;light.intensity=0;for(const a of actors)if(a){a.instance.visible=false;a.facing=null;a.lamp=0;a.faceAt=null;}}
  };
}
