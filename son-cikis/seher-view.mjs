import {Vector3} from 'three';
import {landscape} from './seher-world.mjs';
const {sin,cos,PI}=Math,clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,p)=>a+(b-a)*p;
function ease(x){x=clamp(x);return x*x*(3-2*x);}
const path={
  trail:[[0,0],[0,-24]],approach:[[0,-24],[-.55,-42],[-3.98,-54.95]],
  gap:[[-3.98,-54.95],[-1.5,-55.74],[0,-59],[0,-63.74]],
  escape:[[0,-63.74],[-.6,-58.7],[-1.42,-55.36],[-5.2,-54.1],[-14,-43]],
  escort:[[-14,-43],[-5.2,-54.1],[-1.42,-55.36],[-.6,-58.7],[0,-63.74],[0,-72.6]]
};
const dist=([a,b],[c,d])=>Math.hypot(c-a,d-b);
export const lengths=Object.fromEntries(Object.entries(path).map(([k,p])=>[k,p.slice(1).reduce((s,b,i)=>s+dist(p[i],b),0)]));
function sample(k,d){
  const p=path[k];
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i],l=dist(a,b);
    if(d<=l||i===p.length-1)return [mix(a[0],b[0],d/l),mix(a[1],b[1],d/l)];
    d-=l;
  }
}
export function createView(){
  const world=landscape(),{camera}=world;
  let last='',oldAngle=0,wasMoving=false;
  const anchor=new Vector3();
  function frame({k,t,age,step,side,lookX,lookY,mouth,speaker,party,moving,dt,reduced}){
    const poses=[],is=(...ids)=>ids.includes(k),route=path[k],cell=is('prison','king','away','end');
    let x=0,z=0,y=1.55,angle=0,pitch=-.026,night=0,doors=0,fade=0,fx='#fff2ce',fov=55;
    const put=(i,px,pz,opts={})=>{
      poses[i]={x:px,z:pz,yaw:Math.atan2(x-px,z-pz),emote:speaker===i,talk:speaker===i?mouth:0,...opts};
    };
    let ax=.1,az=-2.36,sit=0;
    if(route){
      [x,z]=sample(k,step);
      const look=sample(k,step+2.7);angle=Math.atan2(look[0]-x,z-look[1]);
      x+=cos(angle)*side;z+=sin(angle)*side;
      if(!reduced&&moving)y+=.027*sin(t*9.3);
      const target=sample(k,Math.min(lengths[k]+1.42,step+3.17));
      const heading=Math.atan2(target[0]-x,z-target[1]);
      put(0,target[0]-.49*cos(angle),target[1]-.49*sin(angle),{yaw:PI-heading,walk:moving?(k==='escape'?1.4:1):0});
      if(k==='trail')angle+=.25*(1-ease(step/14));
      if(k==='escape')night=ease(step/lengths[k]);
      if(k==='gap')y-=.72*(1-ease(step/3));
      if(k==='escort'){
        doors=ease((step-17)/3);
        const a=sample(k,step+4.18);
        put(3,...a,{yaw:PI-heading,walk:1});
        put(4,target[0]+.79*cos(angle),target[1]+.79*sin(angle),{yaw:PI-heading,walk:1});
        fade=ease((step-lengths[k]+1.55)/1.55);fx='#100c1d';
      }
    }else if(is('arrival','hey','who','walk')){
      const a=k==='arrival'?age:10,b=k==='hey'?age:k==='arrival'?0:9;
      angle=.51*(1-ease((a-1)/1.4));pitch=.09*(1-ease((a-1)/1.4));
      fade=1-ease(a/1.07);
      ax=mix(-2.25,.05,ease(b/1.87));az=mix(-4.74,-1.98,ease(b/1.87));
      fov=k==='walk'?54:mix(57,44,ease(b/2.49));
      put(0,ax,az,{wave:k==='hey'?sin(PI*clamp(age/1.66)):0,walk:k==='hey'&&age<1.88?1:0,
        point:k==='walk'?ease(age/.45):0,gaze:party>1?.33*sin(t*2):0});
    }else if(is('fairy','fairy2','plot','plan')){
      z=-24;ax=-.59;az=-26.03;
      const visiting=is('fairy','fairy2');
      angle=visiting?.254:-.24;fov=visiting?49:45;
      put(0,ax,az,{yaw:visiting?1.12:.24,point:k==='plan'?.76:0});
    }else if(is('hide','search')){
      x=-3.98;z=-54.95;y=k==='hide'?1.51:.78;
      angle=k==='search'?.57+.48*ease(age/1.46):.58;pitch=k==='search'?.108:0;
      put(0,-2.59,-56.04,{sit:k==='search'?.9:0,point:k==='search'?.93:0});
    }else if(is('gate','aye','run','stop')){
      z=-63.74;ax=-1.21;az=-64.96;
      const running=is('run','stop');
      angle=k==='run'?-.71:k==='aye'?.25:.045;fov=k==='run'?46:54;
      put(0,ax,az,{yaw:running?.74:2.54,point:k==='run'?.69:0});
      doors=k==='aye'?ease(age/.85):k==='run'?1-ease((age-1.6)/1.35):0;
    }else if(!cell){
      x=-14;z=-43;night=1;
      sit=k==='sit'||k==='camp'?0:1;
      y=1.5-.653*(k==='story'?ease(age/.79):sit);
      pitch=-.12;
      if(k==='camp')put(0,-14.74,-45.86,{sit:ease((age-3)/1.49)});
      else put(0,-14.74,-46.21,{sit:1});
      if(is('story','story2')){angle=-.251;fov=43;pitch=.094;}
      if(k==='sleep'){fade=ease(age/1.45);fx='#0c0819';pitch=-.17-.75*fade;}
      if(is('wake','march')){
        const a=k==='wake'?age:9;
        night=0;y=.29+1.24*ease((a-.31)/3.44);pitch=.54*(1-ease(a/3.5));
        fade=1-ease(a/.94);fx='#0c0819';angle=k==='march'?.21:0;
        for(let i=3;i<=4;i++)put(i,x+(i===3?-.92:.63),z-1.97,{aim:1-ease((a-2)/1.58)});
        put(0,-15.61,-46.29,{sit:1-ease((a-1)/2)});
      }
    }else{
      x=80;y=1.33;night=.73;pitch=.073;
      const enter=k==='prison'?ease(age/2.55):1,leave=k==='away'?ease(age/2.86):k==='end'?1:0;
      fade=1-ease(age/.76);fx='#100c1d';
      if(k!=='prison')fade=0;
      fov=41;z=-.56;angle=.096;
      if(k!=='end')put(5,80.44-4.59*(1-enter)+leave*5,-3.78,{yaw:1.57*(1-enter+leave),walk:k==='king'?0:1,point:k==='king'?.59:0});
      put(0,78.66,-1.05,{yaw:2.38});
    }
    if(!cell&&k!=='escort'){
      const nearby=is('fairy','fairy2');
      for(let i=1;i<=2;i++){
        const a=i===1?1:-1;
        put(i,(i===1?.078:1.33)+(nearby?.046:.29)*sin(t+i),-26.18+.18*cos(t+i),
          {yaw:a*.83,y:.14*sin(t*2+i)});
      }
      for(let i=6;i<10;i++)put(i,(i%2?1:-1)*(1.67+.54*sin(t*.97+i)), -29-(i-6)*3.09+2.1*cos(t*.64+i),{yaw:t*.64+i,y:.23*cos(i+t)});
      if(!is('wake','march')){
        const a=k==='aye'?ease(age/1.93):k==='run'?1:0;
        put(3,-.67,-66.35,{gaze:k==='gate'&&age>3.75?.74:0,point:k==='stop'?1:0});
        if(!is('stop','escape')&&!(k==='run'&&age>1.56))put(4,.79,-66.35-4.44*a,{walk:a>0&&a<1?1:0,yaw:-.23+3.36*ease(a*4)});
      }
    }
    if(last!==k){
      if(!route||!wasMoving)oldAngle=angle;
      last=k;
    }
    oldAngle+=Math.atan2(sin(angle-oldAngle),cos(angle-oldAngle))*Math.min(1,dt*6);wasMoving=!!route;
    const aspect=innerWidth/innerHeight;
    camera.aspect=aspect;camera.fov=Math.min(96,fov+Math.max(0,1.18-aspect)*49);
    camera.updateProjectionMatrix();camera.position.set(x,y,z);
    camera.rotation.set(pitch+lookY,-oldAngle-lookX,0,'YXZ');
    // Keep fellow travellers inside the horizontal field of view on phones
    // and desktops. Looking around still moves the camera independently.
    const labels=[],span=Math.tan(camera.fov*PI/360)*aspect;
    camera.updateMatrixWorld();
    for(let i=0;i<Math.min(3,party-1);i++){
      const sign=(i%2?-1:1)*(is('fairy','fairy2','gate','aye')?-1:1);
      const front=cell?.91:route?2.26+i*.34:1.88+i*.13;
      const lateral=sign*Math.min(cell?1.5:1.72,front*span*(i===2?.48:.76));
      const px=x+sin(angle)*front+cos(angle)*lateral,pz=z-cos(angle)*front+sin(angle)*lateral;
      put(10+i,px,pz,{yaw:PI-angle+sign*(route?.05:.76),walk:moving?1:0,sit});
      anchor.set(px,2.015-.419*sit,pz).project(camera);
      // On short screens the quest and return button occupy the top corners.
      if((1-anchor.y)*innerHeight/2<108)
        anchor.set(px,1.39-.419*sit,pz).project(camera);
      if((1-anchor.y)*innerHeight/2>102&&Math.abs(anchor.x)<.92&&anchor.y>-.58&&anchor.y<.88&&Math.abs(anchor.z)<1)
        labels[i]={x:(1+anchor.x)*50,y:(1-anchor.y)*50};
    }
    world.draw(t,night,.012+.159*ease(t/19),doors,cell,poses);
    return {fade,fx,night,cell,labels};
  }
  return {...world,frame};
}
