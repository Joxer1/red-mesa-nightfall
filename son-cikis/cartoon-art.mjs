// One camera-centered, 112-triangle sky. It draws behind the world, with no
// extra render target, outline pass, light, shadow, or per-frame allocation.
export const CARTOON_MESAS=[0xc36b4f,0xb75b4c,0x8d5273,0xc97b52];
const PALETTES={
  night: [0x4f4079,0x302855,0x171731,0xa5a3ea,0x694978,0xb1ccfa, .90,.58],
  dawn:  [0xffbf87,0xd889a8,0x51aac9,0xffdfd5,0xc59a87,0xffc190,1.36,.98],
  day:   [0xa6e0d6,0x68c8cd,0x2997b2,0xe2fbf4,0xd4a17a,0xffedc7,1.42,1.65],
  dusk:  [0xffa474,0xe46f9f,0x493885,0xffd4dd,0xa57594,0xffa276,1.24,1.21],
};
const eased=(a,b,n)=>{const t=Math.max(0,Math.min(1,(n-a)/(b-a)));return t*t*(3-2*t);};
export function cartoonLightWeights(rawHour,weights={}){
  const hour=((rawHour%24)+24)%24;
  const daylight=eased(5.85,9,hour)*(1-eased(15.75,19.5,hour));
  const twilight=eased(4.65,6.55,hour)*(1-eased(18.5,20.45,hour));
  weights.twilight=twilight;weights.daylight=daylight;weights.phase=hour<12?'dawn':'dusk';
  return weights;
}

// Distant banks and low drifts, deliberately not a repeated row around the
// horizon. Each [angle, radius, altitude, breadth, depth] is world-space.
const BANKS=[
  [.22,79,27,1.05,1], [.83,66,31,.77,.85], [1.25,86,17,.86,1],
  [1.83,77,37,1.12,1.15], [2.35,68,22,.75,.84], [2.83,89,25,1.12,.91],
  [3.46,74,30,.91,1], [4.08,81,19,1.17,1.12], [4.65,66,37,.76,.8],
  [5.18,80,24,.93,1], [5.70,85,28,1.08,.9],
];
// A smoothly joined silhouette from intersecting puffs, sampled onto a
// closed UV sphere. Four shape variations are built once and reused; unlike
// separate bubbles their intersections cannot form seams or dark slivers.
const LOBES=[
  [0,-1.85,0,11.8,2.70,5.45],[-10.5,-.4,.95,4.65,3.00,4.5],
  [-6.2,2.1,-.35,4.75,4.85,4.9],[.3,3.4,-1.1,5.10,5.50,5.2],
  [6.80,1.65,1.05,4.65,4.05,4.7],[10.8,-.20,.65,3.9,3.25,3.85],
];
function cloudSilhouette(T,mobile,variant){
  const width=mobile?20:30,height=mobile?10:14;
  const geo=new T.SphereGeometry(1,width,height),p=geo.getAttribute('position');
  const silhouette=LOBES.map(([x,y,z,sx,sy,sz],i)=>{
    if(i===0)return [x,y,z,sx,sy,sz];
    const rhythm=Math.sin(i*2.77+variant*1.83);
    return [x+(variant===1?1.08*rhythm:.5*rhythm),y+1.05*rhythm,z+.55*rhythm,
      sx*(1+.13*rhythm),sy*(1+.12*rhythm),sz];
  });
  for(let i=0;i<p.count;i++){
    const px=p.getX(i),py=p.getY(i),pz=p.getZ(i);
    let radius=0;
    for(const [x,y,z,sx,sy,sz] of silhouette){
      const ax=px/sx,ay=py/sy,az=pz/sz,bx=x/sx,by=y/sy,bz=z/sz;
      const a=ax*ax+ay*ay+az*az,b=ax*bx+ay*by+az*bz,c=bx*bx+by*by+bz*bz-1,d=b*b-a*c;
      if(d<0)continue;
      const hit=(b+Math.sqrt(d))/a;
      if(hit<=0)continue;
      const f=Math.max(0,1-Math.abs(radius-hit)/1.75);
      radius=Math.max(radius,hit)+f*f*.4375;
    }
    p.setXYZ(i,px*radius,py*radius*(py<0?.72:1),pz*radius);
  }
  geo.computeVertexNormals();
  // The UV seam and polar vertices duplicate positions. Weld just their
  // normals so the shaded bands wrap the whole cloud without a zipper.
  const norm=geo.getAttribute('normal'),n=new T.Vector3(),q=new T.Vector3();
  for(let row=1;row<height;row++){
    const a=row*(width+1),b=a+width;
    n.fromBufferAttribute(norm,a).add(q.fromBufferAttribute(norm,b)).normalize();
    norm.setXYZ(a,n.x,n.y,n.z);norm.setXYZ(b,n.x,n.y,n.z);
  }
  for(const start of [0,height*(width+1)]){
    n.set(0,0,0);
    for(let i=0;i<=width;i++)n.add(q.fromBufferAttribute(norm,start+i));
    n.normalize();
    for(let i=0;i<=width;i++)norm.setXYZ(start+i,n.x,n.y,n.z);
  }
  return geo;
}
export function cartoonSkyGeometry(T,mobile=false){
  const dome=new T.SphereGeometry(115,14,5);
  const forms=[0,1,2,3].map(i=>cloudSilhouette(T,mobile,i));
  const position=[],shade=[],indices=[];
  const attrs=(g)=>[g.getAttribute('position'),g.getAttribute('normal'),g.index.array];
  const [dp,,di]=attrs(dome);
  for(let i=0;i<dp.count;i++){
    position.push(dp.getX(i),dp.getY(i),dp.getZ(i));
    shade.push(0,0,0,0);
  }
  // Reverse the dome for an inside-facing surface. Clouds use regular
  // front faces. Both go into one opaque, sorted draw call.
  for(let i=0;i<di.length;i+=3)indices.push(di[i],di[i+2],di[i+1]);
  for(let b=0;b<BANKS.length;b++){
    if(mobile&&(b===1||b===4||b===8))continue;
    const [angle,r,h,w,d]=BANKS[b],rx=Math.cos(angle),rz=Math.sin(angle);
    const c=1+.18*Math.sin(b*4.33);
    const [pp,pn,pi]=attrs(forms[b%forms.length]),first=position.length/3;
    for(let i=0;i<pp.count;i++){
      const x=pp.getX(i)*w,z=r+pp.getZ(i)*d;
      position.push(z*rx-x*rz,h+c*pp.getY(i),z*rz+x*rx);
      const nx=pn.getX(i)/w,ny=pn.getY(i)/c,nz=pn.getZ(i)/d;
      const n=Math.hypot(nx,ny,nz)||1;
      shade.push((nz*rx-nx*rz)/n,ny/n,(nz*rz+nx*rx)/n,1);
    }
    for(let i=0;i<pi.length;i++)indices.push(first+pi[i]);
  }
  // Tiny diamond stars share this draw and sit behind the clouds. The
  // integer generator is identical on all clients and does not touch the
  // gameplay RNG or generate a map-centred sprite cloud.
  let seed=0x76ad31f1;
  const next=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<(mobile?52:92);i++){
    const theta=2*Math.PI*next(),y=.13+.84*next(),plane=Math.sqrt(1-y*y);
    const cx=Math.cos(theta),cz=Math.sin(theta),r=104,w=.06+next()*.19,h=w*(i%8===0?1.6:1);
    const x=r*plane*cx,hy=r*y,z=r*plane*cz,first=position.length/3;
    position.push(x-y*cx*h,hy+plane*h,z-y*cz*h,x-cz*w,hy,z+cx*w,
      x+y*cx*h,hy-plane*h,z+y*cz*h,x+cz*w,hy,z-cx*w);
    for(let v=0;v<4;v++)shade.push(0,0,0,2);
    indices.push(first,first+2,first+1,first,first+3,first+2);
  }
  const batch=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(position,3))
    .setAttribute('cloudNormal',new T.Float32BufferAttribute(shade,4));
  batch.setIndex(indices);dome.dispose();
  for(const form of forms)form.dispose();
  return batch;
}

