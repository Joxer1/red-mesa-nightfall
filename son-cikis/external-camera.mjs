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
export function footChasePose(body,yaw,pitch,eye,boxes=[],shoulder=0){
  const angle=clamp(pitch,-.7,.7),depth=3.05*Math.cos(angle);
  const anchor={x:eye.x,y:eye.y,z:eye.z};
  const target={x:eye.x-Math.sin(yaw)*Math.cos(pitch)*3.8,
    y:eye.y+Math.sin(pitch)*3.8,z:eye.z-Math.cos(yaw)*Math.cos(pitch)*3.8};
  const sample=(offset,d=depth)=>{
    const desired={x:body.x+Math.sin(yaw+offset)*d,y:Math.max(body.y+.45,eye.y+.47-3.05*Math.sin(angle)),z:body.z+Math.cos(yaw+offset)*d};
    const length=cameraClearFraction(anchor,desired,boxes);
    return {position:point(anchor,desired,length),target,length,usable:length*d>=.98,clearance:length*d};
  };
  const requested=sample(shoulder);
  if(requested.usable)return requested;
  // A narrow doorway often blocks the straight-back ray while there is
  // space just to the side. Prefer a nearby shoulder over dropping into
  // first-person precisely while the player is opening the door.
  const candidates=[shoulder+.45,shoulder-.45,shoulder+.85,shoulder-.85,shoulder+1.22,shoulder-1.22,shoulder+1.65,shoulder-1.65];
  for(const offset of candidates){
    const p=sample(offset,Math.min(depth,2.45));
    if(p.usable)return p;
  }
  return requested;
}
export function carChasePose(car,look,boxes=[]){
  const angle=car.yaw+finite(look?.yaw,0),pitch=clamp(finite(look?.pitch,0),-.60,.56);
  const distance=4.95,radius=distance*Math.cos(pitch);
  const anchor={x:car.x,y:1.42,z:car.z};
  const desired={x:car.x-Math.sin(angle)*radius,y:Math.max(1.37,2.55-distance*Math.sin(pitch)),z:car.z-Math.cos(angle)*radius};
  // Ignore only this vehicle's own broad-phase box: nearby other cars and
  // pillars must continue to block the chase camera.
  const length=cameraClearFraction(anchor,desired,boxes,{ignore:box=>Number.isFinite(box.vehicleYaw)&&Math.hypot(box.x-car.x,box.z-car.z)<.12});
  const target={x:car.x+Math.sin(angle)*1.05,y:1.18,z:car.z+Math.cos(angle)*1.05};
  return {position:point(anchor,desired,length),target,length,usable:length*radius>=2.8};
}

// Camera travels continuously between the on-foot stance and the normal
// chase shot, swinging toward the actual door for a clear view of the reach.
// Both paths are clipped against the same world geometry as ordinary views.
export function boardingChasePose(car,board,move,look,boxes=[],priorView=null){
  const t=clamp(finite(board.t,0),0,1),smooth=t*t*(3-2*t);
  const carView=carChasePose(car,look,boxes);
  const walking={x:move.x,y:finite(move.y,0),z:move.z};
  const eye={...walking,y:walking.y+1.66};
  const footView=footChasePose(walking,move.yaw,finite(move.pitch,0),eye,boxes);
  const walkView=footView.usable?footView:carView;
  const start=priorView||(board.exit?carView:walkView),end=board.exit?walkView:carView;
  const mix=point(start.position,end.position,smooth),side=board.side||1;
  const arc=Math.sin(t*Math.PI)*1.10;
  mix.x+=Math.cos(car.yaw)*side*arc;
  mix.z-=Math.sin(car.yaw)*side*arc;
  // Use the same natural viewing direction at either endpoint, but look
  // toward the actor during the middle of the entry/exit.
  const target=point(start.target,end.target,smooth);
  const focus=Math.sin(t*Math.PI)*.76;
  target.x+=(board.pose.x-target.x)*focus;
  target.y+=(board.pose.y+1.05-target.y)*focus;
  target.z+=(board.pose.z-target.z)*focus;
  const anchor={x:board.pose.x,y:board.pose.y+1.42,z:board.pose.z};
  const length=cameraClearFraction(anchor,mix,boxes,{ignore:box=>Number.isFinite(box.vehicleYaw)&&Math.hypot(box.x-car.x,box.z-car.z)<.12});
  return {position:point(anchor,mix,length),target,length,usable:length*Math.hypot(mix.x-anchor.x,mix.z-anchor.z)>=.95};
}
