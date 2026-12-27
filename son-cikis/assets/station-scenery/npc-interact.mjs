const line=(intent,label,key,variant=0,mood='happy')=>Object.freeze({intent,label,key,variant,mood});
const OPTIONS=Object.freeze({
  shop:Object.freeze([
    line('welcome-shop','Hoş geldiniz, buyurun.', 'npc_greet',0),
    line('enjoy-shopping','Rahatça bakın, acele yok.', 'npc_happy',0),
    line('thanks-visit','Bir şeye ihtiyacınız olursa buradayım.', 'npc_happy',1),
  ]),
  cashier:Object.freeze([
    line('cashier-shift','Kolay gelsin, iyi vardiyalar.', 'npc_happy',0),
    line('thanks-checkout','Müşterilerle ilgilendiğin için sağ ol.', 'npc_happy',1),
    line('cashier-praise','Kasayı iyi toparladın!', 'npc_happy',2),
  ]),
  'pump-worker':Object.freeze([
    line('pump-shift','Pompada kolay gelsin.', 'npc_happy',0),
    line('thanks-fuel','Yakıt işi için eline sağlık.', 'npc_happy',1),
    line('pump-praise','Pompaları iyi idare ediyorsun!', 'npc_happy',2),
  ]),
  'fuel-driver':Object.freeze([
    line('welcome-driver','İstasyona hoş geldiniz!', 'npc_greet'),
    line('thanks','İstasyonumuzu seçtiğiniz için sağ olun.', 'fuel_thanks'),
    line('safe-trip','İyi yolculuklar, dikkatli sürün.', 'npc_bye',1),
  ]),
  courier:Object.freeze([
    line('delivery-welcome','Teslimat için hoş geldin.', 'npc_greet'),
    line('thanks-delivery','Kolileri getirdiğin için sağ ol.', 'npc_thanks'),
    line('rude','Biraz daha hızlı olabilir misin?', 'courier_request',0,'annoyed'),
  ]),
});
const EMPTY=Object.freeze([]);
export function validNpcTalkTarget(key){
  return typeof key==='string'&&key.length<=96&&/^(?:cashier|courier|shop:[a-z0-9_-]+|pump-worker:[a-z0-9_-]+|fuel-driver:[a-z0-9_-]+)$/i.test(key);
}
export function npcTalkOptions(target){
  if(!validNpcTalkTarget(target))return EMPTY;
  return OPTIONS[target.split(':',1)[0].toLowerCase()]||EMPTY;
}
export function npcTalkLine(target,intent){
  if(typeof intent!=='string'||intent.length>32)return null;
  return npcTalkOptions(target).find(line=>line.intent===intent)||null;
}
export function npcTalkRequest(target,intent){
  return npcTalkLine(target,intent)?{target,intent}:null;
}
export function npcReactionFrame(mood,elapsed){
  const t=Math.max(0,Math.min(1,elapsed/1450));
  const attack=Math.min(1,t*9),fade=Math.min(1,(1-t)*5);
  const amount=attack*fade;
  return mood==='annoyed'
    ?{pitch:-.10*amount,yaw:Math.sin(t*Math.PI*6.5)*.39*amount,roll:.08*amount}
    :{pitch:Math.sin(t*Math.PI*5)*.22*amount,yaw:0,roll:.07*amount};
}
// A local vector icon; no additional downloaded font or image is needed.
const speechIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9l-4 3v-3a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3Z"/><path d="M7 8.5h3v3H7zM14 8.5h3v3h-3zM21 12.5l1 2v4a2 2 0 0 1-2 2h-2l-2 1.5v-1.5h-4"/></svg>';
const closeIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
const arrowIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const css=`
#npc-talk-launch,#npc-talk-panel{--nt-gold:#e3b57e;--nt-ink:#f4e2c9;--nt-muted:#b7aa98;--nt-line:#cfa77b46;color:var(--nt-ink);font:600 12px/1.35 system-ui,sans-serif;letter-spacing:0;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
#npc-talk-launch[hidden],#npc-talk-panel[hidden]{display:none!important;pointer-events:none!important}
#npc-talk-launch{position:fixed;display:none;z-index:11;left:50%;top:max(10px,calc(env(safe-area-inset-top) + 6px));transform:translateX(-50%);margin:0;height:44px;min-width:44px;padding:5px 9px;align-items:center;justify-content:center;gap:6px;border:1px solid #eac69688;border-radius:24px;background:linear-gradient(150deg,#392a1edb,#0e1012dd);box-shadow:0 2px 9px #0005;cursor:pointer;touch-action:manipulation}
#npc-talk-launch[data-near]:not([hidden]){display:flex}
#npc-talk-launch svg{width:21px;height:21px;color:var(--nt-gold);flex:none}
#npc-talk-launch kbd{padding:2px 5px;border:1px solid var(--nt-line);border-radius:4px;background:#090c0f80;color:var(--nt-gold);font:700 10px/1.2 system-ui,sans-serif}
#npc-talk-panel{position:fixed;z-index:22;top:50%;left:50%;transform:translate(-50%,-50%);width:min(358px,calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)));max-height:calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom));padding:0;overflow:auto;overscroll-behavior:contain;border:1px solid #d2aa766e;border-radius:13px;background:linear-gradient(145deg,#24201bed,#101416fa 65%);box-shadow:0 18px 45px #0009,0 0 0 1px #05070888;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:#7d6247 transparent}
#npc-talk-panel header{display:flex;align-items:center;gap:10px;padding:12px 12px 10px;border-bottom:1px solid var(--nt-line)}
#npc-talk-panel .npct-badge{display:grid;place-items:center;flex:0 0 40px;height:40px;border:1px solid var(--nt-line);border-radius:11px;color:var(--nt-gold);background:linear-gradient(140deg,#54402b,#26231e)}
#npc-talk-panel .npct-badge svg{width:23px;height:23px}
#npc-talk-panel .npct-heading{min-width:0;flex:1;display:grid;gap:2px}
#npc-talk-panel .npct-kicker{color:var(--nt-gold);font:750 9px/1.1 system-ui,sans-serif;letter-spacing:1.7px}
#npc-talk-panel strong{overflow-wrap:anywhere;font:750 17px/1.2 system-ui,sans-serif;color:var(--nt-ink)}
#npc-talk-panel button{margin:0;letter-spacing:0;color:var(--nt-ink);font:650 12px/1.35 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
#npc-talk-panel .npct-close{display:grid;place-items:center;flex:0 0 44px;min-height:44px;padding:0;border:1px solid var(--nt-line);border-radius:50%;background:#16191cbb}
#npc-talk-panel .npct-close svg{width:18px;height:18px}
#npc-talk-panel .npct-body{padding:10px 12px 12px}
#npc-talk-panel .npct-cue{margin:0 0 8px;color:var(--nt-muted);font:600 11px/1.3 system-ui,sans-serif}
#npc-talk-panel .npct-options{display:grid;gap:6px}
#npc-talk-panel .npct-option{display:grid;grid-template-columns:20px minmax(0,1fr) 14px;gap:8px;align-items:center;text-align:left;min-height:44px;width:100%;padding:8px 9px;border:1px solid var(--nt-line);border-radius:8px;background:#ffffff06;color:#f5e2ca;overflow-wrap:anywhere}
#npc-talk-panel .npct-option .npct-quote{color:var(--nt-gold);font:800 23px/1 Georgia,serif;text-align:center;align-self:center;height:18px}
#npc-talk-panel .npct-option svg{width:14px;height:14px;color:#d5ab7a}
#npc-talk-panel .npct-option[data-mood=annoyed] .npct-quote{color:#e9a488}
#npc-talk-panel .npct-status{margin:8px 0 0;padding:6px 8px;border:1px solid #bd754760;border-radius:6px;background:#b45f2315;color:#ffc99a;font:600 11px/1.3 system-ui,sans-serif}
#npc-talk-panel .npct-status:empty{display:none}
#npc-talk-panel button:hover,#npc-talk-launch:hover{background:#513c28;border-color:#e9bd8a}
#npc-talk-panel button:active,#npc-talk-launch:active{background:#805b37;border-color:#ffd8a6}
#npc-talk-panel button:focus-visible,#npc-talk-launch:focus-visible{outline:2px solid #edc18c;outline-offset:1px}
.mobile-game #npc-talk-launch{width:44px;height:44px;padding:2px;display:none;border-radius:50%;flex-direction:column;gap:1px;font-size:8px;line-height:1;white-space:nowrap}
.mobile-game #npc-talk-launch[data-near]:not([hidden]){display:flex}
.mobile-game #npc-talk-launch kbd{display:none}
.mobile-game #npc-talk-launch svg{width:19px;height:19px}
@media(max-height:420px){#npc-talk-panel header{padding:7px 10px;gap:8px}#npc-talk-panel .npct-badge{flex-basis:36px;height:36px}#npc-talk-panel .npct-body{padding:7px 10px 10px}#npc-talk-panel .npct-options{gap:5px}}
`;
export function mountNpcTalk({chooseTarget,send,onOpen=()=>{},onClose=()=>{}}){
  if(!document.querySelector('#npc-talk-css')){
    const style=document.createElement('style');style.id='npc-talk-css';style.textContent=css;document.head.append(style);
  }
  const launch=document.createElement('button');
  launch.type='button';launch.id='npc-talk-launch';launch.hidden=true;
  launch.innerHTML=speechIcon+'<span>Replikler</span><kbd>B</kbd>';launch.setAttribute('aria-controls','npc-talk-panel');launch.setAttribute('aria-expanded','false');launch.setAttribute('aria-label','Yakındaki karakterin hazır replikleri (B)');launch.setAttribute('aria-keyshortcuts','B');
  const panel=document.createElement('section');
  panel.id='npc-talk-panel';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','npc-talk-heading');
  panel.innerHTML='<header><span class="npct-badge">'+speechIcon+'</span><div class="npct-heading"><span class="npct-kicker">HAZIR REPLİKLER</span><strong id="npc-talk-heading">Karakter</strong></div><button class="npct-close" type="button" aria-label="Replikleri kapat">'+closeIcon+'</button></header><div class="npct-body"><p class="npct-cue">Ne söylemek istersin?</p><div class="npct-options"></div><p class="npct-status" role="status"></p></div>';
  document.body.append(launch,panel);
  const label=panel.querySelector('strong'),status=panel.querySelector('.npct-status'),options=panel.querySelector('.npct-options');
  let chosen=null;
  function submit(intent){
    if(!chosen||!npcTalkRequest(chosen.key,intent)||!send(chosen.key,intent)){
      status.textContent='Karaktere yaklaş ve yeniden dene.';return;
    }
    close();
  }
  function open(){
    if(!panel.hidden)return false;
    const target=chooseTarget(),lines=npcTalkOptions(target?.key);
    if(!lines.length)return false;
    chosen=target;
    label.textContent=chosen.label;status.textContent='';
    options.replaceChildren(...lines.map(line=>{
      const button=document.createElement('button');
      button.type='button';button.className='npct-option';button.dataset.intent=line.intent;button.dataset.mood=line.mood;
      const text=document.createElement('span');text.textContent=line.label;
      const quote=document.createElement('span');quote.className='npct-quote';quote.setAttribute('aria-hidden','true');quote.textContent='“';
      const arrow=document.createElement('span');arrow.innerHTML=arrowIcon;
      button.append(quote,text,arrow);
      button.onclick=()=>submit(line.intent);
      return button;
    }));
    panel.hidden=false;launch.hidden=true;launch.setAttribute('aria-expanded','true');onOpen();
    options.firstElementChild?.focus({preventScroll:true});
    return true;
  }
  function close(relock=true){
    if(panel.hidden)return;
    const focus=panel.contains(document.activeElement)?document.activeElement:null;
    panel.hidden=true;launch.setAttribute('aria-expanded','false');chosen=null;options.replaceChildren();focus?.blur();if(relock)onClose();
  }
  for(const element of [launch,panel])for(const event of ['contextmenu','selectstart','dragstart'])element.addEventListener(event,e=>{e.preventDefault();});
  launch.onclick=open;panel.querySelector('.npct-close').onclick=()=>close();
  panel.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();close();}});
  panel.addEventListener('keyup',e=>e.stopPropagation());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close(false);});
  window.addEventListener('pagehide',()=>close(false));
  return {isOpen:()=>!panel.hidden,open,close,
    availability(value){launch.toggleAttribute('data-near',!!value);launch.hidden=!value||!panel.hidden;}};
}
