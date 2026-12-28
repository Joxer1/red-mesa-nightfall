import {openPlayerBody,separateGlass} from './assets/station-scenery/player-car-cabin.mjs?v=glass1';

// One low-cost interior for the unoccupied display and passing road models.
// Never attach the extra seats to a car that already has an animated cabin.
const interiors=new WeakMap();
export function addInterior(T,root,truck){
  if(!T.InstancedMesh)return;
  if(!interiors.has(T))interiors.set(T,[new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.86})]);
  const [geo,mat]=interiors.get(T),items=new T.InstancedMesh(geo,mat,9);
  const matrix=new T.Matrix4(),tint=new T.Color();
  let i=0;
  function piece(x,y,z,w,h,d,color){
    items.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y+(truck?.14:0),z+(truck?.34:0)));
    items.setColorAt(i++,tint.setHex(color));
  }
  for(const x of [-.39,.39]){
    piece(x,.79,.04,.56,.15,.49,0x463e43);
    piece(x,.99,-.22,.55,.48,.13,0x55474a);
    piece(x,1.24,-.22,.32,.17,.14,0x2c303b);
    piece(x,1.02,-.15,.37,.28,.025,0xb87a53);
  }
  piece(0,.96,.65,1.48,.12,.35,0x293343);
  items.name='Passenger seats and dash';root.add(items);
}
export function prepareRoadCabin(T,car,truck){
  if(!car?.traverse||!T.InstancedMesh)return;
  const panels=[];
  car.traverse(n=>{
    if(!n.isMesh)return;
    if(!truck&&n.name==='body')openPlayerBody(n);
    if(/^(cabin|door_driver|door_passenger)$/.test(n.name)||(truck&&/cab|window|glass|door/i.test(n.name)))panels.push(n);
  });
  for(const n of panels)separateGlass(T,n,n.name.startsWith('door')?'door':truck?'pickup':'cabin',[]);
  if(panels.length)addInterior(T,car,truck);
}
// Vehicle-local dimensions in metres. The face stays below the glass.
// [nose, rear, eye spacing from centre, headlamp height, body accent]
const fits={
  sedan:[2.33,2.32,.59,.75,0x37c7cd],
  visitor:[2.08,2.16,.55,.78,0x64c9e9],
  parking:[2.16,2.16,.59,.72,0xf0ae53],
  truck:[2.90,2.90,.65,.78,0xf9ae47],
  'rally-hatch':[2.20,2.20,.54,.71,0x7ace76],
  'desert-suv':[2.32,2.32,.60,.79,0x63bcff],
  'utility-pickup':[2.42,2.58,.61,.80,0xef9952],
  patrol:[2.16,2.16,.56,.70,0x6899f8],
  bus:[3.05,3.05,.69,.81,0x32beb4],
  ambulance:[1.625,1.475,.41,.48,0x3abfb8],
  story:[1.25,1.30,.4,.53,0x64c9e9],storyPatrol:[1.33,1.33,.37,.50,0x6899f8],
  tow:[2.65,2.45,.63,.78,0xeb9159]
};
const fleet=new Map();
export function registerMotor(root,type='sedan',options={}){
  if(!root?.isObject3D||fleet.has(root))return;
  const shape=(fits[type]||fits.sedan).slice();
  if(options.front>0)shape[0]=options.front;
  if(options.rear>0)shape[1]=options.rear;
  const car={root,shape,seed:(root.id*.61803398875)%1,base:root.matrix.clone(),
    last:-1,x:0,z:0,speed:0,beat:-1,inside:options.inside,followers:options.followers};
  fleet.set(root,car);
  function remove(){fleet.delete(root);root.removeEventListener('removed',remove);}
  root.addEventListener('removed',remove);
}
const tau=Math.PI*2, clamp=x=>Math.max(0,Math.min(1,x));
export function motorBeat(t,seed){
  const period=5.6+seed*3.8,clock=t+period*seed,cycle=Math.floor(clock/period);
  const local=clock-cycle*period,step=local<.18?0:local<.41?1:2;
  const age=local-(step===0?0:step===1?.18:.41),power=step===2?1:.72;
  return {id:cycle*3+step,age,pulse:power*Math.sin(Math.PI*clamp((age+.04)/.20)),power};
}
// A compact, CC0 two-pop sprite; decoded once per audio context. Failed
// requests are remembered, and a missing/offline asset retains the original
// procedural thump. The existing game bus owns output and master volume.
const exhaustSprites=new WeakMap();
const exhaustURL=new URL('./assets/station-scenery/exhaust-pop.wav',import.meta.url);
export function primeExhaustPop(ctx,loader=globalThis.fetch){
  if(!ctx||ctx.state!=='running'||!ctx.decodeAudioData||!loader)return Promise.resolve(null);
  let entry=exhaustSprites.get(ctx);
  if(!entry){
    entry={buffer:null,promise:null};exhaustSprites.set(ctx,entry);
    entry.promise=Promise.resolve().then(()=>loader(exhaustURL))
      .then(r=>{if(!r.ok)throw Error('Exhaust sample unavailable');return r.arrayBuffer();})
      .then(bytes=>ctx.decodeAudioData(bytes))
      .then(buffer=>{if(buffer.duration>=.36)entry.buffer=buffer;return entry.buffer;})
      .catch(()=>null);
  }
  return entry.promise;
}
export function popSound(ctx,bus,level,pan,power){
  if(!ctx||ctx.state!=='running'||level<=0)return;
  const t=ctx.currentTime,g=ctx.createGain(),p=ctx.createStereoPanner?.();
  void primeExhaustPop(ctx);
  const buffer=exhaustSprites.get(ctx)?.buffer;
  if(buffer&&ctx.createBufferSource){
    const source=ctx.createBufferSource(),strong=power>=.9;
    source.buffer=buffer;
    source.playbackRate.value=strong?.91:1.03;
    g.gain.setValueAtTime(.125*level*power,t);
    source.connect(g);
    if(p){p.pan.value=pan;g.connect(p);p.connect(bus);}else g.connect(bus);
    source.onended=()=>{source.disconnect();g.disconnect();p?.disconnect();};
    source.start(t,strong?.17:0,strong?.19:.145);
    return;
  }
  const osc=ctx.createOscillator();
  osc.type='triangle';osc.frequency.setValueAtTime(248-68*power,t);
  osc.frequency.exponentialRampToValueAtTime(57,t+.084);
  g.gain.setValueAtTime(.00001,t);g.gain.linearRampToValueAtTime(.058*level*power,t+.004);
  g.gain.exponentialRampToValueAtTime(.00001,t+.125);
  osc.connect(g);
  if(p){p.pan.value=pan;g.connect(p);p.connect(bus);}else g.connect(bus);
  osc.onended=()=>{osc.disconnect();g.disconnect();p?.disconnect();};
  osc.start(t);osc.stop(t+.13);
}

