import * as T from 'three';
const {sin,cos,PI}=Math;
export function group(parent,x=0,y=0,z=0){
  const node=new T.Group();node.position.set(x,y,z);parent.add(node);return node;
}
// Build the bind pose off-scene. Only changing transforms travel to the GPU.
export function atelier(scene){
  const shapes={rock:new T.DodecahedronGeometry(.5),gem:new T.OctahedronGeometry(.5),
    oval:new T.SphereGeometry(.5,12,9),box:new T.BoxGeometry(),cone:new T.ConeGeometry(.5,1,10),
    drum:new T.CylinderGeometry(.5,.5,1,12),skirt:new T.CylinderGeometry(.32,.5,1,12)};
  const materials={lit:new T.MeshStandardMaterial({roughness:.78,flatShading:true}),
    soft:new T.MeshStandardMaterial({roughness:.67}),glow:new T.MeshBasicMaterial({toneMapped:false}),
    silk:new T.MeshBasicMaterial({transparent:true,opacity:.58,depthWrite:false})};
  function batch(moving=false){
    const root=new T.Group(),parts=new Map(),sets=[];
    function add(parent,shape,c,x,y,z,w,h,d,rx=0,ry=0,rz=0,finish=shape==='oval'?'soft':'lit'){
      const a=group(parent,x,y,z);a.scale.set(w,h,d);a.rotation.set(rx,ry,rz);
      const id=shape+finish;
      if(!parts.has(id))parts.set(id,{shape,finish,list:[]});
      let anchor=a;
      while(anchor.parent!==root)anchor=anchor.parent;
      parts.get(id).list.push([a,new T.Color(c),anchor]);return a;
    }
    function update(){
      root.updateMatrixWorld(true);
      for(const [mesh,list] of sets){
        let count=0,changed=false;
        for(const part of list){
          if(!part[2].visible)continue;
          mesh.setMatrixAt(count,part[0].matrixWorld);
          if(part[3]!==count||mesh.userData.order[count]!==part){
            mesh.setColorAt(count,part[1]);mesh.userData.order[count]=part;part[3]=count;changed=true;
          }
          count++;
        }
        mesh.count=count;
        if(changed)mesh.instanceColor.needsUpdate=true;
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
    function finish(){

      for(const {shape,finish,list} of parts.values()){
        const m=new T.InstancedMesh(shapes[shape],materials[finish],list.length);
        m.userData.order=[];
        if(moving){m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.frustumCulled=false;}
        scene.add(m);sets.push([m,list]);
      }
      update();
      if(!moving){for(const [m] of sets){m.computeBoundingSphere();delete m.userData.order;}sets.length=0;parts.clear();root.clear();}
    }
    return {root,add,finish,update};
  }
  return batch;
}

export function actor(batch,id,variant=0){
  const {root,add}=batch,body=group(root),hips=group(body,0,.89),torso=group(hips),head=group(torso,0,.78,.016);
  const fairy=id==='fairy',guard=id==='guard',king=id==='king',guide=id==='aras',beard=guide||king;
  const hair=fairy?(variant?'#341d2c':'#a24222'):king?'#291929':'#4a231c';
  const coat=guard?'#303880':guide?'#096257':king?'#722170':fairy?(variant?'#178686':'#9f55bc'):variant?'#344f95':'#9d3346';
  const skin=guard?'#dc9169':king?'#c47b58':'#edaa7b',cloth='#fff0ce',steel='#acc4dd',gold='#ffbd42',boot='#492530';
  const ball=(n,c,...args)=>add(n,'oval',c,...args),stone=(n,c,...args)=>add(n,'rock',c,...args);
  ball(torso,coat,0,.31,0,fairy?.37:.56,.7,.35);
  add(torso,'skirt',coat,0,.04,0,.53,.36,.4);
  add(torso,'drum',boot,0,.145,0,.48,.088,.382);
  add(torso,'box',gold,0,.145,.2,.125,.076,.024);
  add(torso,'box',boot,0,.145,.217,.081,.043,.014);
  if(!fairy){
    stone(torso,coat,0,.35,-.16,.74,.55,.37);
    add(torso,'skirt',coat,0,-.034,-.24,.85,1,.18,.18);
    add(torso,'box',gold,0,-.523,-.323,.64,.022,.047);
    if(guide){
      add(torso,'box',boot,0,.38,.174,.08,.53,.038,0,0,-.72);
      add(torso,'drum','#ab6d3c',0,.32,-.37,.22,.63,.22,0,0,1.57);
    }
  }else{
    add(torso,'skirt',coat,0,-.14,0,.69,.62,.54);
    for(let j=0;j<9;j++)ball(torso,variant?'#75dac5':'#d399ee',sin(j*.7)*.229,-.24,cos(j*.7)*.187,.21,.52,.2,-cos(j*.7)*.36,0,sin(j*.7)*.36);
  }
  ball(torso,king?cloth:guard?steel:coat,0,.564,-.018,king?.85:.692,.185,.41);
  add(torso,'drum',skin,0,.65,0,.204,.2,.21);
  add(torso,'gem',gold,0,.541,.203,.145,.146,.065);
  ball(torso,'#ac3951',0,.54,.23,.054,.054,.029);
  if(guard||king){
    for(let i=0;i<8;i++)add(torso,'gem',gold,.087*sin(i*.785),.355+.087*cos(i*.785),.187,.03,.08,.015,0,0,-i*.785);
    ball(torso,gold,0,.355,.189,.106,.106,.038);
  }
  ball(head,skin,0,.068,0,.427,.476,.389);
  ball(head,skin,0,-.027,.03,.358,.304,.346);
  if(beard)stone(head,hair,0,-.087,.036,.362,.24,.353);
  ball(head,skin,0,-.06,.142,.276,.158,.143);
  ball(head,'#dd8a68',0,.018,.206,.068,.086,.076);
  const jaw=group(head,0,-.057,.211);
  ball(jaw,'#501729',0,0,0,.15,.077,.027);
  ball(jaw,'#fff9e9',0,.022,.005,.117,.023,.022);
  ball(jaw,'#fa7980',0,-.021,.003,.087,.022,.021);
  stone(head,hair,0,.19,-.042,.485,.35,.451);
  stone(head,hair,0,.084,-.124,.44,.387,.231);
  if(!guard){
    for(let j=-2;j<=2;j++)stone(head,j%2?hair:(fairy&&!variant?'#cd622f':'#633123'),j*.078,.25-.015*j*j,.113,.15,.195,.207,.12,.03,-.8);
    stone(head,hair,-.073,.281,.126,.33,.147,.219,.36,0,.43);
    if(fairy){
      for(let j=0;j<6;j++)stone(head,hair,0,.149-j*.106,-.184,.45-j*.023,.236,.253);
      for(const s of [-1,1])for(let j=0;j<4;j++)ball(head,hair,s*(.168+j*.017),.122-.12*j,-.118,.134,.269,.221,0,.3,s*.16);
    }
  }else{
    ball(head,steel,0,.2,0,.511,.36,.48);
    add(head,'drum',steel,0,.163,0,.54,.06,.49);
    add(head,'drum',gold,0,.193,0,.495,.023,.47);
    ball(head,coat,0,.426,-.12,.112,.225,.398,.51);
    ball(head,coat,0,.35,-.308,.097,.265,.118,-.33);
  }
  if(king){
    add(head,'drum',gold,0,.322,0,.472,.13,.43);
    for(let i=0;i<8;i++){
      const p=group(head);p.rotation.y=i*PI/4;
      add(p,'cone',gold,0,.439,.191,.143,.21,.081,-.05);
      add(p,'gem','#e42152',0,.359,.221,.062,.092,.044);
    }
  }
  const sides=[];
  for(const s of [-1,1]){
    const eye=group(head,.083*s,.072,.177);
    eye.rotation.y=.33*s;
    ball(eye,'#fff6ec',0,0,0,.115,.077,.039);
    ball(eye,hair,-s*.009,0,.018,.056,.065,.018);
    ball(eye,'#1a1123',-s*.009,0,.025,.036,.047,.01);
    ball(eye,'#ffffff',-.008*s+.009,.013,.032,.013,.014,.008);
    const brow=ball(head,hair,s*.089,.137,.183,.139,.032,.032,0,.33*s,.14*s);
    ball(head,skin,s*.209,.051,-.005,.078,.138,.075,0,0,-.4*s);
    if(guide||fairy)add(head,'cone',skin,s*.254,.099,0,.077,.145,.065,0,0,-s*.93);
    if(fairy){ball(head,gold,.213*s,-.017,.016,.036,.088,.036);ball(head,cloth,s*.183,.192,.151,.083,.086,.062);}
    if(guard)stone(head,steel,.218*s,.066,-.037,.081,.26,.257);
    else if(beard)stone(head,hair,s*.165,-.047,.078,.055,.186,.097,0,0,-s*.22);
    if(beard||(guard&&!variant))ball(head,hair,s*.056,-.021,.209,.136,.038,.038,0,0,-s*.23);
    const arm=group(torso,s*(fairy?.205:.293),.504),elbow=group(arm,0,-.312);
    ball(arm,guard?steel:king?coat:cloth,0,-.138,0,.175,.386,.18);
    stone(arm,guard?steel:king?cloth:coat,0,-.002,0,.225,.209,.24);
    add(elbow,'skirt',fairy?skin:guard?steel:king?coat:boot,0,-.138,0,.141,.278,.137);
    add(elbow,'drum',gold,0,-.236,0,.141,.032,.146);
    ball(elbow,skin,0,-.328,.02,.117,.167,.143);
    ball(elbow,skin,-s*.049,-.312,.054,.057,.094,.063);
    const thigh=group(hips,s*.127,-.04),knee=group(thigh,0,-.398);
    ball(thigh,'#594052',0,-.189,0,.209,.502,.226);
    add(knee,'drum',guard?steel:boot,0,-.202,0,.166,.361,.169);
    add(knee,'drum','#905237',0,-.111,0,.187,.093,.199);
    ball(knee,boot,0,-.39,.057,.196,.151,.325);
    const wing=group(torso,s*.09,.46,-.15);
    if(fairy)for(let j=0;j<2;j++){
      const tip=group(wing,.312*s,j?-.173:.211);
      tip.rotation.z=s*(j?1.07:-.78);
      add(tip,'oval',j?'#ffb2e0':'#ffedb3',0,0,0,.307,.888,.048,0,0,0,'silk');
      add(tip,'gem','#fff4bc',0,0,.026,.052,.72,.036,0,0,0,'glow');
      for(let n=-2;n<=2;n++)ball(tip,cloth,s*.126*(1-n*n*.089),n*.121,0,.034,.034,.038);
    }
    sides.push({s,eye,brow,thigh,knee,arm,elbow,wing});
  }
  const spear=group(body,.42,1,.36);
  if(guard){
    add(spear,'drum',boot,0,0,0,.045,2.12,.045);
    add(spear,'drum',gold,0,1.01,0,.078,.162,.078);
    add(spear,'gem',steel,0,1.223,0,.183,.443,.133);
  }
  return function pose(params){
    body.visible=!!params;
    if(!params)return;
    const {x,y=0,z,yaw=0,t,walk=0,talk=0,emote=false,wave=0,point=0,sit=0,aim=0,gaze=0,size=1}=params;
    const stride=t*(walk>1?12:7.6),swing=sin(stride)*Math.min(1.36,walk);
    body.scale.setScalar(size*(fairy?.78:king?1.15:guard?1.07:1));
    body.position.set(x,y+(fairy?.45+.106*sin(3*t):.038*Math.abs(swing))-.419*sit,z);
    body.rotation.y=yaw;torso.rotation.x=.07*walk+.085*sit+.019*sin(t*2);
    torso.rotation.z=(emote?.026:.009)*cos(3*t);
    head.rotation.set(.039*sin(t*3)+(emote?.056*sin(t*7):0)+(king?-.11:0)+aim*.22,gaze+.066*sin(t*1.8),.042*sin(2*t));
    jaw.scale.set(1-.29*talk,.095+talk,1);
    for(const {s,eye,brow,thigh,knee,arm,elbow,wing} of sides){
      eye.scale.y=(t+variant*.3)%3.42<.11?.07:1;
      brow.position.y=.134+(emote?.021*(.5+.5*sin(t*5)):0);
      brow.rotation.z=s*(guard||king?.24:-.094+.11*sin(t*3));
      thigh.rotation.x=-.607*s*swing-sit*1.36;knee.rotation.x=.46*Math.max(0,s*swing)+sit*1.23;
      wing.rotation.y=s*(.46+.31*sin(10*t));
      const gesture=emote?(.5+.5*sin(4*t+s)):0;
      arm.rotation.set(.448*s*swing-.29*gesture-sit*.61-(s<0?wave*2.21:point*1.22),0,s*(.168+.145*gesture+(s<0?wave*.56:point*.57)));
      elbow.rotation.x=-.219-.75*gesture-.27*sit-(s<0?wave*.56:point*.22);
      if(guard&&s>0){arm.rotation.x=-.24;elbow.rotation.x=-.89;}
    }
    spear.rotation.x=aim*1.853;spear.position.set(.39-.29*aim,1.02+.026*sin(stride),.383);
  };
}