export function createCartoonArt(THREE,scene,{ambient,key,warm,store,mobile=false}){
  const palettes=Object.fromEntries(Object.entries(PALETTES).map(([k,row])=>[k,
    row.map((v,i)=>i<6?new THREE.Color(v):v)]));
  const uniforms={edge:{value:new THREE.Color()},middle:{value:new THREE.Color()},
    zenith:{value:new THREE.Color()},cloudLight:{value:new THREE.Color()},cloudShade:{value:new THREE.Color()},
    cloudShadow:{value:new THREE.Color()},sun:{value:new THREE.Vector3()},moon:{value:new THREE.Vector3()},
    sunAmount:{value:0},sunLight:{value:new THREE.Color()},nightAmount:{value:0}};
  const cloudColors={
    night:['#8c80bd','#565184','#3c375e'],
    dawn:['#ffecc9','#e1a6bb','#9e80b6'],
    day:['#fff5d6','#b9e4ed','#74b5d1'],
    dusk:['#ffc891','#e28aab','#9463ae'],
  };
  const cloudPalettes=Object.fromEntries(Object.entries(cloudColors).map(([id,palette])=>
    [id,palette.map(color=>new THREE.Color(color))]));
  const cloudUniforms=[uniforms.cloudLight,uniforms.cloudShade,uniforms.cloudShadow];
  const sky=new THREE.Mesh(cartoonSkyGeometry(THREE,mobile),new THREE.ShaderMaterial({
    uniforms,side:THREE.FrontSide,depthWrite:true,toneMapped:false,
    vertexShader:`
      attribute vec4 cloudNormal;
      varying vec3 skyDirection;
      varying float cloudTone;
      varying float cloud;
      uniform vec3 sun;
      void main() {
        skyDirection=position; cloud=cloudNormal.w;
        cloudTone=.45*dot(cloudNormal.xyz,normalize(vec3(sun.x,abs(sun.y)+.42,sun.z)))+.55*cloudNormal.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        // Cloud depth keeps the near puffs in front of far ones, but never
        // lets them cover scenery, vehicles or other world objects.
        gl_Position.z=gl_Position.w*.999999-(cloud>1.5?.0008:cloud*.006);
      }
    `,
    fragmentShader:`
      uniform vec3 edge; uniform vec3 middle; uniform vec3 zenith;
      uniform vec3 cloudLight; uniform vec3 cloudShade; uniform vec3 cloudShadow;
      uniform vec3 sun; uniform vec3 moon; uniform vec3 sunLight;
      uniform float sunAmount; uniform float nightAmount;
      varying vec3 skyDirection; varying float cloudTone; varying float cloud;
      void main() {
        vec3 dir=normalize(skyDirection);
        vec3 paint=mix(edge,middle,smoothstep(0.0,0.43,dir.y));
        paint=mix(paint,zenith,smoothstep(.21,.94,dir.y));
        if(cloud>1.5) {
          if(nightAmount<.01)discard;
          paint=mix(paint,vec3(.72,.79,.98),nightAmount*.85);
        } else if(cloud>.5){
          // Soft antialiasing on hard cel bands, no texture/alpha overdraw.
          float soft=max(.018,fwidth(cloudTone)*.78);
          vec3 puff=mix(cloudShadow,cloudShade,smoothstep(-.43-soft,-.43+soft,cloudTone));
          puff=mix(puff,cloudLight,smoothstep(.31-soft,.31+soft,cloudTone));
          puff=mix(puff,cloudLight,smoothstep(-.25,.75,cloudTone)*.15);
          paint=mix(paint,puff,smoothstep(.025,.23,dir.y)*.96);
        } else {
          float light=dot(dir,sun);
          float glow=smoothstep(.78,1.0,light)*sunAmount;
          paint=mix(paint,sunLight,glow*.25);
          paint=mix(paint,sunLight,smoothstep(.9983,.9990,light)*sunAmount);
          float lunar=dot(dir,moon);
          paint=mix(paint,vec3(.62,.70,.92),smoothstep(.9990,.99936,lunar)*nightAmount);
        }
        gl_FragColor=vec4(paint,1.0);
        #include <colorspace_fragment>
      }
    `,
    extensions:{derivatives:true},
  }));
  sky.name='One-draw 3D cartoon sky';
  sky.frustumCulled=false;
  sky.renderOrder=10000;
  sky.raycast=()=>{};
  sky.onBeforeRender=(_renderer,_scene,camera)=>sky.matrixWorld.setPosition(
    camera.matrixWorld.elements[12],camera.matrixWorld.elements[13],camera.matrixWorld.elements[14]);
  const colors=[scene.fog.color,uniforms.middle.value,uniforms.zenith.value,
    ambient.color,ambient.groundColor,key.color];
  let lastHour;
  const weights={};
  function setHour(hour){
    if(hour===lastHour)return;
    lastHour=hour;
    const {twilight,daylight,phase}=cartoonLightWeights(hour,weights);
    const base=palettes.night,accent=palettes[phase],day=palettes.day;
    for(let i=0;i<6;i++)colors[i].copy(base[i]).lerp(accent[i],twilight).lerp(day[i],daylight);
    uniforms.edge.value.copy(scene.fog.color);
    scene.background.copy(scene.fog.color);
    for(let i=0;i<cloudUniforms.length;i++)cloudUniforms[i].value.copy(cloudPalettes.night[i])
      .lerp(cloudPalettes[phase][i],twilight).lerp(cloudPalettes.day[i],daylight);
    const orbit=(hour-6)*Math.PI/12,solar=Math.sin(orbit),east=Math.cos(orbit);
    uniforms.sun.value.set(-east*.92,solar*.88,-.34).normalize();
    uniforms.moon.value.set(east*.74,Math.max(.16,-solar*.64),.56).normalize();
    uniforms.sunAmount.value=eased(-.17,.14,solar);
    uniforms.nightAmount.value=1-eased(-.34,-.08,solar);
    uniforms.sunLight.value.copy(accent[5]).lerp(day[5],daylight);
    ambient.intensity=(base[6]+(accent[6]-base[6])*twilight)*(1-daylight)+day[6]*daylight;
    key.intensity=(base[7]+(accent[7]-base[7])*twilight)*(1-daylight)+day[7]*daylight;
    warm.intensity=34*(1-daylight*.86);
    store.intensity=22*(1-daylight*.28);
  }
  // Match the gradient's horizon to fog; the horizon never clips terrain.
  scene.add(sky);
  setHour(6);
  return {setHour};
}