export function createToonMotors(T,scene,{mobile=false,output}={}){
  // A single instanced batch for all enamel, rubber, glassy irises and clouds.
  const geometry=new T.SphereGeometry(1,12,8),norm=geometry.attributes.normal,shade=[];
  for(let i=0;i<norm.count;i++){
    const v=norm.getY(i)*.77+norm.getZ(i)*.42-norm.getX(i)*.18;
    const l=v<-.32?.45:v<.09?.68:v<.55?.88:1;
    shade.push(l,l,l);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(shade,3));
  const limit=mobile?640:1280;
  const batch=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({vertexColors:true}),limit);
  batch.name='Son Çıkış · Motor mimikleri';batch.count=0;batch.frustumCulled=false;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);batch.raycast=()=>{};
  scene.add(batch);
  const pose=new T.Matrix4(),local=new T.Matrix4(),color=new T.Color(),eye=new T.Vector3(),point=new T.Vector3();
  const facing=new T.Vector3(),toEye=new T.Vector3(),frustum=new T.Frustum(),sphere=new T.Sphere(),vp=new T.Matrix4();
  const changed=[],changedFollowers=[],followerCache=new WeakMap();
  const oldBodyWorld=new T.Matrix4(),bodyDelta=new T.Matrix4(),parentInverse=new T.Matrix4();
  function followBody(car){
    // Passenger IK is optional. A stale actor must never cancel the original
    // vehicle squash, sway, facial expression or exhaust animation.
    let actors;
    try{actors=car.followers?.()||[];}catch{return;}
    if(!Array.isArray(actors))return;
    for(const actor of actors){
      if(!actor?.isObject3D||!actor.visible||!actor.parent)continue;
      let ancestor=actor.parent;while(ancestor&&ancestor!==car.root)ancestor=ancestor.parent;
      if(ancestor===car.root)continue;
      let saved;
      try{
        actor.updateWorldMatrix(true,false);
        saved=followerCache.get(actor);
        if(!saved){saved={actor,matrix:new T.Matrix4()};followerCache.set(actor,saved);}
        saved.matrix.copy(actor.matrix);saved.auto=actor.matrixAutoUpdate;
        actor.matrixAutoUpdate=false;
        actor.matrix.copy(parentInverse.copy(actor.parent.matrixWorld).invert()).multiply(bodyDelta).multiply(actor.matrixWorld);
        actor.matrixWorldNeedsUpdate=true;actor.updateWorldMatrix(false,true);
        changedFollowers.push(saved);
      }catch{
        // Restore only this actor; the same original cartoon pose continues
        // to be rendered for every vehicle regardless of an avatar failure.
        if(saved){actor.matrix.copy(saved.matrix);actor.matrixAutoUpdate=saved.auto;actor.matrixWorldNeedsUpdate=true;}
      }
    }
  }
  const clouds=Array.from({length:mobile?28:54},()=>({at:-10,where:new T.Vector3(),dir:new T.Vector3()}));
  let next=0,lastPop=-1,drawn=0;
  function oval(m,x,y,z,w,h,d,tint,angle=0){
    if(drawn>=limit)return;
    const c=Math.cos(angle),s=Math.sin(angle);
    local.set(c*w,-s*h,0,x,s*w,c*h,0,y,0,0,d,z,0,0,0,1);
    if(m)local.premultiply(m);
    batch.setMatrixAt(drawn,local);batch.setColorAt(drawn++,color.setHex(tint));
  }
  function expression(car,t,beat,near,look){
    const [nose,,spacing,height,accent]=car.shape,m=car.root.matrixWorld;
    const k=spacing/.59,phase=t+car.seed*13,period=3.15+car.seed*2.4;
    const blink=Math.max(.065,Math.min(1,Math.abs(phase%period-.31)*11));
    const y=height+.018*k*Math.sin(phase*3.7),z=nose+.022*k,ink=0x172438;
    for(const side of [-1,1]){
      const x=spacing*side;
      oval(m,x,y,z,.243*k,.209*k*blink,.127*k,ink);
      if(blink<.16)continue;
      oval(m,x,y,z+.026*k,.219*k,.183*k*blink,.121*k,0xfff9e6);
      const u=x+k*(.053*look-.026*side),v=y+k*blink*(.021+beat.pulse*.022);
      if(near)oval(m,u,v,z+.113*k,.124*k,.145*k*blink,.057*k,accent);
      oval(m,u,v,z+.143*k,.095*k,.117*k*blink,.044*k,ink);
      oval(m,u-.029*k,v+.05*k*blink,z+.182*k,.035*k,.037*k*blink,.017*k,0xffffff);
      if(near){
        oval(m,u+.043*k,v-.039*k*blink,z+.183*k,.014*k,.014*k*blink,.01*k,0xffffff);
        oval(m,x+side*.056*k,y-.185*k,z+.037*k,.092*k,.034*k,.021*k,0xff9578,side*.11);
        oval(m,x,y+(.246+.044*beat.pulse)*k,z-.055*k,.139*k,.029*k,.12*k,ink,side*(-.10+.16*car.seed));
      }
    }
    // An upturned grille with a small tongue on the last backfire.
    const a=beat.pulse*k,lip=height-.166*k;
    oval(m,0,lip,z,.245*k,.070*k+.075*a,.051*k,ink);
    oval(m,0,lip-.033*k-.045*a,z+.048*k,.13*k,.024*k+.021*a,.008*k,0xff8079);
    for(const side of [-1,1])oval(m,side*.222*k,lip+.043*k,z,.106*k,.032*k+.014*a,.046*k,ink,side*.49);
  }
  function draw(view,t,ctx,reduced=false){
    drawn=0;batch.count=0;
    view.updateWorldMatrix(true,false);eye.setFromMatrixPosition(view.matrixWorld);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    if(ctx?.state==='running')void primeExhaustPop(ctx);
    let loudest=0,pan=0,volume=0;
    for(const car of fleet.values()){
      const r=car.root;
      let parent=r;
      while(parent&&parent!==scene&&parent.visible)parent=parent.parent;
      if(parent!==scene){car.last=-1;continue;}
      r.updateWorldMatrix(true,false);
      point.setFromMatrixPosition(r.matrixWorld);
      const distance=point.distanceTo(eye);
      if(distance>(mobile?32:48)){car.last=-1;continue;}
      const delta=t-car.last,continuous=car.last>=0&&delta>0&&delta<.27;
      const speed=continuous?Math.min(22,Math.hypot(point.x-car.x,point.z-car.z)/delta):0;
      car.speed=continuous?car.speed+(speed-car.speed)*Math.min(1,delta*8):0;
      car.x=point.x;car.z=point.z;car.last=t;
      const b=motorBeat(t,car.seed),emit=continuous&&b.id!==car.beat&&b.age<.16;
      car.beat=b.id;
      const [nose,rear,spacing]=car.shape,k=spacing/.59;
      toEye.copy(eye).applyMatrix4(pose.copy(r.matrixWorld).invert());
      const inside=car.inside?Boolean(car.inside()):(Math.abs(toEye.x)<spacing*1.55&&Math.abs(toEye.z)<nose*.8&&toEye.y<2.15*k);
      sphere.center.copy(point);sphere.radius=4.6;
      const seen=frustum.intersectsSphere(sphere);
      if(!seen&&!emit)continue;
      if(!inside&&seen&&!reduced&&distance<26){
        const rhythm=t*(2.7+car.seed*.94)+car.seed*tau;
        const idle=1/(1+car.speed*.56);
        const bounce=.032*idle*Math.sin(rhythm*2)+.012*Math.sin(rhythm)+b.pulse*.042;
        // Local frame only. No changes to physics, hand IK, seats, wheel axes or packets.
        oldBodyWorld.copy(r.matrixWorld).invert();
        car.base.copy(r.matrix);car.auto=r.matrixAutoUpdate;changed.push(car);
        r.matrixAutoUpdate=false;
        pose.makeRotationZ(.018*idle*Math.sin(rhythm));
        pose.elements[5]*=1+bounce;pose.elements[0]*=1-.38*bounce;
        r.matrix.multiply(pose);r.matrixWorldNeedsUpdate=true;r.updateWorldMatrix(false,false);
        if(car.followers){bodyDelta.copy(r.matrixWorld).multiply(oldBodyWorld);followBody(car);}
      }
      const m=r.matrixWorld,tailX=.87*spacing,tailY=.336*k,tailZ=-rear-(.17+.13*b.pulse)*k;
      if(seen&&!inside){
        if(toEye.z>-.55||Math.abs(toEye.x)>1.4)expression(car,t,b,distance<17,Math.max(-1,Math.min(1,toEye.x/4)));
        const radius=(.091+.093*b.pulse)*k;
        oval(m,tailX,tailY,-rear+.04*k,radius,radius,.234*k,0x4a5266);
        oval(m,tailX,tailY,tailZ,radius*1.23,radius*1.23,.106*k,0xc9d3d5);
        oval(m,tailX,tailY,tailZ-.062*k,radius*.96,radius*.96,.065*k,0x222739);
      }
      if(!emit||distance>23)continue;
      const p=clouds[next++%clouds.length];p.at=t;p.power=b.power;
      p.where.set(tailX,tailY,tailZ-.11*k).applyMatrix4(m);
      p.dir.set(0,0,-1).transformDirection(m);
      const amount=clamp(1-p.where.distanceTo(eye)/15)**2*(inside?.36:1);
      if(amount>loudest){
        loudest=amount;volume=b.power;
        facing.copy(p.where).applyMatrix4(view.matrixWorldInverse);
        pan=Math.max(-.85,Math.min(.85,facing.x/Math.max(2,facing.length())));
      }
    }
    for(const p of clouds){
      const u=(t-p.at)/1.04;
      if(u<0||u>=1)continue;
      const size=(.096+.25*u)*p.power*(1-clamp((u-.57)/.43)**2);
      point.copy(p.where).addScaledVector(p.dir,u*.97);point.y+=.61*u*u;point.x+=.21*u;
      if(!frustum.containsPoint(point))continue;
      const {x,y,z}=point;
      oval(null,x,y,z,size,size*.93,size,0xd4d8e4);
      oval(null,x+size*.61,y+size*.34,z,.70*size,.78*size,.70*size,0xf8f4ed);
      oval(null,x-size*.56,y+size*.47,z+.12*size,.74*size,.77*size,.74*size,0xedeff2);
      if(!mobile)oval(null,x-size*.08,y+size,z,.52*size,.55*size,.52*size,0xfffdf3);
    }
    batch.count=drawn;
    if(drawn){batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true;}
    if(loudest>.002&&ctx?.state==='running'&&t-lastPop>.093){
      lastPop=t;popSound(ctx,output?.(ctx)??ctx.destination,loudest,pan,volume);
    }
  }
  function restore(){
    for(const saved of changedFollowers){
      const {actor,matrix,auto}=saved;actor.matrix.copy(matrix);actor.matrixAutoUpdate=auto;
      actor.matrixWorldNeedsUpdate=true;
      try{actor.updateWorldMatrix(false,true);}catch{/* actor may have been retired; vehicle pose must still restore */}
    }
    changedFollowers.length=0;
    for(const car of changed){
      const r=car.root;r.matrix.copy(car.base);r.matrixAutoUpdate=car.auto;
      r.matrixWorldNeedsUpdate=true;r.updateWorldMatrix(false,true);
    }
    changed.length=0;
  }
  return {draw,restore,batch};
}
