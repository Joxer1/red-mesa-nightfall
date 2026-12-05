const cross=([ax,ay,az],[bx,by,bz])=>[ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const unit=v=>{const d=Math.hypot(...v)||1;return v.map(x=>x/d);};
const up=[0,1,0],right=[1,0,0];
// In hand coordinates the lamp crosses the four fingers, not along them.
// The wrist mount rotates the whole grip so the lamp still aims forward.
export const FLASHLIGHT_GRIP=Object.freeze({center:Object.freeze([0,-.075,-.110]),radius:.049});
export function flashlightFingerCurl(x,z,thick,index){
  const [,cy,cz]=FLASHLIGHT_GRIP.center;
  const r=FLASHLIGHT_GRIP.radius+thick+.003;
  return [[x,.005,z+.014],[x,-.004,z-.007],...[.13,.61,1.24,1.89,2.52,2.99].map((a,i)=>{
    const angle=a-index*i*.019;
    return [x,cy+r*Math.cos(angle),cz-r*Math.sin(angle)];
  })];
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
  function shell(rings,sides){
    const start=position.length/3;
    rings.forEach(([x,y,z,wide,thick,shade],i)=>{
      const p=[x,y,z],axis=unit(sub(rings[Math.min(i+1,rings.length-1)].slice(0,3),rings[Math.max(0,i-1)].slice(0,3)));
      let tangent=cross(up,axis);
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
    [-source*.005,.006,-.067,.075,closed?.044:.037,.985],
    [-source*.006,.003,-.083,.060,.031,.96]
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
      const widths=[.94,1,.99,.95,.88,.75,.60,.28];
      const shades=[.95,.975,.99,1,.98,.965,.94,.93];
      shell(flashlightFingerCurl(x,z,thick,i).map((point,j)=>[
        ...point,radius*widths[j],thick*widths[j],shades[j]
      ]),7);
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
  const thumb=torch?[
    [.050,-.006,.010,.023,.019,.94],[.078,-.015,-.019,.021,.019,1],
    [.090,-.025,-.048,.019,.016,.985],[.082,-.031,-.071,.016,.013,.98],
    [.069,-.027,-.094,.013,.010,.95],[.054,-.025,-.114,.006,.006,.95]
  ]:closed?[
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
