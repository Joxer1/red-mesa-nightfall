import * as T from 'three';
import {atelier,group,actor} from './seher-cast.mjs';
const {sin,cos,PI}=Math;
const vertexShader='varying vec2 v;varying vec3 p;void main(){v=uv;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
function effect(geometry,uniforms,code){
  return new T.Mesh(geometry,new T.ShaderMaterial({uniforms,vertexShader,side:T.DoubleSide,
    fragmentShader:'varying vec2 v;varying vec3 p;uniform float time,night,rise;void main(){'+code+'}'}));
}
export function portal(scene){
  const root=group(scene);root.visible=false;
  const u={time:{value:0}};
  const vortex=effect(new T.CircleGeometry(1,64),u,`
    float r=length(p.xy);float a=atan(p.y,p.x)+time*2.+r*6.;
    float q=sin(7.*a+sin(4.*a-time*5.)+30.*r+time*4.);
    vec3 c=mix(vec3(.5,.15,.67),vec3(1.,.55,.29),r);
    c+=vec3(1.,.85,.36)*(.5*pow(abs(q),8.)+.6*pow(r,3.)+.5*(1.-r));
    gl_FragColor=vec4(c,1.);`);
  root.add(vortex);
  const ring=group(root);
  for(let j=0;j<2;j++){
    const rim=new T.Mesh(new T.TorusGeometry(1+j*.113,j?.009:.035,6,72),new T.MeshBasicMaterial({color:j?0xffb847:0xfffaca,toneMapped:false}));
    ring.add(rim);
  }
  const gem=new T.OctahedronGeometry(.055),gold=new T.MeshBasicMaterial({color:0xffe475,toneMapped:false});
  const jewels=new T.InstancedMesh(gem,gold,24),o=new T.Object3D();
  for(let i=0;i<24;i++){const a=i*PI/12;o.position.set(1.11*cos(a),1.11*sin(a),0);o.scale.set(i%3?1:2.7,.68,1);o.rotation.z=a;o.updateMatrix();jewels.setMatrixAt(i,o.matrix);}
  ring.add(jewels);root.rotation.y=PI/2;
  return {root,show(x,y,z,t,width){root.visible=true;root.position.set(x,y+1.33,z);root.scale.setScalar(width*.54);u.time.value=t;ring.rotation.z=t*.53;}};
}
export function landscape(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.045,340);
  const batch=atelier(scene),land=batch(),cast=batch(true),{root,add}=land;
  let seed=583;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const fog=new T.FogExp2(0xffb6b4,.016);scene.fog=fog;
  const day=new T.Color(0xffb6b4),dusk=new T.Color(0x342c6e);
  const hemi=new T.HemisphereLight(0xffedd9,0xe9b0bf,1.72),sun=new T.DirectionalLight(0xffe5ba,2.05);
  sun.position.set(7,11,4);scene.add(sun,hemi);
  const uniforms={time:{value:0},night:{value:0},rise:{value:0}};
  const sky=effect(new T.SphereGeometry(222,36,20),uniforms,`
    vec3 d=normalize(p);
    vec3 ray=normalize(vec3(.73,rise,-1.));float h=max(0.,d.y);
    vec3 col=mix(vec3(1.,.77,.54),vec3(1.,.53,.71),smoothstep(0.,.32,h));
    col=mix(col,vec3(.42,.32,.76),smoothstep(.26,.86,h));
    float glow=length(d-ray);
    col+=vec3(.36,.34,.14)*exp(-glow*5.);
    col=mix(col,vec3(1.,1.,.85),1.-smoothstep(.086,.088,glow));
    float mist=sin(d.x*14.+time*.018)+sin(33.*d.x+time*.04)*.37+sin(d.x*61.-time*.033)*.26;
    float cloud=sin(h*57.+mist)+.36*cos(h*103.+d.x*11.);
    col=mix(col,vec3(1.,.84,.81),.36*smoothstep(.62,1.22,cloud)*smoothstep(.1,.24,glow)*smoothstep(.02,.28,h));
    vec3 n=mix(vec3(.52,.31,.61),vec3(.049,.046,.22),smoothstep(0.,.55,h));
    vec3 a=floor(d*184.);
    float star=step(.986,fract(sin(dot(a,vec3(24.12,63.22,88.25)))*3212.));
    n+=star*(1.-smoothstep(.01,.23,length(fract(d*184.)-.5)))*(.84+.15*sin(time*2.+d.x*97.));
    gl_FragColor=vec4(mix(col,n,night),1.);`);
  sky.material.depthWrite=false;sky.renderOrder=-10;scene.add(sky);
  const sea=effect(new T.PlaneGeometry(345,345),uniforms,`
    vec3 d=normalize(vec3(p.x,-1.6,-p.y));
    float a=sin(p.y*5.+sin(p.x*.83+time)+time*1.7)+sin(13.*p.y+1.2*sin(p.x*2.+time)+time);
    float glint=pow(max(0.,dot(normalize(d.xz),normalize(vec2(.73,-1.)))),75.);
    vec3 color=mix(vec3(.06,.68,.75),vec3(.98,.61,.71),smoothstep(4.,68.,length(p.xy)));
    color+=vec3(.09,.09,.13)*a+glint*(.41+smoothstep(.18,.28,a)*.55)*vec3(1.,.75,.35);
    gl_FragColor=vec4(mix(color,color*vec3(.23,.24,.55),night),1.);`);
  sea.rotation.x=-PI/2;scene.add(sea);
  const box=(c,...v)=>add(root,'box',c,...v),rock=(c,...v)=>add(root,'rock',c,...v),pole=(c,...v)=>add(root,'drum',c,...v);
  const gold='#ffbd46',navy='#393889',light='#fff0aa',wood='#804439',ivory='#ffdfbb';
  const glow=(x,y,z,w,h=w,d=w,c=light)=>add(root,'rock',c,x,y,z,w,h,d,0,0,0,'glow');
  const stone=()=>pick(['#77678c','#9b7994','#876480','#656287']);
  function tree(x,z,h,pink=false,y=0){
    pole(wood,x,y+h*.34,z,h*.108,h*.73,h*.108);
    if(pink){
      for(let j=0;j<11;j++){
        const a=j*2.4,r=h*(.12+.23*rand());
        rock(pick(['#ff8eaa','#dd3977','#ff628e','#ffa7bd']),x+cos(a)*r,y+h*(.71+rand()*.31),z+sin(a)*r,h*.52,h*.4,h*.51,0,a);
        if(j<4)pole(wood,x+cos(a)*r*.53,y+h*.64,z+sin(a)*r*.53,h*.059,h*.44,h*.059,.5*sin(a),0,-.51*cos(a));
      }
    }else for(let j=0;j<4;j++)add(root,'cone',['#194355','#265865','#227370','#398879'][j],x,y+h*(.37+j*.157),z,h*(.49-j*.081),h*.48,h*(.49-j*.081));
  }
  function bloom(x,z,y=0){
    const r=.32+rand()*.48;
    rock(pick(['#498657','#617e41','#84ad50']),x,y+.083,z,r,.43,r);
    const petal=pick(['#ff517f','#ff9fac','#ffe669','#fff7e7','#c483ff']);
    for(let i=0;i<5;i++)rock(petal,x+(rand()-.5)*r,y+.19+.16*rand(),z+(rand()-.5)*r,.14,.151,.139);
  }
  box('#77a955',-23,-1.52,-49,55,3,156);
  box('#80b85d',3.5,-1.55,-77,12,3,102);
  for(let j=0;j<77;j++){
    const z=7-j*1.16;
    box(pick(['#d9a578','#ddb58b','#e6b58d']),0,-.076,z,4.12,.16,1.21);
    for(let i=0;i<6;i++)rock(pick(['#eebc91','#e4a87b','#f2c8a1']),rand()*3.76-1.88,.002,z+rand()-.5,.47,.034,.31,0,rand()*4);
    for(const s of [-1,1])if(j<48||j>52)bloom(s*(2.15+rand()*.78),z);
  }
  for(let i=0;i<80;i++){
    const a=i*2.4,x=sin(a)*(.56+rand()*.4)*82,z=cos(a)*76-45;
    if(x>14&&z<6)continue;
    const h=15+rand()*39;
    rock(stone(),x,0,z,31,h,31,0,rand()*PI);rock('#ffdbe3',x,h*.36,z,14,h*.35,14);
  }
  for(let i=0;i<185;i++){
    const x=rand()*53-29,z=4-78*rand();
    if((x>6.7&&x<10&&z<-39)||(x<-18)||(x<-5&&z>-10))tree(x,z,4+rand()*12,i%10===0);
  }
  for(let j=0;j<30;j++){
    const z=-j*1.35+7;
    if(z>-25){
      rock(stone(),4.1,-1.36,z,1.95,2.9,2.4);
      if(j%2===0){
        pole(wood,3,.52,z,.17,1.2,.17);pole(gold,3,1,z,.191,.08,.191);
        if(j<22)box(wood,3,.825,z-1.35,.097,.108,2.82);
      }
    }
    const h=10+5*rand();
    if(z<-5&&z>-24){
      rock(stone(),-10,h*.3,z,8,h*1.5,5.8);
      tree(-10,z,3+rand()*4,j%5===0,h*.84);
    }
  }
  // The water crosses the path below a low stone bridge, then drops to the sea.
  for(let i=0;i<8;i++){
    const h=10+rand()*2.5,z=-10-i*1.23;
    const falls=effect(new T.PlaneGeometry(1.87,h+1),uniforms,`
      float a=.5+.26*sin(58.*v.x+sin(v.y*7.+time*5.)*.7)+.24*cos(29.*v.x+sin(time+v.y*8.));
      float b=sin(27.*v.y+time*14.+sin(v.x*17.)*3.);
      vec3 c=mix(vec3(.41,.63,.92),vec3(.95,.98,1.),.56*a+.25*b+.45*pow(1.-v.y,3.));
      gl_FragColor=vec4(c*(1.-night*.6),1.);`);
    falls.position.set(-5.86+.24*rand(),h/2,z);falls.rotation.y=1.45;falls.rotation.z=-.09;scene.add(falls);
    for(let j=0;j<7;j++)rock('#d1f8ff',-5+rand()*1.43,.095+rand()*.24,z+rand(),.95,.7,.94);
  }
  box('#55d5d9',-3.93,.021,-15,3.52,.044,10);
  for(let i=0;i<17;i++)rock('#5ed0dc',4.92,-.6,-11-i*.56,1.7,2.2,1.5);
  for(const [x,z,h] of [[-4,-3,6],[-4,-23,5],[5,-30,6],[-6,-36,7],[6,-43,6],[-16,-47,7],[-12,-39,5],[4,-55,6]])tree(x,z,h,true);
  function hut(x,z,h,c){
    pole(ivory,x,h*.46,z,h*1.21,h,h*1.21);
    rock(c,x,h,z,h*1.97,h*1.23,h*1.97);
    for(let i=0;i<13;i++)rock('#ffdace',x+.59*h*sin(i*2.4),h*(1.31+.12*rand()),z+.59*h*cos(i*2.4),.42,.26,.45);
    const dir=Math.sign(-x);
    for(let i=-1;i<=1;i++){
      const a=i*.98,b=x+dir*.597*h*cos(a),d=z+.597*h*sin(a);
      box(wood,b,.42*h,d,.2,i?.98:2,1.06,0,-a*dir);
      glow(b+dir*.1*cos(a),.494*h,d+.1*sin(a),.74,.779,.737);
      box(wood,b+dir*.43*cos(a),.49*h,d+.43*sin(a),.065,.78,.07);
    }
    pole(wood,x+.65,h*1.46,z,.31,1.3,.31);pole(gold,x+.65,h*1.693,z,.41,.132,.41);
  }
  for(let j=0;j<6;j++)hut(j%2?6:-6,-27-j*3.49,2.42+rand()*.69,j%3?'#bd3969':'#9d5abc');
  for(let j=0;j<13;j++){
    const x=j%2?2.96:-2.96,z=-3-j*4.8;
    if(j===10||j===12)continue;
    pole(wood,x,1.24,z,.12,2.54,.12);pole(gold,x,2.56,z,.42,.097,.42);
    glow(x,2.845,z,.44,.56,.44);add(root,'cone',wood,x,3.2,z,.64,.36,.64);
    if(j>5)for(let k=1;k<10;k++)glow(x-x*k*.2,2.83-.4*sin(k*.314),z-4.8*k*.1,.082);
  }
  function tower(x,z,r,h){
    pole(ivory,x,h*.5,z,r,h,r);
    for(let i=0;i<3;i++)pole('#c08d88',x,h-i*.28,z,r+.48-i*.15,.214,r+.48-i*.15);
    for(let i=0;i<9;i++){
      const a=i*.698;
      box(navy,x+.5*r*sin(a),h-1.8,z+.5*r*cos(a),.36,1.28,.24,0,a);
      glow(x+.51*r*sin(a),h-1.66,z+.51*r*cos(a),.173,.89,.176);
    }
    add(root,'cone',navy,x,h+r*.86,z,r*1.25,r*1.8,r*1.25);
    pole(gold,x,h+r*1.8,z,.09,1.78,.09);
    box('#d5325b',x+.65,h+r*1.8+.55,z,1.38,.56,.033);
    glow(x,h+r*1.8+.92,z,.26);
  }
  for(let j=-3;j<=3;j++)tower(j*3.49,-80+rand()*4,3.8,23-Math.abs(j)*3+rand()*2);
  box(ivory,0,4,-76,30,8,6);
  for(const s of [-1,1]){
    tower(s*6.86,-69,5.4,10.93);
    box(ivory,s*9.6,3.21,-69,14.5,6.46,2.14);
    box(navy,s*3.56,4.31,-67.852,1.34,3.7,.091);
    glow(s*3.56,4.43,-67.75,.63,.63,.14);
    for(let i=0;i<10;i++)box(ivory,s*(i*1.51+.71),6.91,-69,.83,1,1.14);
    for(let j=0;j<8;j++){
      rock('#347057',s*(3.36+j*.59),.68,-57,1.48,1.75,1.61);
      bloom(s*(3.36+j*.59),-57,1.24);
    }
  }
  box(ivory,0,5.65,-69,5.07,1.77,2.11);
  for(let j=0;j<15;j++){const a=(j-7)*.204;box('#d19872',2.53*sin(a),3.34+2.53*cos(a),-67.87,.58,.481,.52,0,0,-a);}
  const doors=[-1,1].map(s=>{
    const hinge=group(cast.root,s*2.5,0,-68);
    for(let j=0;j<6;j++){
      const h=3.42+Math.sqrt(6.25-(2.29-j*.42)**2);
      cast.add(hinge,'box',j%2?'#954535':'#783431',-s*(j+.5)*.414,h/2,0,.408,h,.23);
    }
    for(let j=1;j<4;j++)cast.add(hinge,'box',gold,-s*1.25,j,.151,2.5,.13,.097);
    return hinge;
  });
  for(let j=0;j<42;j++){
    const a=j/41;rock('#cca57d',-14+13*a,-.018,-43-12.6*Math.min(1,a*1.26),2.14,.142,2.11);
    if(j%3===0)bloom(-15.5+13*a,-44-12.6*Math.min(1,a*1.26));
  }
  for(let i=0;i<14;i++)rock(stone(),-14+.71*sin(i*.45),.121,-45+.71*cos(i*.45),.41,.33,.39);
  for(let j=-1;j<=1;j++)pole(wood,-14,.205,-45,.26,1.19,.26,1.57,j);
  pole(wood,-14,.189,-46.38,.432,2.4,.442,0,0,1.57);
  const flames=Array.from({length:11},(_,i)=>cast.add(cast.root,'gem',i%2?'#ff7824':'#fff69c',-14+.34*sin(i*2.4),.55,-45+.34*cos(i*2.4),.31,.84,.34,0,0,0,'glow'));
  const fire=new T.PointLight(0xff832e,8,7);fire.position.set(-14,.96,-45);scene.add(fire);
  // Separate vaulted cell. The camera and companions stay behind the bars.
  const iron='#3b2c44';
  box('#655471',80,-.16,-4,20,.32,18);box(iron,80,6,-4,20,1,18);
  for(let i=-6;i<=6;i++){
    for(let j=0;j<8;j++)box(stone(),80+i*1.46+j%2*.64,.35+j*.71,-8,1.442,.692,.87);
    pole(iron,80+i*.53,2.4,-1.83,.116,4.8,.116);
    pole('#90624a',80+i*.53,.56,-1.83,.158,.23,.158);
  }
  for(const s of [-1,1]){
    box(iron,80+s*3.3,2.37,0,.65,5,4.2);pole(iron,80+s*3.3,2.5,-6,1.21,5,1.21);
    box(navy,80+s*1.23,3.21,-7.52,1.78,4.4,.1);
    glow(80+s*1.23,2.96,-7.41,.76,.76,.1);
    pole(wood,80+s*2.35,1.36,-5.61,.129,1.28,.129);
    glow(80+s*2.35,2.12,-5.61,.35,.69,.35,'#ffcd49');
    const lamp=new T.PointLight(0xff8738,12,6);lamp.position.set(80+s*2.35,2.29,-5.48);scene.add(lamp);
  }
  for(const y of [.26,3.52])box(iron,80,y,-1.83,6.6,.16,.14);

  const points=new T.BufferGeometry(),coords=new Float32Array(2200*3);
  for(let i=0;i<coords.length;i+=3){coords[i]=rand()*36-21;coords[i+1]=rand()*6;coords[i+2]=4-rand()*80;}
  points.setAttribute('position',new T.BufferAttribute(coords,3));
  const pollen=new T.Points(points,new T.PointsMaterial({color:0xfff4a2,size:.039,toneMapped:false}));scene.add(pollen);
  // Soft contact shadows follow the cast without a second light pass.
  const disc=new T.PlaneGeometry(1,1),shadowMat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,vertexShader,fragmentShader:`
    varying vec2 v; void main(){
      gl_FragColor=vec4(.10,.03,.18,.51*(1.-smoothstep(.015,.49,length(v-.5))));
    }`});
  const shadows=new T.InstancedMesh(disc,shadowMat,13),o=new T.Object3D();
  shadows.frustumCulled=false;scene.add(shadows);o.rotation.x=-PI/2;
  for(let i=0;i<39;i++){
    const z=-25-i*1.24;
    rock(stone(),9.5+rand(),-1.36,z,3.2,3.1,2.4);
    if(i%4===0)bloom(8.63,z);
  }
  const roles=['aras','fairy','fairy','guard','guard','king','fairy','fairy','fairy','fairy','traveler','traveler','traveler'];
  const actors=roles.map((id,i)=>actor(cast,id,i===4||i===2||i===8||i===11?1:0));
  land.finish();cast.finish();
  function draw(t,night,rise,open,cell,poses){
    uniforms.time.value=t;uniforms.night.value=night;uniforms.rise.value=rise;
    sky.position.copy(camera.position);sea.position.set(camera.position.x,-1.68,camera.position.z);
    pollen.position.set(sin(t*.39),.33*sin(t*.64),cos(t*.37));
    fog.color.copy(day).lerp(dusk,night);fog.density=cell?.035:.015;
    hemi.intensity=cell?.95:1.86-1.15*night;sun.intensity=cell?1.04:2.03-1.52*night;
    fire.intensity=9+1.45*sin(15*t);
    flames.forEach((a,i)=>{a.scale.y=.66+.235*sin(11*t+i);a.position.y=.447;a.rotation.z=.15*sin(i+7*t);});
    doors[0].rotation.y=open*1.48;doors[1].rotation.y=-open*1.48;
    actors.forEach((animate,i)=>{
      const p=poses[i];
      if(!p||Math.abs(p.z-camera.position.z)>31)animate(null);
      else animate({t:t+i*.43,...p});
    });
    let count=0;
    for(const p of poses)if(p){
      o.position.set(p.x,cell?.007:.058,p.z);o.scale.set(1.35,1.05,1);o.updateMatrix();
      shadows.setMatrixAt(count++,o.matrix);
    }
    shadows.count=count;shadows.instanceMatrix.needsUpdate=true;
    cast.update();
  }
  return {scene,camera,draw};
}
