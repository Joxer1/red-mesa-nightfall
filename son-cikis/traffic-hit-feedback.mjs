// Local comic contact graphics; no change to hit detection, health, or input.
export const IMPACT_MS=520;
const clamp=n=>Math.max(0,Math.min(1,n));
export function trafficImpactFrame(age,reduced=false,stage='contact',kind='bat'){
  const duration=stage==='contact'?IMPACT_MS:stage==='land'?660:430;
  if(!Number.isFinite(age)||age<0||age>=duration)return null;
  const t=age/duration,fade=(1-t)**2,power=kind==='fist'?.68:kind==='blaster'?.85:1;
  return {fade,ring:.24+1.02*t,sparks:.16+1.03*t,flash:(stage==='contact'?.65:.39)*fade*power,
    dust:Math.sin(Math.PI*clamp(t*1.24)),star:Math.sin(Math.PI*clamp(t*1.2)),
    shake:reduced?0:.037*fade*Math.sin(age*.071)*power,
    tilt:reduced?0:.028*fade*Math.cos(age*.049)*power};
}
function starGeometry(T){
  const s=new T.Shape();for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,r=i%2?.42:1,x=Math.cos(a)*r,y=Math.sin(a)*r;if(!i)s.moveTo(x,y);else s.lineTo(x,y);}s.closePath();return new T.ShapeGeometry(s);
}
export function createTrafficImpactFeedback(T,scene,{reduced=()=>false,documentRef=globalThis.document}={}){
  const pool=[],active=[],flightPool=[],flights=new Map();
  let localAt=-Infinity,localYaw=0,localStage='contact',localKind='bat',screen=null,screenMotion=null,ringGeo=null,sparkGeo=null,starGeo=null,dustGeo=null;
  const mat=color=>new T.MeshBasicMaterial({color,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  const mesh=(root,geo,color,order=35)=>{const o=new T.Mesh(geo,mat(color));o.renderOrder=order;root.add(o);return o;};
  function make(){
    ringGeo??=new T.RingGeometry(.75,1,24);sparkGeo??=new T.OctahedronGeometry(1);starGeo??=starGeometry(T);dustGeo??=new T.SphereGeometry(1,7,5);
    const root=new T.Group();root.name='Comic contact and landing burst';root.visible=false;
    const ring=mesh(root,ringGeo,0xffd58a,34),inner=mesh(root,ringGeo,0xfff3be,34);
    const sparks=Array.from({length:8},(_,i)=>mesh(root,i%3===0?starGeo:sparkGeo,i%2?0xfaa33a:0xffedb3));
    const dust=Array.from({length:6},(_,i)=>mesh(root,dustGeo,i%2?0xc49a66:0xf2dbad,33));
    scene.add(root);return {root,ring,inner,sparks,dust,at:0,yaw:0,stage:'contact',kind:'bat'};
  }
  function release(e){e.root.visible=false;active.splice(active.indexOf(e),1);pool.push(e);}
  function pulse(pos,yaw,at,local=false,stage='contact',kind='bat'){
    if(!pos||![pos.x,pos.y,pos.z,yaw,at].every(Number.isFinite))return;
    if(active.length>=4)release(active[0]);
    const e=pool.pop()||make();e.at=at;e.yaw=yaw;e.stage=stage;e.kind=kind;
    e.root.position.set(pos.x,pos.y+(stage==='contact'?1:.065),pos.z);e.root.visible=true;active.push(e);
    if(local){localAt=at;localYaw=yaw;localStage=stage;localKind=kind;
      if(!screen&&documentRef?.body){
        screen=documentRef.createElement('div');screen.id='traffic-impact-feedback';screen.setAttribute('aria-hidden','true');
        screen.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:23;opacity:0;background:radial-gradient(ellipse at center,transparent 34%,rgba(197,72,32,.38) 78%,rgba(255,168,77,.65) 100%)';
        documentRef.body.appendChild(screen);
      }
      if(screen?.animate){
        screenMotion?.cancel();const age=performance.now()-at,f=trafficImpactFrame(Math.max(0,age),reduced(),stage,kind);
        if(f)screenMotion=screen.animate([{opacity:f.flash*(reduced()?.45:1)},{opacity:0}],{duration:Math.max(1,IMPACT_MS-age),easing:'ease-out'});
      }
    }
  }
  function createTrail(){
    starGeo??=starGeometry(T);sparkGeo??=new T.OctahedronGeometry(1);
    const root=new T.Group();root.name='Cartoon tumbling stars and speed lines';root.visible=false;scene.add(root);
    const stars=Array.from({length:4},(_,i)=>mesh(root,starGeo,i%2?0xffb93d:0xfff6c1));
    const streaks=Array.from({length:4},(_,i)=>mesh(root,sparkGeo,i%2?0xffd889:0xfdf0d1));
    return {root,stars,streaks,seen:0};
  }
  function flight(key,head,body,yaw,f,age,now){
    if(!head||!body||!f||![head.x,head.y,head.z,body.x,body.y,body.z,yaw,age,now].every(Number.isFinite))return;
    if(!f.airborne&&!f.dazed){const e=flights.get(key);if(e){e.root.visible=false;flights.delete(key);flightPool.push(e);}return;}
    let e=flights.get(key);if(!e){if(flights.size>=5)return;e=flightPool.pop()||createTrail();flights.set(key,e);}
    e.seen=now;e.root.visible=true;e.root.position.set(0,0,0);
    const fade=f.dazed?clamp((3.25-age)/.5):1;
    e.stars.forEach((s,i)=>{s.visible=f.dazed;const a=age*6.8+i*Math.PI/2;
      s.position.set(head.x+Math.cos(a)*.30,head.y+.23+Math.sin(a*1.25)*.085,head.z+Math.sin(a)*.24);
      s.rotation.set(.12,yaw+Math.cos(a)*.55,a*.42);s.scale.setScalar((.075+.015*Math.sin(a))*fade);s.material.opacity=.9*fade;});
    e.streaks.forEach((s,i)=>{s.visible=f.airborne;const a=(i-1.5)*.19,r=.32+i*.16;
      s.position.set(body.x-Math.sin(yaw)*r+Math.cos(yaw)*a,body.y+.65+i*.16,body.z-Math.cos(yaw)*r-Math.sin(yaw)*a);
      s.rotation.set(Math.PI/2,yaw,0,'YXZ');s.scale.set(.017,.28+i*.04,.017);s.material.opacity=.52*(1-i*.12);});
  }
  function tick(now){
    for(const e of [...active]){
      const f=trafficImpactFrame(now-e.at,reduced(),e.stage,e.kind);
      if(!f){release(e);continue;}
      const ground=e.stage!=='contact',power=e.kind==='fist'?.70:1;
      e.ring.rotation.set(ground?-Math.PI/2:-.17,ground?0:e.yaw,0);e.ring.scale.setScalar(f.ring*power*(ground?1.35:1));e.ring.material.opacity=f.fade*.73;
      e.inner.rotation.copy(e.ring.rotation);e.inner.scale.setScalar(f.ring*.64*power);e.inner.material.opacity=f.fade*.46;
      e.sparks.forEach((s,i)=>{
        const a=i*Math.PI/4,rad=f.sparks*power;
        if(ground)s.position.set(Math.cos(a)*rad,.10+f.star*.48*(i%2?.8:1.15),Math.sin(a)*rad);
        else s.position.set(Math.sin(a)*rad*Math.cos(e.yaw),Math.cos(a)*rad,-Math.sin(a)*rad*Math.sin(e.yaw));
        if(i%3===0){s.scale.setScalar(.085+.12*f.fade);s.rotation.set(ground?-.25:0,e.yaw,a+now*.009);}
        else{s.scale.set(.026,.15*(.4+f.fade),.026);s.rotation.set(0,ground?a:e.yaw,-a);}
        s.material.opacity=f.fade;
      });
      e.dust.forEach((p,i)=>{p.visible=ground;const a=i*Math.PI/3,r=(.15+f.ring)*power;
        p.position.set(Math.cos(a)*r,.06+f.dust*.15,Math.sin(a)*r);p.scale.set(.15+f.dust*.20,.10+f.dust*.13,.15+f.dust*.20);p.material.opacity=f.fade*.60;});
    }
    for(const [key,e] of flights)if(now-e.seen>300){e.root.visible=false;flights.delete(key);flightPool.push(e);}
    if(screen&&localAt!==-Infinity){const f=trafficImpactFrame(now-localAt,reduced(),localStage,localKind);
      if(!screenMotion)screen.style.opacity=String((f?.flash??0)*(reduced()?.45:1));
      if(!f){localAt=-Infinity;screenMotion=null;}}
  }
  function camera(view,now){const f=trafficImpactFrame(now-localAt,reduced(),localStage,localKind);if(!f||(!f.shake&&!f.tilt))return null;
    const q=view.quaternion.clone();view.rotateX(f.shake);view.rotateZ(f.tilt*Math.sign(Math.sin(localYaw)||1));return ()=>view.quaternion.copy(q);}
  function clear(){for(const e of [...active])release(e);for(const [key,e] of flights){e.root.visible=false;flightPool.push(e);}flights.clear();localAt=-Infinity;screenMotion?.cancel();screenMotion=null;if(screen)screen.style.opacity='0';}
  function prime(warm=()=>{}){
    if(!pool.length){const burst=make();pool.push(burst);warm(burst.root);}
    if(!flightPool.length){const trail=createTrail();flightPool.push(trail);warm(trail.root);}
  }
  return {pulse,tick,flight,camera,clear,prime,get count(){return active.length;}};
}
