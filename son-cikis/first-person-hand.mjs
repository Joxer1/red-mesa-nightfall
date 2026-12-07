import {busSmokeFingerRings} from './bus-smoke-gesture.mjs?v=1';
import {scannerFingerRings} from './checkout-scanner.js?v=reader3';
const cross=([ax,ay,az],[bx,by,bz])=>[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const unit=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d);};
const up=[0,1,0],right=[1,0,0];
// Power grasp of a cylinder: palmar contact, three finger joints and opposed thumb.
// Hand-space +X points toward the lens on the left hand.
export const FLASHLIGHT_GRIP=Object.freeze({
  center:Object.freeze([0,-.057,-.083]),radius:.032,halfLength:.075,switchX:.083,switchAngle:2.48
});
export const FLASHLIGHT_ANIMATION=Object.freeze({raise:.31,contact:.42,duration:.54,buttonTravel:.004});
const clamp01=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{const t=clamp01(x);return t*t*(3-2*t);};
export function sampleFlashlight(time){
  const {raise,contact,duration}=FLASHLIGHT_ANIMATION;
  return {
    lift:clamp01(time/raise),
    press:time<=contact?smooth((time-raise)/(contact-raise)):smooth((duration-time)/(duration-contact)),
    lit:time>=contact
  };
}
export function advanceFlashlight(time,dt,equipped){
  return Math.min(FLASHLIGHT_ANIMATION.duration,Math.max(0,time+Math.max(0,dt)*(equipped?1:-1)));
}
const torchFingers=[
  // Knuckle, first hinge, second hinge and pad. The four digits settle
  // at different axial positions rather than tracing identical rings.
  [.041,-.066,.016,.0115,[.08,.42,.91,1.47,2.06,2.57,2.83],.009],
  [.011,-.074,.016,.0122,[.13,.56,1.10,1.67,2.25,2.83,3.19],.004],
  [-.020,-.071,.015,.0114,[.07,.50,1.03,1.57,2.13,2.66,3.02],-.002],
  [-.048,-.060,.0128,.0104,[-.11,.32,.72,1.19,1.71,2.27,2.63],-.004]
];
export function flashlightFingerRings(i,side='left'){
  const [x,z,w,t,angles,drift]=torchFingers[i],sign=side==='left'?1:-1;
  const [,cy,cz]=FLASHLIGHT_GRIP.center;
  const widths=[1,.97,.91,.80,.74,.68,.36],depths=[1,.97,.91,.83,.76,.72,.41];
  const rings=[[x*sign,.004,z+.014,w*.98,t,.975]];
  for(let j=0;j<angles.length;j++){
    const a=angles[j],r=FLASHLIGHT_GRIP.radius+t*depths[j]+.0013;
    rings.push([(x+drift*(j/6)**1.3)*sign,cy+r*Math.cos(a),cz-r*Math.sin(a),w*widths[j],t*depths[j],.987-.029*j/6]);
  }
  return rings;
}
export function flashlightSwitchContact(){
  const {center:[,cy,cz],radius,switchX,switchAngle:a}=FLASHLIGHT_GRIP;
  return [switchX,cy+(radius+.004)*Math.cos(a),cz+(radius+.004)*Math.sin(a)];
}
export function flashlightThumbRings(side='left',press=0){
  const [tx,ty,tz]=flashlightSwitchContact();
  // The thenar pad rises out of the palm. The distal phalanx extends
  // along the near side of the lamp rather than crossing the index finger.
  return [
    [.028,-.010,.007,.025,.019,.955],
    [.045,-.030,-.012,.024,.019,.984],
    [.056,-.056,-.032,.020,.016,.995],
    [.062,-.080,-.048,.017,.0137,.99],
    [.070,ty-.012,tz+.009,.014,.012,.98],
    [tx,ty-.007,tz+.005,.011,.009,.968],
    [tx+.013,ty-.003,tz+.002,.0045,.0048,.958]
  ].map(([x,y,z,...tail],i)=>{
    const depth=.008*clamp01(press)*[0,0,0,.20,.64,1,1][i];
    const a=FLASHLIGHT_GRIP.switchAngle;
    return [side==='left'?x:-x,y-depth*Math.cos(a),z-depth*Math.sin(a),...tail];
  });
}
// A low-poly, anatomically tapered hand, with wrist bevel, metacarpal ridge,
// unequal finger lengths, bent phalanges, and an opposed/mirrored thumb.
export function firstPersonHandData(side='right',pose='open',press=0){
  const source=side==='left'?1:-1,closed=pose==='fist',clasp=pose==='grip',torch=pose==='flashlight',tap=pose==='tap',scanner=pose==='scanner',meal=pose==='meal',smoke=pose==='cigarette';
  const position=[], color=[], index=[], paths=[];
  function point(v,light){
    const id=position.length/3;position.push(...v);color.push(light,light*.993,light*.982);return id;
  }
  // Each ring is [x,y,z, lateralRadius, dorsalRadius, shade].
  function shell(rings,sides,axisHint=null){
    paths.push(rings);
    const start=position.length/3;
    rings.forEach(([x,y,z,wide,thick,shade],i)=>{
      const p=[x,y,z],axis=unit(sub(rings[Math.min(i+1,rings.length-1)].slice(0,3),rings[Math.max(0,i-1)].slice(0,3)));
      let tangent=axisHint?sub(axisHint,axis.map(v=>v*axis.reduce((d,u,k)=>d+u*axisHint[k],0))):cross(up,axis);
      if(Math.hypot(...tangent)<.001)tangent=cross(right,axis);
      tangent=unit(tangent);
      const normal=unit(cross(axis,tangent));
      for(let j=0;j<sides;j++){
        const angle=(j+.5)*Math.PI*2/sides;
        const c=Math.cos(angle),s=Math.sin(angle);
        const q=p.map((v,k)=>v+tangent[k]*c*wide+normal[k]*s*thick);
        point(q, shade*(.985+.035*s));
      }
    });
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){
      const a=start+i*sides+j,b=start+i*sides+(j+1)%sides,c=b+sides,d=a+sides;
      index.push(a,b,d,b,c,d);
    }
    const cap0=point(rings[0].slice(0,3),.96),cap1=point(rings.at(-1).slice(0,3),.97);
    const end=start+(rings.length-1)*sides;
    for(let j=0;j<sides;j++){
      index.push(cap0,start+(j+1)%sides,start+j,cap1,end+j,end+(j+1)%sides);
    }
  }
  // Progressive wrist-to-palm taper, asymmetric outline and knuckle pad.
  if(scanner){
    // The power grip is a compact, unbroken palm rather than retargeted
    // fingers pulled towards a point outside their original palm weights.
    const mirror=side==='right'?1:-1;
    shell([
      [0,0,.070,.031,.025,.92],[0,0,.052,.036,.029,.97],
      [-.006,.003,.022,.040,.027,.99],[-.005,.005,-.025,.048,.028,1],
      [-.006,.006,-.063,.050,.024,.99],[-.008,.003,-.085,.046,.020,.97],
      [-.009,-.001,-.095,.034,.015,.95]
    ].map(([x,...r])=>[x*mirror,...r]),12);
  }else shell([
    [0,0,.052,.036,.026,.91],[0,0,.039,.043,.031,.96],
    [-source*.003,.006,.024,.061,.041,.99],[-source*.004,.008,-.019,.076,.045,1],
    [-source*.005,.006,torch?-.053:-.067,torch?.068:.075,closed?.044:torch?.032:.037,.985],
    [-source*.006,torch?-.009:.003,torch?-.069:-.083,torch?.055:.060,torch?.024:.031,.96]
  ],10);
  // Index, middle, ring, little. The distal sizes and joint bends are not
  // interchangeable; the little finger is noticeably shorter and narrower.
  const fingers=[
    [.045,-.076,.095,.019,.0125], [.013,-.084,.113,.0185,.012],
    [-.019,-.081,.103,.017,.0115], [-.048,-.071,.080,.0145,.0105]
  ];
  for(const [i,[x0,z,length,radius,thick]] of fingers.entries()){
    const x=x0*source,spread=x*.17;
    if(scanner){
      const mirror=side==='right'?1:-1;
      shell(scannerFingerRings(i,press).map(([x,...r])=>[x*mirror,...r]),8);
    }else if(smoke){
      shell(busSmokeFingerRings(i,source),7,right);
    }else if(torch){
      shell(flashlightFingerRings(i,side),8,right);
    }else if(closed){
      shell([
        [x,.017,z+.014,radius*.91,thick*.95,.93],
        [x,.022,-.098,radius,thick*1.25,.985],
        [x,.010,-.129,radius*.94,thick*1.03,1],
        [x,-.018,-.122,radius*.87,thick*.97,.94],
        [x,-.029,-.100,radius*.62,thick*.71,.91]
      ],7);
    }else if(tap&&i===0){
      // Pointing is another pose of the same anatomical hand and its existing
      // index length. The other digits use the existing cylinder-grip curl.
      shell([
        [x,0,z+.016,radius,thick,.95],
        [x,-.003,z-.018,radius*.96,thick*.97,.98],
        [x,-.005,z-length*.46,radius*.87,thick*.90,1],
        [x,-.006,z-length*.70,radius*.76,thick*.81,.97],
        [x,-.006,z-length*.91,radius*.55,thick*.68,.95],
        [x,-.006,z-length,radius*.19,thick*.24,.94]
      ],7);
    }else if(meal){
      // Bread is between the palms. A shallow finger flex instead of a closed
      // cylinder grip keeps the fingertips on the near side of the bread.
      shell([
        [x,.004,z+.015,radius,thick,.95],
        [x+spread*.13,-.003,z-length*.15,radius*.95,thick,.98],
        [x+spread*.22,-.013,z-length*.41,radius*.86,thick*.92,1],
        [x+spread*.19,-.026,z-length*.61,radius*.74,thick*.84,.98],
        [x+spread*.11,-.039,z-length*.71,radius*.54,thick*.70,.95],
        [x+spread*.04,-.046,z-length*.75,radius*.21,thick*.31,.93]
      ],7);
    }else if(clasp||tap){
      shell([
        [x,0,z+.016,radius,thick,.95],
        [x+spread*.18,-.009,z-.018,radius*.96,thick*.97,.98],
        [x+spread*.30,-.029,z-length*.43,radius*.87,thick*.90,1],
        [x+spread*.22,-.059,z-length*.44,radius*.76,thick*.81,.97],
        [x+spread*.09,-.071,z-length*.28,radius*.61,thick*.71,.94],
        [x,-.070,z-length*.13,radius*.24,thick*.30,.93]
      ].map(([px,y,pz,...tail],j)=>tap?
        [px,y+(j>2?.008:0),pz+[0,0,.017,.035,.040,.038][j],...tail]:
        [px,y,pz,...tail]),7);
    }else{
      const curl=.37;
      shell([
        [x,0,z+.016,radius,thick,.95],
        [x+spread*.25,-.008,z-length*.22,radius*.95,thick,.96],
        [x+spread*.65,-.019*curl,z-length*.51,radius*.82,thick*.92,1],
        [x+spread,-.045*curl,z-length*.79,radius*.69,thick*.82,.965],
        [x+spread*1.17,-.059*curl,z-length*.93,radius*.55,thick*.68,.95],
        [x+spread*1.2,-.061*curl,z-length,radius*.19,thick*.24,.94]
      ],7);
    }
  }
  if(torch){
    shell(flashlightThumbRings(side,press),8);
    return {position,color,index,paths};
  }
  if(scanner){
    const mirror=side==='right'?1:-1;
    shell([[-.050,-.006,.006,.024,.017,.95],[-.064,-.015,-.022,.021,.017,.98],
      [-.073,-.022,-.047,.016,.014,1],[-.064,-.032,-.066,.014,.012,.98],
      [-.049,-.042,-.087,.012,.010,.97],[-.035,-.048,-.098,.004,.005,.94]]
      .map(([x,...r])=>[x*mirror,...r]),8);
    return {position,color,index,paths};
  }
  const thumb=smoke?[
    [.050,-.005,.020,.024,.020,.95],[.071,-.023,-.003,.023,.018,1],
    [.075,-.035,-.028,.019,.016,.98],[.058,-.050,-.048,.015,.012,.96],
    [.041,-.047,-.059,.007,.006,.94]
  ]:meal?[
    [.050,-.005,.020,.024,.020,.95],
    [.069,-.014,.006,.023,.018,1],
    [.078,-.023,-.015,.019,.017,.98],
    [.070,-.032,-.033,.015,.012,.96],
    [.055,-.040,-.049,.008,.006,.94]
  ]:closed?[
    [.054,-.005,.002,.024,.017,.96],[.071,-.022,-.018,.023,.019,1],
    [.063,-.036,-.049,.021,.016,.97],[.037,-.046,-.072,.017,.013,.96],
    [.020,-.044,-.079,.008,.008,.95]
  ]:tap?[
    [.050,-.007,.021,.023,.020,.95],[.069,-.024,.005,.022,.018,1],
    [.075,-.043,-.016,.019,.016,.98],[.058,-.053,-.038,.016,.012,.95],
    [.040,-.050,-.048,.007,.006,.95]
  ]:[
    [.050,-.007,.021,.023,.020,.95],[.077,-.017,.003,.022,.018,1],
    [.089,-.037,-.027,.019,.016,.98],[.081,-.055,-.059,.016,.012,.95],
    [.071,-.059,-.071,.007,.006,.95]
  ];
  shell(thumb.map(([x,...tail])=>[x*source,...tail]),8);
  return {position,color,index,paths};
}
export function createFirstPersonHand(THREE,material,side,pose){
  const data=firstPersonHandData(side,pose),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.position,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.color,3));
  geometry.setIndex(data.index);
  if(pose==='flashlight'||pose==='scanner'){
    // Precompute both ends of this morph. No mesh rebuilds during input.
    const pressed=firstPersonHandData(side,pose,1);
    geometry.morphAttributes.position=[new THREE.Float32BufferAttribute(pressed.position,3)];
  }
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Tapered articulated first-person '+side+' '+pose;
  mesh.castShadow=true;mesh.receiveShadow=true;
  return mesh;
}
