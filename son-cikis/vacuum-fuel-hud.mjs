// Visual-only liquid: a damped, bounded spring responding to local motion.
// No timers, network messages, or changes to the authoritative fuel meter.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function createFuelSlosh(){
 let prev=null,sideV=0,tilt=0,tiltV=0,wave=0,phase=0;
 function reset(){prev=null;sideV=tilt=tiltV=wave=phase=0;}
 function sample(now,{x=0,z=0,yaw=0}={},level=0,reduced=false){
  const fill=clamp(Number(level)||0,0,1);
  if(![now,x,z,yaw].every(Number.isFinite)){reset();return fuelSurface(fill,0,0);}
  const p={now,x,z,yaw};if(reduced||!prev||now<prev.now||now-prev.now>250){reset();prev=p;return fuelSurface(fill,0,0);}
  const dt=(now-prev.now)/1000;
  if(dt>.0001){
   const dx=x-prev.x,dz=z-prev.z,turn=wrap(yaw-prev.yaw);
   if(Math.hypot(dx,dz)>4){reset();prev=p;return fuelSurface(fill,0,0);}
   const v=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/dt;
   const accel=clamp((v-sideV)/dt,-36,36),angular=clamp(turn/dt,-6,6);
   const target=clamp(-accel*.21-angular*1.9,-12,12);
   // Stable substeps across 15–144 Hz, damped second-order oscillator.
   const steps=Math.max(1,Math.ceil(dt/.012)),h=dt/steps;
   for(let i=0;i<steps;i++){
    tiltV+=(100*(target-tilt)-16*tiltV)*h;
    tilt=clamp(tilt+tiltV*h,-13,13);
    wave+=((Math.min(3,Math.abs(target)*.2)-wave)*4)*h;
    phase+=h*8;
   }
   sideV=v;prev=p;
  }
  // A small moving meniscus is visible at mid-level, never outside the glass.
  return fuelSurface(fill,tilt,wave*Math.sin(phase));
 }
 return {sample,reset};
}
export function fuelSurface(fill,tilt,wave){
 const level=clamp(fill,0,1),height=102,base=119;
 const y=base-height*level,amplitude=Math.min(13,height*level*.43,height*(1-level)*.43+1.0),
 d=clamp(tilt,-amplitude,amplitude),w=clamp(wave,-amplitude*.45,amplitude*.45);
 const left=y-d,right=y+d,center=y+w;
 const n=v=>v.toFixed(2);
 return {level,tilt:d,mean:y,
  path:`M 8 ${n(left)} C 18 ${n(left+w)} 20 ${n(center-w)} 28 ${n(center)} S 39 ${n(right-w)} 48 ${n(right)} V 122 H 8 Z`,
  surface:`M 8 ${n(left)} C 18 ${n(left+w)} 20 ${n(center-w)} 28 ${n(center)} S 39 ${n(right-w)} 48 ${n(right)}`};
}
// Generated original sprite, compressed without changing its reference design.
// All liquid and numerals are local dynamic layers, not baked into the sprite.
export const FUEL_HUD_MARKUP=`<strong class="vacuum-title" aria-hidden="true">KAKA YAKITI</strong>
<svg class="vacuum-cylinder" viewBox="0 0 887 1774" role="img" aria-label="Kaka yakıtı cam tüpü">
 <image href="./assets/station-scenery/cartoon-vacuum/fuel-gauge.webp" width="887" height="1774"/>
 <svg x="242" y="248" width="422" height="1010" viewBox="0 0 56 142" preserveAspectRatio="none" overflow="hidden">
  <defs>
   <linearGradient id="vf-liquid"><stop stop-color="#351604"/><stop offset=".2" stop-color="#a74c10"/><stop offset=".45" stop-color="#75330a"/><stop offset=".85" stop-color="#542206"/><stop offset="1" stop-color="#2a1406"/></linearGradient>
   <linearGradient id="vf-shine"><stop stop-color="#fff2d4" stop-opacity=".85"/><stop offset="1" stop-color="#fff2d4" stop-opacity=".05"/></linearGradient>
   <linearGradient id="vf-tint"><stop stop-color="#523728" stop-opacity=".17"/><stop offset=".48" stop-color="#c2a58d" stop-opacity=".06"/><stop offset="1" stop-color="#381c0e" stop-opacity=".18"/></linearGradient>
   <clipPath id="vf-cylinder"><rect x="8" y="14" width="40" height="109" rx="6"/></clipPath>
   <clipPath id="vf-fluid-clip"><path id="vf-fluid-mask" d="M8 119H48V122H8Z"/></clipPath>
  </defs>
  <g clip-path="url(#vf-cylinder)">
   <rect x="8" y="14" width="40" height="109" fill="url(#vf-tint)"/>
   <path id="vf-fluid" d="M8 119H48V122H8Z" fill="url(#vf-liquid)" opacity=".97"/>
   <path id="vf-surface" d="M8 119H48" stroke="#edb06b" stroke-width="1.3" fill="none" stroke-linecap="round"/>
   <g clip-path="url(#vf-fluid-clip)" class="vf-bubbles">
    <circle class="vf-bubble b1" cx="18" cy="118" r="1.7"/><circle class="vf-bubble b2" cx="34" cy="128" r="1.3"/><circle class="vf-bubble b3" cx="25" cy="140" r="2"/>
   </g>
   <path d="M12 20V117" stroke="url(#vf-shine)" stroke-width="3" stroke-linecap="round"/>
   <path d="M15 18V114" stroke="#f9e6c7" stroke-opacity=".28" stroke-width=".9" stroke-linecap="round"/>
   <g stroke="#f7ddae" stroke-width="1.45" stroke-linecap="round"><path d="M36 29H46M37 43H46M37 59H46M37 74H46M37 91H46M37 107H46"/></g>
  </g>
 </svg>
</svg>
<div class="vacuum-pct">0%</div><div class="vacuum-ammo" hidden aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><small aria-hidden="true"></small><button type="button" title="Vakum aç/kapat (Y)" aria-label="Vakum aç veya kaldır" hidden></button>`;
export const FUEL_HUD_CSS=`
@font-face{font-family:VacuumDigit;src:url("./assets/station-scenery/cartoon-vacuum/fuel-digits.ttf") format("truetype");font-display:swap}
#game-hud-dock #vacuum-fuel-toggle{flex:0 0 44px;justify-content:center;pointer-events:auto;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#game-hud-dock #vacuum-fuel-toggle[hidden]{display:none!important}
#game-hud-dock #vacuum-fuel-toggle.fuel-ready{border-color:#e9bd70;color:#ffe6a4}
#game-hud-dock #vacuum-fuel-toggle #vacuum-fuel-mini{font-size:9px;font-variant-numeric:tabular-nums}
#vacuum-hud{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;position:fixed;z-index:35;right:max(12px,env(safe-area-inset-right));top:max(calc(max(12px,env(safe-area-inset-top)) + 51px),12dvh);height:clamp(155px,37dvh,236px);aspect-ratio:887/1774;width:auto;color:#ffe6b5;font:600 11px/1.1 system-ui;pointer-events:none;filter:drop-shadow(1px 3px 3px #1b100b91)}
#vacuum-hud[hidden],#vacuum-hud [hidden]{display:none!important}
#vacuum-hud .vacuum-title,#vacuum-hud small{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
#vacuum-hud .vacuum-cylinder{display:block;height:100%;width:100%;position:absolute;inset:0}
#vacuum-hud .vacuum-pct{position:absolute;left:51%;top:83.9%;transform:translate(-50%,-50%);font-family:VacuumDigit,'Arial Black',system-ui,sans-serif;font-size:clamp(16px,4.2dvh,27px);font-weight:400;line-height:1;color:#ffe3a6;text-shadow:0 2px 1px #61220e,0 0 1px #4b1b0e;font-variant-numeric:tabular-nums;white-space:nowrap;letter-spacing:-.25px}
#vacuum-hud .vacuum-ammo{position:absolute;left:51%;top:88.1%;transform:translateX(-50%);display:flex;gap:2px;align-items:center;justify-content:center}
#vacuum-hud .vacuum-ammo i{width:5px;height:5px;border-radius:50%;background:#47251b;border:1px solid #dbad68}
#vacuum-hud .vacuum-ammo i.on{background:#ffe1a3;box-shadow:0 0 3px #ffd280}
#vacuum-hud button{position:absolute;pointer-events:auto;left:24%;top:73%;width:57%;height:23%;min-width:0;min-height:34px;border:0;margin:0;padding:0;box-sizing:border-box;background:transparent;color:#ffe5b5;font:700 8px/1 system-ui;letter-spacing:0;white-space:nowrap;text-align:center;display:flex;justify-content:center;align-items:flex-end;padding-bottom:5px;cursor:pointer;border-radius:50%;touch-action:manipulation;text-shadow:0 1px #3c170d}
#vacuum-hud button:hover{background:#ffca6d15}#vacuum-hud button:focus-visible{outline:1px solid #ffe0a4}
#vacuum-hud.is-ready .vacuum-pct{top:81.1%;font-size:clamp(14px,3.7dvh,23px)}
#vacuum-hud .vf-bubble{fill:#ffd59529;stroke:#f9b678a0;stroke-width:.65;animation:vf-rise 2.6s linear infinite}
#vacuum-hud .b2{animation-duration:3.1s;animation-delay:-1.4s}#vacuum-hud .b3{animation-duration:3.5s;animation-delay:-.6s}
@keyframes vf-rise{0%{transform:translate(0,10px);opacity:.1}30%{opacity:.85}75%{opacity:.7}100%{transform:translate(1px,-118px);opacity:0}}
@media(max-width:800px){#vacuum-hud{top:max(calc(max(8px,env(safe-area-inset-top)) + 51px),12dvh);right:max(7px,env(safe-area-inset-right));height:clamp(137px,43dvh,170px)}#vacuum-hud .vacuum-pct{font-size:clamp(15px,4.8dvh,18px)}#vacuum-hud.is-ready .vacuum-pct{font-size:clamp(13px,4.5dvh,16px)}#vacuum-hud .vacuum-ammo i{width:4px;height:4px}#vacuum-hud button{font-size:7px;padding-bottom:3px}}
@media(prefers-reduced-motion:reduce){#vacuum-hud .vf-bubble{animation:none}}
`;
