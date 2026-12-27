// Chase-camera positions are presentation-only; the original player eye owns
// movement, gameplay range and networking. A slab intersection keeps the
// camera out of collision geometry even at low frame rates.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(x,fallback)=>Number.isFinite(x)?x:fallback;
function point(a,b,t){return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};}
export function cameraClearFraction(from,to,boxes,{ignore=()=>false,pad=.15}={}){
  let first=1;
  for(const box of boxes){
    if(ignore(box)||![box.x,box.z,box.halfX,box.halfZ].every(Number.isFinite)||box.halfX<0||box.halfZ<0)continue;
    const y0=finite(box.y0,0),y1=finite(box.y1,3.5);
    const bounds=[[from.x,to.x,box.x-box.halfX-pad,box.x+box.halfX+pad],
      [from.y,to.y,y0-pad,y1+pad],[from.z,to.z,box.z-box.halfZ-pad,box.z+box.halfZ+pad]];
    let enter=0,exit=first,valid=true;
    for(const [a,b,min,max] of bounds){
      const d=b-a;
      if(Math.abs(d)<1e-8){if(a<min||a>max){valid=false;break;}}
      else{
        let p=(min-a)/d,q=(max-a)/d;if(p>q)[p,q]=[q,p];
        enter=Math.max(enter,p);exit=Math.min(exit,q);
        if(enter>exit){valid=false;break;}
      }
    }
    if(valid)first=Math.min(first,enter);
  }
  // Stop slightly before the padded surface, never force a minimum that
  // would put the camera behind a wall. Tight spaces get first-person view.
  return first===1?1:Math.max(0,first-.005);
}
export function footChasePose(body,yaw,pitch,eye,boxes=[]){
  const angle=clamp(pitch,-.7,.7),depth=3.05*Math.cos(angle);
  const anchor={x:eye.x,y:eye.y,z:eye.z};
  const desired={x:body.x+Math.sin(yaw)*depth,y:Math.max(body.y+.45,eye.y+.47-3.05*Math.sin(angle)),z:body.z+Math.cos(yaw)*depth};
  const length=cameraClearFraction(anchor,desired,boxes);
  const target={x:eye.x-Math.sin(yaw)*Math.cos(pitch)*3.8,
    y:eye.y+Math.sin(pitch)*3.8,z:eye.z-Math.cos(yaw)*Math.cos(pitch)*3.8};
  return {position:point(anchor,desired,length),target,length,usable:length*depth>=1.12};
}
export function carChasePose(car,look,boxes=[]){
  const angle=car.yaw+finite(look?.yaw,0),pitch=clamp(finite(look?.pitch,0),-.60,.56);
  const distance=4.95,radius=distance*Math.cos(pitch);
  const anchor={x:car.x,y:1.42,z:car.z};
  const desired={x:car.x-Math.sin(angle)*radius,y:Math.max(1.37,3.14-distance*Math.sin(pitch)),z:car.z-Math.cos(angle)*radius};
  // Ignore only this vehicle's own broad-phase box: nearby other cars and
  // pillars must continue to block the chase camera.
  const length=cameraClearFraction(anchor,desired,boxes,{ignore:box=>Number.isFinite(box.vehicleYaw)&&Math.hypot(box.x-car.x,box.z-car.z)<.12});
  const target={x:car.x+Math.sin(angle)*1.05,y:1.18,z:car.z+Math.cos(angle)*1.05};
  return {position:point(anchor,desired,length),target,length,usable:length*radius>=2.8};
}
