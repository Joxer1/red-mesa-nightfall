import {CAMPERS,createCampRoutine} from './desert-routines.mjs?v=1';
const at=(p,x,z)=>({x:p.x+x,z:p.z+z});
const filenames={hearth:'campfire_stones',embers:'campfire_logs',seat:'log_large',pile:'log_stack',shelter:'tent_smallOpen',
  'find-east':'rock_smallD','find-west':'log_large',wood:'log_large',hare:'rabbit'};
export function createDesertRoutineView({THREE,root,loader,map,groundAt,createActor,setAnimation,bonesOf,solveArm,swingBone,perform,mobile=false}){
  const clock=createCampRoutine({map}), actors=[null,null], models={}, props={};
  const basePose=new Map(), quat=new THREE.Quaternion(), tmp=new THREE.Vector3(), tmp2=new THREE.Vector3(), world=new THREE.Vector3();
  const down=new THREE.Vector3(0,-1,0),forward=new THREE.Vector3(0,0,1);
  let stage=null,current=null,viewReady=false,nextLoad=0,loaded=false,savedHare=null;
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
  const light=new THREE.PointLight(0xff9639,0,5.5,2);
  light.position.set(map.camp.x,terrain(map.camp)+.43,map.camp.z);
  if(!mobile)stage.add(light);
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
  stage.add(flame);flame.visible=false;
  function warm(){
    if(loaded)return;loaded=true;
    for(const [key,file] of Object.entries(filenames)){
      loader.load('./assets/station-scenery/camp-'+file+'.glb?v=1',gltf=>{
        const box=new THREE.Box3().setFromObject(gltf.scene);
        if(box.isEmpty())return;
        models[key]={gltf,box};
        if(key==='hare'){
          // Move the source skeleton itself into the scene rather than cloning disconnected bones.
          const wrapper=new THREE.Group(),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
          const scale=.37/Math.max(.02,size.y);const rabbit=gltf.scene;
          rabbit.scale.multiplyScalar(scale);rabbit.position.addScaledVector(new THREE.Vector3(center.x,box.min.y,center.z),-scale);
          wrapper.add(rabbit);stage.add(wrapper);wrapper.visible=false;
          const mixer=new THREE.AnimationMixer(rabbit),clips=gltf.animations;
          const named=(...words)=>clips.find(c=>words.some(w=>c.name.toLowerCase().includes(w)));
          savedHare={wrapper,rabbit,mixer,actions:{graze:named('eat','idle','rest'),alert:named('idle','walk'),flee:named('run','hop','jump','walk'),still:named('sleep','die','idle')},mode:null,action:null};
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
        actors[i]={instance,facing:null,clip:null,pose:null};
      }
    }
    props.hearth??=model('hearth',map.camp,1.02);
    props.embers??=model('embers',map.camp,.67);
    const logPositions=[at(map.camp,-1.06,1.19),at(map.camp,1.09,1.18)];
    for(let i=0;i<2;i++){
      props['seat'+i]??=model('seat',logPositions[i],.41,true);
      const log=props['seat'+i];
      if(log)log.rotation.y=i===0?.85:-.85;
    }
    props.pile??=model('pile',at(map.camp,-1.96,.22),1.04);
    props.shelter??=model('shelter',at(map.camp,2.60,1.75),1.85);
    for(const key of ['find-east','find-west','wood']){
      if(!props['carry-'+key]){
        const item=model(key,null,key==='find-east'?.16:.49);
        if(item){item.visible=false;props['carry-'+key]=item;}
      }
    }
  }
  function placeHare(frame,dt){
    if(!savedHare)return;
    const {wrapper,actions,mixer}=savedHare;
    const p=frame.rabbit?.pos,h=frame.rabbit;
    wrapper.visible=Boolean(p);
    if(!p)return;
    wrapper.position.set(p.x,terrain(p),p.z);wrapper.rotation.y=h.yaw;
    if(h.mode!==savedHare.mode){
      savedHare.mode=h.mode;
      const clip=actions[h.mode]??actions.alert??models.hare.gltf.animations[0];
      if(clip){
        const a=mixer.clipAction(clip),previous=savedHare.action;
        if(a!==previous){previous?.fadeOut(.16);a.reset().fadeIn(.16).play();savedHare.action=a;}
      }
    }
    if(h.mode==='flee'&&!actions.flee)wrapper.position.y+=.11*Math.abs(Math.sin(current.t*11));
    if(h.mode==='still'){wrapper.rotation.z=-1.04;wrapper.position.y+=.12;}
    else wrapper.rotation.z=0;
    mixer.update(Math.min(dt,.12));
  }
  function remember(b){
    if(b&&!basePose.has(b))basePose.set(b,[b.position.clone(),b.quaternion.clone()]);
  }
  function restore(){
    for(const [b,[p,q]] of basePose){b.position.copy(p);b.quaternion.copy(q);}
    basePose.clear();
  }
  function poseLower(body,b,pose){
    const hip=b.hips,spine=b.spine;
    const sit=pose.resting,crouch=pose.reach?pose.reach*.74:pose.sneak?.54:0;
    const w=Math.max(sit,crouch);
    if(!hip||w<.01)return;
    const ground=terrain(pose.pos);
    body.getWorldQuaternion(quat);
    const f=forward.clone().applyQuaternion(quat),r=new THREE.Vector3(1,0,0).applyQuaternion(quat);
    const hipPos=hip.getWorldPosition(new THREE.Vector3());
    const seatedTarget=ground+.455, crouchTarget=hipPos.y-(pose.reach?.52:.30);
    hipPos.y=THREE.MathUtils.lerp(hipPos.y,sit>=crouch?seatedTarget:crouchTarget,w);
    remember(hip);
    hip.position.copy(hip.parent.worldToLocal(hipPos));
    if(spine){remember(spine);spine.rotateX((pose.reach?.51:.13)*w);}
    for(const [side,d] of [['left',-1],['right',1]]){
      const upper=b[side+'upleg'],shin=b[side+'leg'],foot=b[side+'foot'],toe=b[side+'toebase'];
      if(!upper||!shin||!foot)continue;
      remember(upper);remember(shin);remember(foot);
      const start=upper.getWorldPosition(tmp);
      const upperLen=start.distanceTo(shin.getWorldPosition(tmp2)),lowerLen=shin.getWorldPosition(tmp2).distanceTo(foot.getWorldPosition(world));
      const dest=new THREE.Vector3(pose.pos.x,ground+.09,pose.pos.z).addScaledVector(f,sit>=crouch?.46:.15).addScaledVector(r,d*.16);
      dest.y=groundAt(dest.x,dest.z)+.09;
      const ray=dest.clone().sub(start),reach=THREE.MathUtils.clamp(ray.length(),.035,Math.max(.04,upperLen+lowerLen-.005));
      ray.normalize();
      const bend=f.clone().addScaledVector(ray,-f.dot(ray)).normalize();
      const a=(upperLen*upperLen-lowerLen*lowerLen+reach*reach)/(2*reach);
      const knee=start.clone().addScaledVector(ray,a).addScaledVector(bend,Math.sqrt(Math.max(0,upperLen**2-a**2)));
      swingBone(upper,shin,knee,w);
      swingBone(shin,foot,dest,w);
      if(toe){const level=foot.getWorldPosition(world).clone().addScaledVector(f,.15).addScaledVector(down,.036);swingBone(foot,toe,level,w);}
    }
  }
  function moveCarry(body,b,pose,i,item){
    if(!item)return;
    const side=i===0?'right':'left', hand=b[side+'hand'],arm=b[side+'arm'],fore=b[side+'forearm'];
    if(!hand)return;
    body.getWorldQuaternion(quat);
    const target=new THREE.Vector3(i===0?.24:-.23,.91-(pose.resting||0)*.49,.29).applyQuaternion(quat).add(body.getWorldPosition(world));
    if(arm&&fore){for(const joint of [arm,fore,hand])remember(joint);solveArm(body,arm,fore,hand,target,.92,i===0?1:-1);}
    item.position.copy(stage.worldToLocal(hand.getWorldPosition(world)));item.position.y-=.055;
    item.rotation.y=body.rotation.y+.3;item.rotation.z=.23;
    item.visible=true;
  }
  function showProps(frame,dt){
    if(!stage.visible)return;
    const t=current.t,g=frame.fire;
    flame.visible=g>.008;
    flame.material.opacity=g*(.7+.16*Math.sin(t*10.1)+.11*Math.cos(t*6.4));
    flame.scale.set(.57+.10*Math.sin(t*12),.88+.13*Math.sin(t*9),1);
    flame.position.set(map.camp.x,terrain(map.camp)+.39,map.camp.z);
    light.intensity=g*(6.0+.85*Math.sin(t*9.6));
    if(frame.rabbit?.pos&&Math.hypot(frame.rabbit.pos.x-map.camp.x,frame.rabbit.pos.z)>42)return;
    placeHare(frame,dt);
  }
  return {
    tick(dt,listener,{guest=false,enabled=true}={}){
      current=clock.tick(dt,{guest,enabled});
      const active=Boolean(current&&listener);
      const frame=current?.frame;
      const visible=active&&[map.camp,...frame.actors.map(p=>p.pos)].some(p=>Math.hypot(listener.x-p.x,listener.z-p.z)<(mobile?36:52));
      if(visible){
        warm();
        if(!viewReady|| (nextLoad-=dt)<=0){prep();viewReady=true;nextLoad=.65;}
      }
      stage.visible=visible;
      for(let i=0;i<actors.length;i++){
        const a=actors[i];if(!a)continue;
        const {instance}=a;instance.visible=visible;
        if(!visible){a.pose=null;continue;}
        const p=frame.actors[i],o=p.pos;
        a.pose=p;
        instance.position.set(o.x,terrain(o)+(instance.userData.characterGroundOffsetY||0),o.z);
        const d=p.yaw-(a.facing??p.yaw);
        a.facing=(a.facing??p.yaw)+Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*8);
        instance.rotation.y=a.facing;
        const clip=p.moving?(p.run?'run':'walk'):'idle';
        if(a.clip!==clip){setAnimation(instance,clip);a.clip=clip;}
        instance.userData.animationController?.current?.setEffectiveTimeScale(p.sneak?.69:p.moving?p.run?1.12:.87:1);
      }
      if(visible)showProps(frame,dt);
    },
    timeline(listener){
      if(!stage.visible||!current||!current.phase.lines.length)return null;
      const {phase,t,id}=current;
      const a=anchor(0),b=anchor(1);
      if(!a||!b)return null;
      const x=(a.x+b.x)*.5,z=(a.z+b.z)*.5;
      if(Math.hypot(listener.x-x,listener.z-z)>=12)return null;
      return {id,elapsed:t,x,z,range:12,listener,
        lines:phase.lines.map(({who,...line})=>({...line,anchor:()=>anchor(who)}))};
    },
    applyPoses(){
      if(!stage.visible||!current)return;
      const {frame,t}=current;
      for(const key of ['find-east','find-west','wood']){
        const obj=props['carry-'+key];if(obj){obj.visible=false;obj.rotation.z=0;}
      }
      const shown=frame.discovery, deposit=frame.deposit;
      if(shown||deposit!=null){
        const key=(shown?.branch??deposit)===0?'find-east':'find-west';
        const obj=props['carry-'+key];
        const pos=shown?at(shown.point,-.45,.35):at(map.camp,-1.04,.16);
        if(obj){obj.position.set(pos.x,terrain(pos),pos.z);obj.visible=true;}
      }
      for(let i=0;i<actors.length;i++){
        const a=actors[i];if(!a?.pose)continue;
        const body=a.instance,p=a.pose,b=bonesOf(body);
        const lookingAt={...p.look,y:terrain(p.look)+(p.reach?.32:p.speaking?1.37:1.14)};
        poseLower(body,b,p);
        for(const side of ['left','right'])for(const bone of [b[side+'arm'],b[side+'forearm'],b[side+'hand']])remember(bone);
        perform(body,{lookAt:lookingAt,gesture:p.gesture,speaking:p.speaking,weight:p.speaking?.79:p.moving?.17:.62,elapsed:t+i*.31});
        if(p.reach&&!p.carrying&&b.righthand&&b.rightarm&&b.rightforearm){
          const q=shown?at(shown.point,-.45,.35):frame.activity==='hunt-end'?at(map.hide,-.70,0):at(map.camp,-.14,.38);
          for(const joint of [b.rightarm,b.rightforearm,b.righthand])remember(joint);
          solveArm(body,b.rightarm,b.rightforearm,b.righthand,new THREE.Vector3(q.x,terrain(q)+.13,q.z),p.reach,1);
        }
        if(p.carrying)moveCarry(body,b,p,i,props['carry-'+p.carrying]);
        if(p.gameBag&&savedHare&&!frame.rabbit){
          moveCarry(body,b,p,i,savedHare.wrapper);savedHare.wrapper.rotation.z=-1.21;
          savedHare.action?.setEffectiveTimeScale(0);
        }else if(frame.rabbit)savedHare?.action?.setEffectiveTimeScale(1);
      }
    },
    restore,snapshot:clock.snapshot,sync:clock.sync,
    reset(){restore();clock.reset();current=null;stage.visible=false;for(const a of actors)if(a)a.instance.visible=false;}
  };
}
