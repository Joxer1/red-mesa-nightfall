// One camera-centered, 112-triangle sky. It draws behind the world, with no
// extra render target, outline pass, light, shadow, or per-frame allocation.
export const CARTOON_MESAS=[0xc36b4f,0xb75b4c,0x8d5273,0xc97b52];
const PALETTES={
  night: [0x4f4079,0x302855,0x171731,0xa5a3ea,0x694978,0xb1ccfa, .90,.58],
  dawn:  [0xffb980,0xce81a5,0x5a9cbe,0xffdfd5,0xc59a87,0xffc190,1.36,.98],
  day:   [0xa6e0d6,0x68c8cd,0x2997b2,0xe2fbf4,0xd4a17a,0xffedc7,1.42,1.65],
  dusk:  [0xffad85,0xe7799e,0x6a51a4,0xffd4dd,0xa57594,0xffa276,1.24,1.21],
};
const eased=(a,b,n)=>{const t=Math.max(0,Math.min(1,(n-a)/(b-a)));return t*t*(3-2*t);};
export function cartoonLightWeights(rawHour,weights={}){
  const hour=((rawHour%24)+24)%24;
  const daylight=eased(5.85,9,hour)*(1-eased(15.75,19.5,hour));
  const twilight=eased(4.65,6.55,hour)*(1-eased(18.5,20.45,hour));
  weights.twilight=twilight;weights.daylight=daylight;weights.phase=hour<12?'dawn':'dusk';
  return weights;
}

function cloudAtlas(THREE){
  // Scalloped silhouettes painted into a tiny, reusable equirectangular mask.
  // No cloud geometry, shadow casters, or translucent objects.
  const w=512,h=128,pixels=new Uint8Array(w*h*4);
  const banks=[[.07,.61,.061,.026],[.24,.69,.087,.022],[.43,.57,.058,.021],
    [.58,.66,.086,.02],[.73,.59,.062,.025],[.89,.72,.087,.023],[.97,.55,.040,.014]];
  const puffs=[[-.48,-.05,.51,.46],[-.16,.2,.57,.81],[.24,.26,.47,.94],[.58,-.07,.40,.48]];
  const ellipse=(x,y,rx,ry)=>Math.hypot(x/rx,y/ry);
  for(let iy=0;iy<h;iy++)for(let ix=0;ix<w;ix++){
    const u=(ix+.5)/w,v=(iy+.5)/h;
    let cover=0,shade=0;
    for(const [cx,cy,sx,sy] of banks){
      const x=((u-cx+1.5)%1-.5)/sx,y=(v-cy)/sy;
      if(Math.abs(x)>1.2||y<-.6||y>1.3)continue;
      let d=ellipse(x,y+.09,1,.38);
      for(const [px,py,rx,ry] of puffs)d=Math.min(d,ellipse(x-px,y-py,rx,ry));
      const alpha=1-eased(.96,1.055,d);
      if(alpha>cover){cover=alpha;shade=eased(-.16,-.04,y+.055*Math.sin(x*6));}
    }
    const i=(iy*w+ix)*4;
    pixels[i]=Math.round(shade*255);pixels[i+1]=Math.round(cover*255);pixels[i+3]=255;
  }
  const atlas=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat);
  atlas.wrapS=THREE.RepeatWrapping;atlas.minFilter=atlas.magFilter=THREE.LinearFilter;atlas.needsUpdate=true;
  return atlas;
}

export function createCartoonArt(THREE,scene,{ambient,key,warm,store}){
  const palettes=Object.fromEntries(Object.entries(PALETTES).map(([k,row])=>[k,
    row.map((v,i)=>i<6?new THREE.Color(v):v)]));
  const uniforms={edge:{value:new THREE.Color()},middle:{value:new THREE.Color()},
    zenith:{value:new THREE.Color()},clouds:{value:cloudAtlas(THREE)},
    cloudLight:{value:new THREE.Color()},cloudShade:{value:new THREE.Color()},cloudOpacity:{value:0}};
  const cloudDay=new THREE.Color(0xfff6cf),cloudDayShadow=new THREE.Color(0xaacfc9);
  const cloudDusk=new THREE.Color(0xffd0ad),cloudDuskShadow=new THREE.Color(0xd48fa2);
  const sky=new THREE.Mesh(new THREE.SphereGeometry(115,14,5),new THREE.ShaderMaterial({
    uniforms,side:THREE.BackSide,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec3 skyDirection;
      varying vec2 skyUv;
      void main() { skyDirection=position; skyUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z=gl_Position.w*0.999999; }
    `,
    fragmentShader:`
      uniform vec3 edge;
      uniform vec3 middle;
      uniform vec3 zenith;
      uniform sampler2D clouds;
      uniform vec3 cloudLight;
      uniform vec3 cloudShade;
      uniform float cloudOpacity;
      varying vec3 skyDirection;
      varying vec2 skyUv;
      void main() {
        float altitude=normalize(skyDirection).y;
        vec3 paint=mix(edge,middle,smoothstep(0.0,0.46,altitude));
        paint=mix(paint,zenith,smoothstep(0.24,0.98,altitude));
        vec2 puff=texture2D(clouds,skyUv).rg;
        paint=mix(paint,mix(cloudShade,cloudLight,puff.r),puff.g*cloudOpacity);
        gl_FragColor=vec4(paint,1.0);
        #include <colorspace_fragment>
      }
    `
  }));
  sky.name='Painted desert sky';
  sky.frustumCulled=false;
  // Draw after opaque geometry so depth testing rejects the covered pixels.
  sky.renderOrder=10000;
  sky.onBeforeRender=(_renderer,_scene,camera)=>{
    sky.position.setFromMatrixPosition(camera.matrixWorld);
    sky.matrixWorld.setPosition(sky.position);
  };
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
    uniforms.cloudLight.value.copy(cloudDusk).lerp(cloudDay,daylight);
    uniforms.cloudShade.value.copy(cloudDuskShadow).lerp(cloudDayShadow,daylight);
    uniforms.cloudOpacity.value=twilight*.62+daylight*.23;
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
