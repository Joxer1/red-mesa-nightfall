const cross=([ax,ay,az],[bx,by,bz])=>[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const unit=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d);};
const up=[0,1,0],right=[1,0,0];
// Power grasp of a cylinder: palmar contact, three finger joints and opposed thumb.
// Hand-space +X points toward the lens on the left hand.
export const FLASHLIGHT_GRIP=Object.freeze({
  center:Object.freeze([0,-.057,-.083]),radius:.032,halfLength:.081,switchX:.073
});
const torchFingers=[
  [.047,-.065,.016,.0113,[.04,.46,.94,1.44,1.97,2.40,2.66]],
  [.015,-.074,.0158,.0118,[.10,.55,1.09,1.63,2.20,2.69,2.94]],
  [-.016,-.071,.0149,.0109,[.07,.51,1.02,1.55,2.08,2.54,2.83]],
  [-.045,-.061,.0125,.0097,[-.09,.32,.76,1.20,1.64,2.06,2.34]]
];
export function flashlightFingerRings(i,side='left'){
  const [x,z,w,t,angles]=torchFingers[i],sign=side==='left'?1:-1;
  const [,cy,cz]=FLASHLIGHT_GRIP.center;
  const taper=[1,.98,.92,.83,.73,.57,.20];
  const rings=[[x*sign,.004,z+.013,w*.98,t,.97]];
  for(let j=0;j<angles.length;j++){
    const a=angles[j],r=FLASHLIGHT_GRIP.radius+t*taper[j]+.0018;
    const drift=(1.5-i)*.0025*(j/6);
    rings.push([(x+drift)*sign,cy+r*Math.cos(a),cz-r*Math.sin(a),w*taper[j],t*taper[j],.99-.048*j/6]);
  }
  return rings;
}
export function flashlightThumbRings(side='left'){
  const [,cy,cz]=FLASHLIGHT_GRIP.center,top=cy+FLASHLIGHT_GRIP.radius;
  return [
    [.031,-.003,-.003,.025,.019,.96],
    [.052,-.009,-.029,.023,.018,.99],
    [.067,top+.012,-.052,.018,.014,.995],
    [.078,top+.010,-.073,.015,.012,.98],
    [.079,top+.008,cz-.003,.012,.009,.965],
    [.076,top+.006,cz-.013,.005,.004,.95]
  ].map(([x,...tail])=>[side==='left'?x:-x,...tail]);
}
// A low-poly, anatomically tapered hand, with wrist bevel, metacarpal ridge,
// unequal finger lengths, bent phalanges, and an opposed/mirrored thumb.
export function firstPersonHandData(side='right',pose='open'){
  const source=side==='left'?1:-1,closed=pose==='fist',clasp=pose==='grip',torch=pose==='flashlight';
  const position=[], color=[], index=[];
  function point(v,light){
    const id=position.length/3;position.push(...v);color.push(light,light*.993,light*.982);return id;
  }
  // Each ring is [x,y,z, lateralRadius, dorsalRadius, shade].
  function shell(rings,sides,axisHint=null){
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
  shell([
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
    if(torch){
      shell(flashlightFingerRings(i,side),8,right);
    }else if(closed){
      shell([
        [x,.017,z+.014,radius*.91,thick*.95,.93],
        [x,.022,-.098,radius,thick*1.25,.985],
        [x,.010,-.129,radius*.94,thick*1.03,1],
        [x,-.018,-.122,radius*.87,thick*.97,.94],
        [x,-.029,-.100,radius*.62,thick*.71,.91]
      ],7);
    }else if(clasp){
      shell([
        [x,0,z+.016,radius,thick,.95],
        [x+spread*.18,-.009,z-.018,radius*.96,thick*.97,.98],
        [x+spread*.30,-.029,z-length*.43,radius*.87,thick*.90,1],
        [x+spread*.22,-.059,z-length*.44,radius*.76,thick*.81,.97],
        [x+spread*.09,-.071,z-length*.28,radius*.61,thick*.71,.94],
        [x,-.070,z-length*.13,radius*.24,thick*.30,.93]
      ],7);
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
    shell(flashlightThumbRings(side),8);
    return {position,color,index};
  }
  const thumb=closed?[
    [.054,-.005,.002,.024,.017,.96],[.071,-.022,-.018,.023,.019,1],
    [.063,-.036,-.049,.021,.016,.97],[.037,-.046,-.072,.017,.013,.96],
    [.020,-.044,-.079,.008,.008,.95]
  ]:[
    [.050,-.007,.021,.023,.020,.95],[.077,-.017,.003,.022,.018,1],
    [.089,-.037,-.027,.019,.016,.98],[.081,-.055,-.059,.016,.012,.95],
    [.071,-.059,-.071,.007,.006,.95]
  ];
  shell(thumb.map(([x,...tail])=>[x*source,...tail]),8);
  return {position,color,index};
}
export function createFirstPersonHand(THREE,material,side,pose){
  const data=firstPersonHandData(side,pose),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.position,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.color,3));
  geometry.setIndex(data.index);
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Tapered articulated first-person '+side+' '+pose;
  mesh.castShadow=true;mesh.receiveShadow=true;
  return mesh;
}
