// Original, host-clocked animation for the four player bus seats.
const q=(x,y,z)=>({x,y,z});
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const ease=x=>{const t=clamp(x);return t*t*(3-2*t);};
const span=(x,a,b)=>ease((x-a)/(b-a));
const mix=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const point=(a,b,t)=>q(mix(a.x,b.x,t),mix(a.y,b.y,t),mix(a.z,b.z,t));
const toward=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)+Math.PI;
const segment=(nodes,t)=>{
  let i=1;while(i<nodes.length-1&&t>=nodes[i][0])i++;
  const [a,from]=nodes[i-1],[b,to]=nodes[i];
  return {at:point(from,to,ease((t-a)/(b-a))),yaw:toward(from,to)};
};

export function playerTransitFrame(seat,phase,elapsed,slot,start=null,endTime=10){
  const t=Number.isFinite(elapsed)?elapsed:0,z=seat.z,fy=seat.floorY;
  const cushion=q(seat.x,seat.cushionY,z),foot=q(seat.x,fy,z),lane=q(0,fy,z);
  const turn=q(0,fy,1.31),jamb=q(-.56,fy,1.29),lip=q(-.81,.68,1.28),tread=q(-1.12,.36,1.28),curb=q(-1.61,0,1.28);
  const rail=q(-.80,1.48,1.51),exit=q(-2.7-(slot%2)*.44,0,1.36+(slot-1.5)*.62);
  let at=foot,yaw=Math.PI,sit=1,duck=0,grip=0,stride=0,progress=1,complete=false,step=0;
  if(phase==='boarding'){
    progress=clamp(t/Math.max(.22,Math.min(2.9,endTime)));
    const initial=start||q(-2.25,0,1.28);
    let approach=initial;
    if(initial.x>-.7&&initial.z<3.72)approach=q(initial.x,0,initial.z<0?-3.62:3.62);
    const bypass=q(-1.90,0,approach.z);
    const steps=[[0,initial],[.14,approach],[.25,bypass],[.32,curb],[.41,tread],[.49,lip],[.58,jamb],[.65,turn],[.79,lane],[.91,foot],[1,foot]];
    const p=segment(steps,progress);at=p.at;
    const aim=segment(steps,Math.min(.905,progress+.033)).yaw;
    yaw=angle(p.yaw,aim,.55);
    yaw=angle(yaw,Math.PI,span(progress,.78,.96));
    sit=span(progress,.84,1);
    duck=span(progress,.34,.52)*(1-span(progress,.61,.76))*.85;
    grip=span(progress,.34,.43)*(1-span(progress,.52,.64));
    stride=span(progress,.002,.10)*(1-span(progress,.77,.92));
    step=span(progress,.35,.51)*(1-span(progress,.55,.67));
  }else if(phase==='alighting'){
    const delay=.64+slot*1.16;
    progress=clamp((t-delay)/2.7);
    const steps=[[0,foot],[.22,foot],[.36,lane],[.48,turn],[.57,jamb],[.64,lip],[.73,tread],[.84,curb],[1,exit]];
    const p=segment(steps,progress);at=p.at;
    yaw=angle(Math.PI,p.yaw,span(progress,.12,.40));
    yaw=angle(yaw,angle(p.yaw,segment(steps,Math.min(.999,progress+.039)).yaw,.55),span(progress,.44,.63));
    sit=1-span(progress,.04,.24);
    duck=span(progress,.42,.59)*(1-span(progress,.72,.87))*.79;
    grip=span(progress,.48,.58)*(1-span(progress,.74,.87));
    stride=span(progress,.20,.34)*(1-span(progress,.90,1));
    step=span(progress,.48,.63)*(1-span(progress,.76,.92));
    complete=progress===1;
  }
  const breath=Math.sin(t*2.6+slot*1.04),sway=phase==='riding'?(Math.sin(t*2.2+slot*.54)*.016+Math.sin(t*.86)*.013):0;
  const eye=q(at.x,at.y+mix(1.64,seat.eyeY-fy,sit)-.31*duck+breath*.009,at.z+sit*.07);
  const lapX=clamp(at.x,-.61,.61),lapZ=z+.24;
  return {at,yaw,eye,cushion,rail,lapLeft:q(lapX-.13,seat.cushionY+.19,lapZ),lapRight:q(lapX+.13,seat.cushionY+.18,lapZ),
    phase,t,progress,sit,duck,grip,stride,step,sway,complete,walk:stride>.025,
    pitch:-.022+.12*duck+.04*step,roll:sway+Math.sin(progress*Math.PI*7)*stride*.008};
}

export function playerTransitBones(frame){
  const {duck,step,sit,sway,stride,progress,t}=frame;
  const swing=Math.sin((progress*5.6+.12)*Math.PI*2)*stride;
  const breathe=Math.sin(t*2.6)*.013;
  return {
    spine:[.27*duck+.17*sit+.13*step+breathe,0,sway],
    spine1:[-.09*duck-.06*sit,0,sway*.49],
    neck:[-.17*duck-.07*step,-sway*.7,0],
    leftUpLeg:[-.44*swing-.90*sit-.26*step,0,.035*sit],
    rightUpLeg:[.44*swing-.90*sit-.29*step,0,-.035*sit],
    leftLeg:[Math.max(0,swing)*.58+.97*sit+.41*step,0,0],
    rightLeg:[Math.max(0,-swing)*.58+.97*sit+.38*step,0,0],
    leftFoot:[-.11*swing-.29*step,0,0],rightFoot:[.11*swing-.27*step,0,0],
    leftArm:[-.32*swing-.22*sit,0,-1.17],rightArm:[.32*swing-.22*sit,0,1.17],
    leftForeArm:[-.08-.44*sit,0,0],rightForeArm:[-.08-.44*sit,0,0],
  };
}
