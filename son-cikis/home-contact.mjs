const clamp=n=>Math.max(0,Math.min(1,n));
const ease=n=>{const t=clamp(n);return t*t*(3-2*t);};
const gate=(t,a,b,c,d)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));
const v=(x,y,z)=>({x,y,z});
const add=(a,b)=>v(a.x+b.x,a.y+b.y,a.z+b.z);
const sub=(a,b)=>v(a.x-b.x,a.y-b.y,a.z-b.z);
const mix=(a,b,w)=>v(a.x+(b.x-a.x)*w,a.y+(b.y-a.y)*w,a.z+(b.z-a.z)*w);

export const HOME_LEADING_LIPS=Object.freeze({
  'player-female':Object.freeze(v(0,.032,.106)),
  'player-male':Object.freeze(v(0,.020,.111))
});
export const HOME_GLASS_RIM=Object.freeze(v(0,.105,.051));
export const HOME_VIEW_LIPS=Object.freeze(v(.001,-.156,-.245));
export function homePerformance(key,t){
  const g=(a,b,c,d)=>gate(t,a,b,c,d);
  if(key==='eat'){
    const mouth=Math.max(g(.24,.375,.424,.51),g(.545,.64,.718,.775));
    const chew=g(.415,.450,.512,.555)+g(.709,.741,.814,.887);
    return {mouth,chew,inspect:g(.218,.272,.315,.385),freeHand:g(.249,.341,.714,.816),
      wipe:g(.815,.873,.897,.967),head:(.13*mouth+.035*Math.sin(105*t)*chew),roll:.12*g(.227,.282,.327,.38)};
  }
  if(key==='drink'){
    const mouth=Math.max(g(.29,.40,.437,.493),g(.497,.563,.66,.771));
    return {mouth,inspect:g(.226,.279,.321,.365),freeHand:g(.275,.365,.745,.843),
      head:-.16*mouth+.11*g(.448,.491,.526,.565),roll:-.037*mouth};
  }
  if(key==='wash'){
    const rub=g(.191,.228,.302,.361),mouth=g(.359,.482,.615,.692);
    return {mouth,rub,tap:Math.max(g(.085,.137,.153,.203),g(.797,.852,.869,.935)),
      face:g(.421,.487,.549,.635),head:.145*mouth+.13*g(.607,.662,.705,.773),
      roll:.041*Math.sin(t*82)*rub};
  }
  if(key==='toilet')return {mouth:0,seat:g(.205,.35,.594,.737),turn:g(.14,.297,.685,.773),
    lid:g(.105,.233,.819,.965),lidHand:g(.088,.154,.207,.274),
    stand:g(.565,.624,.685,.756),brace:g(.19,.302,.589,.704),flushHand:g(.715,.776,.819,.887),
    flush:ease((t-.805)/.173),head:.17*g(.16,.313,.749,.922),roll:-.08*g(.69,.767,.825,.912)};
  return {mouth:0,head:0,roll:0};
}
export function homeContactBeat(key,t){
  if(key==='wash')return {
    reach:gate(t,.047,.17,.866,.99),scoop:gate(t,.166,.227,.642,.765),
    transfer:gate(t,.348,.489,.60,.718),water:t>=.242&&t<.62,
    catchWater:t>=.192&&t<.348,spit:clamp((t-.667)/.165)
  };
  const drink=key==='drink',putBack=drink?.862:.785;
  const taking=t>=.22&&t<putBack;
  return {reach:gate(t,.05,.215,drink?.862:.82,.985),taking,putBack,
    lift:gate(t,.224,.312,drink?.746:.755,putBack),
    foodScale:drink?1:1-.29*ease((t-.435)/.068)-.33*ease((t-.724)/.070)};
}
export function rotateHomeX(p,angle){
  const c=Math.cos(angle),s=Math.sin(angle);
  return v(p.x,p.y*c-p.z*s,p.y*s+p.z*c);
}
export function homeHandheldPose(key,fixture,mouth,frame){
  const drink=key==='drink',amount=clamp(frame.mouth||0),beat=homeContactBeat(key,frame.t);
  const angle=drink?.82*amount:.29*amount;
  const scale=beat.foodScale,contact=rotateHomeX(drink?HOME_GLASS_RIM:v(0,.018*scale,.076*scale),angle);
  const act=homePerformance(key,frame.t);
  let home=add(fixture,v((drink?.021:.048)*act.inspect,((drink?.087:.102)+.041*act.inspect)*beat.lift,.064*beat.lift));
  // Keep the cup close for the swallow between sips instead of dropping its full reach.
  if(drink)home=mix(home,add(mouth,v(.055,-.157,-.11)),gate(frame.t,.428,.477,.522,.564));
  const center=mix(home,sub(mouth,contact),amount);
  // The wrist, not the prop's center, is the inverse palm contact; the
  // original grip guides extend towards -Z from this same anchor.
  const offset=rotateHomeX(drink?v(.102,-.004,.111):v(.048,-.026,.072),drink?angle:angle*.62);
  return {angle,center,wrist:add(center,offset),centerFromWrist:sub(center,add(center,offset)),contact,scale,...beat};
}
export function homeWashTargets(fixture,mouth,frame){
  const f=homeContactBeat('wash',frame.t);
  const water=mix(add(fixture,v(0,.085,.05)),add(mouth,v(0,-.065,-.035)),f.transfer);
  const act=homePerformance('wash',frame.t);
  const side=.062+.016*(1-f.transfer);
  const scrub=.023*Math.sin(frame.t*99)*act.rub;
  const left=add(water,v(-side+scrub,-.025+.043*act.face,.055));
  const right=add(water,v(side-scrub,-.025+.072*act.face,.055));
  const tap=add(fixture,v(.117,.174,-.07));
  return {...f,water,
    left,right:mix(right,tap,act.tap)};
}
