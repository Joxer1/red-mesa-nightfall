export const ROOM_MAX_PLAYERS=8;
export const ROOM_CHAT_LIMIT=240;
export const ROOM_CHAT_HISTORY=48;
export function roomChatText(raw){
  if(typeof raw!=='string')return '';
  // Strip terminal/control and direction override characters, while keeping emoji/ZWJ.
  return [...raw.slice(0,ROOM_CHAT_LIMIT*4).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').trim()]
    .slice(0,ROOM_CHAT_LIMIT).join('');
}
export function createRoomChatThrottle(now=()=>performance.now()){
  const next=new Map();
  return {
    allows(id){const t=now();if(t<(next.get(id)??-Infinity))return false;next.set(id,t+750);return true;},
    remove(id){next.delete(id);},clear(){next.clear();}
  };
}
const stopStream=stream=>{for(const track of stream?.getTracks?.()||[])track.stop();};
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=128;
export function createRoomVoice({
  getMic=()=>globalThis.navigator?.mediaDevices?.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false}),
  onAudio=()=>{},onStatus=()=>{},onLocalStream=()=>{},schedule=(fn,ms)=>setTimeout(fn,ms),cancel=timer=>clearTimeout(timer)
}={}){
  const incoming=new Map(),outgoing=new Map(),pending=new Map(),offerTimers=new Map();
  let peer=null,room='',members=new Set(),mic=null,starting=false,generation=0,muted=false,retry=null,speakerSession='',receiveHandler=null;
  const close=call=>{try{call?.close?.();}catch{}};
  function status(error=''){onStatus({enabled:Boolean(mic),starting,muted,error,session:speakerSession});}
  function removeIncoming(id,call){
    if(incoming.get(id)!==call)return;
    incoming.delete(id);onAudio(id,null);
  }
  function answer(call){
    const id=call.peer;
    // A user may re-enable the microphone before the previous ICE session
    // times out. Replace, never stack, the old connection for this sender.
    const previous=incoming.get(id);
    if(previous){removeIncoming(id,previous);close(previous);}
    incoming.set(id,call);
    call.on('stream',stream=>{if(incoming.get(id)===call)onAudio(id,stream);});
    call.on('close',()=>removeIncoming(id,call));
    call.on('error',()=>{removeIncoming(id,call);close(call);});
    try{call.answer();}catch{removeIncoming(id,call);close(call);}
  }
  function receive(call){
    if(!peer||!room||!validId(call?.peer)||call.peer===peer.id||
       call.metadata?.feature!=='red-mesa-room-voice-v1'||call.metadata?.room!==room||!validId(call.metadata?.session)){
      close(call);return;
    }
    if(members.has(call.peer)){answer(call);return;}
    // Room roster can arrive just after a new member's WebRTC offer.
    // Never answer before the host confirms that sender.
    if(pending.size>=ROOM_MAX_PLAYERS-1||pending.has(call.peer)){close(call);return;}
    const id=call.peer;
    const timer=schedule(()=>{pending.delete(id);close(call);},1400);
    pending.set(id,{call,timer});
    call.on('close',()=>{if(pending.get(id)?.call===call){pending.delete(id);cancel(timer);}});
  }
  function armRetry(){
    if(retry!==null||!mic||!peer)return;
    retry=schedule(()=>{retry=null;dial();},2400);
  }
  function dial(){
    if(!mic||!peer)return;
    for(const id of members){
      if(outgoing.has(id))continue;
      let call;
      try{call=peer.call(id,mic,{metadata:{feature:'red-mesa-room-voice-v1',room,session:speakerSession}});}
      catch{armRetry();continue;}
      if(!call){armRetry();continue;}
      outgoing.set(id,call);
      const lost=()=>{
        if(outgoing.get(id)!==call)return;
        outgoing.delete(id);clearOfferTimer(id);close(call);armRetry();
      };
      call.on('close',lost);call.on('error',lost);
      offerTimers.set(id,schedule(()=>{
        offerTimers.delete(id);
        if(!call.open)lost();
      },5500));
    }
  }
  function clearOfferTimer(id){
    if(!offerTimers.has(id))return;
    cancel(offerTimers.get(id));offerTimers.delete(id);
  }
  function closeIncoming(id,session){
    const call=incoming.get(id);
    if(call&&call.metadata?.session===session){removeIncoming(id,call);close(call);}
    const waiting=pending.get(id);
    if(waiting&&waiting.call?.metadata?.session===session){pending.delete(id);cancel(waiting.timer);close(waiting.call);}
  }
  function haltMic(){
    generation++;starting=false;
    if(retry!==null){cancel(retry);retry=null;}
    if(mic)onLocalStream(peer?.id,null);
    stopStream(mic);mic=null;
    for(const id of offerTimers.keys())clearOfferTimer(id);
    const calls=[...outgoing.values()];outgoing.clear();
    for(const call of calls)close(call);
  }
  function reset(){
    haltMic();
    for(const [id,call] of incoming){removeIncoming(id,call);close(call);}
    for(const {call,timer} of pending.values()){cancel(timer);close(call);}
    pending.clear();members.clear();
    if(receiveHandler)peer?.off?.('call',receiveHandler);
    receiveHandler=null;peer=null;room='';muted=false;status();
  }
  function bind(next,code){
    if(peer===next&&room===code)return;
    reset();if(!next||!code)return;
    peer=next;room=code;
    const bound=next;
    receiveHandler=call=>{if(peer===bound)receive(call);else close(call);};
    bound.on('call',receiveHandler);
  }
  function roster(ids){
    members=new Set([...new Set(ids.filter(id=>validId(id)&&id!==peer?.id))].slice(0,ROOM_MAX_PLAYERS-1));
    for(const [id,call] of incoming)if(!members.has(id)){removeIncoming(id,call);close(call);}
    for(const [id,call] of outgoing)if(!members.has(id)){outgoing.delete(id);clearOfferTimer(id);close(call);}
    for(const [id,{call,timer}] of pending)if(members.has(id)){pending.delete(id);cancel(timer);answer(call);}
    dial();
  }
  async function toggleMic(){
    if(starting||mic){haltMic();status();return;}
    if(!peer||!room)return;
    const token=++generation;starting=true;status();
    let stream;
    try{
      stream=await getMic();
      if(!stream?.getAudioTracks?.().length)throw new Error('no microphone');
      if(token!==generation||!peer){stopStream(stream);return;}
      starting=false;mic=stream;speakerSession=globalThis.crypto?.randomUUID?.()||String(token);
      onLocalStream(peer.id,mic);
      for(const track of mic.getAudioTracks())track.addEventListener?.('ended',()=>{
        if(mic===stream){haltMic();status('Mikrofon bağlantısı kesildi.');}
      });
      dial();status();
    }catch{
      stopStream(stream);
      if(token===generation){starting=false;status('Mikrofon açılamadı. Tarayıcı izinlerini kontrol et.');}
    }
  }
  return {bind,roster,reset,toggleMic,closeIncoming,setMuted(value){muted=Boolean(value);status();}};
}

export function mountRoomChat({send,onOpen=()=>{},onClose=()=>{},onMicDisabled=()=>{},canOpen=()=>true,
    onPeerVoiceStream=()=>{},onLocalVoiceStream=()=>{},onVoiceOutputMuted=()=>{}}){
  const root=document.createElement('section');
  root.id='room-chat-widget';root.hidden=true;
  const icon=(shape)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({
    chat:'<path d="M4 4h16v13H9l-5 4zM8 9h8m-8 4h5"/>',
    mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"/>',
    sound:'<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
    play:'<path d="m8 5 11 7-11 7z"/>',
    close:'<path d="m6 6 12 12m0-12L6 18"/>',
    send:'<path d="m3 4 18 8-18 8 4-8zM7 12h14"/>'
  }[shape]||'')+'</svg>';
  root.innerHTML='<button type="button" class="rc-launch" aria-controls="room-chat-panel" aria-expanded="false" aria-keyshortcuts="T" aria-label="Oda sohbeti (T)" title="Oda sohbeti (T)">'+icon('chat')+'<span class="rc-launch-title">SOHBET</span><kbd class="rc-shortcut" aria-hidden="true">T</kbd><span class="rc-unread" hidden></span><i class="rc-mic-indicator" aria-hidden="true"></i></button><section id="room-chat-panel" aria-label="Oyun odası sohbeti" hidden><header><span class="rc-heading">'+icon('chat')+'<strong>Oda sohbeti</strong></span><button type="button" class="rc-close" aria-label="Sohbeti kapat" title="Sohbeti kapat">'+icon('close')+'</button></header><div class="rc-voice"><button class="rc-mic" type="button" aria-pressed="false" aria-label="Mikrofonu aç">'+icon('mic')+'<span>Mikrofon</span></button><button class="rc-sound" type="button" aria-pressed="true" aria-label="Sesi kapat">'+icon('sound')+'<span>Ses</span></button><button class="rc-play" type="button" hidden>'+icon('play')+'<span>Sesi başlat</span></button></div><div class="rc-status" role="status" aria-live="polite">Mikrofon kapalı</div><div class="rc-log" role="log" aria-label="Oda mesajları" tabindex="0"></div><form><input aria-label="Odaya mesaj yaz" maxlength="480" autocomplete="off" placeholder="Mesaj yaz…" enterkeyhint="send"><button type="submit" aria-label="Gönder" title="Gönder">'+icon('send')+'</button></form></section>';
  document.body.append(root);
  const get=s=>root.querySelector(s);
  const panel=get('#room-chat-panel'),input=get('input'),launcher=get('.rc-launch'),badge=get('.rc-unread'),log=get('.rc-log'),mic=get('.rc-mic'),sound=get('.rc-sound'),play=get('.rc-play'),status=get('.rc-status');
  let ready=false,unread=0,muted=false,wasMicEnabled=false,localVoiceStatus='Mikrofon kapalı';
  const audio=new Map();
  const attempt=element=>{const p=element.play?.();p?.catch?.(()=>{if(element.srcObject&&!muted)play.hidden=false;});};
  const resumeAudio=()=>{play.hidden=true;for(const element of audio.values())if(!muted)attempt(element);};
  const label=()=>{
    badge.hidden=!unread;badge.textContent=unread>99?'99+':String(unread);
    const description='Oda sohbeti'+(unread?' · '+unread+' yeni mesaj':'')+(launcher.dataset.mic==='on'?' · Mikrofon açık':'');
    launcher.setAttribute('aria-label',description);launcher.title=description+' (T)';
  };
  function open(focus=true){
    if(!ready||!panel.hidden||!canOpen())return;
    panel.hidden=false;launcher.setAttribute('aria-expanded','true');unread=0;label();onOpen();
    if(focus)input.focus({preventScroll:true});
    log.scrollTop=log.scrollHeight;
    resumeAudio();
  }
  function close(returnGame=true){
    if(panel.hidden)return;
    input.blur();panel.hidden=true;launcher.setAttribute('aria-expanded','false');
    if(returnGame){launcher.focus({preventScroll:true});onClose();}
  }
  launcher.addEventListener('click',event=>panel.hidden?open(event.detail===0||!matchMedia('(pointer:coarse)').matches):close());
  get('.rc-close').addEventListener('click',()=>close());
  play.addEventListener('click',resumeAudio);
  const voice=createRoomVoice({
    onLocalStream(id,stream){onLocalVoiceStream(id,stream);},
    onAudio(id,stream){
      onPeerVoiceStream(id,stream);
      if(!stream){const previous=audio.get(id);if(previous){previous.pause();previous.srcObject=null;previous.remove();audio.delete(id);}return;}
      let element=audio.get(id);
      if(!element){element=document.createElement('audio');element.autoplay=true;element.playsInline=true;root.append(element);audio.set(id,element);}
      element.srcObject=stream;element.muted=muted;
      if(!muted)attempt(element);
    },
    onStatus(v){
      if(wasMicEnabled&&!v.enabled&&ready)onMicDisabled(v.session);
      wasMicEnabled=v.enabled;
      if(muted!==v.muted)onVoiceOutputMuted(v.muted);
      muted=v.muted;
      for(const a of audio.values())a.muted=muted;
      launcher.dataset.mic=v.enabled?'on':'off';
      mic.setAttribute('aria-pressed',String(v.enabled));sound.setAttribute('aria-pressed',String(!muted));
      mic.querySelector('span').textContent=v.starting?'İptal':v.enabled?'Mik. açık':'Mikrofon';
      mic.setAttribute('aria-label',v.starting?'Mikrofon açmayı iptal et':v.enabled?'Mikrofonu kapat':'Mikrofonu aç');
      mic.title=mic.getAttribute('aria-label');
      sound.querySelector('span').textContent=muted?'Ses kapalı':'Ses açık';
      sound.setAttribute('aria-label',muted?'Sesi aç':'Sesi kapat');sound.title=sound.getAttribute('aria-label');label();
      localVoiceStatus=v.error||(v.starting?'Mikrofon izni bekleniyor…':v.enabled?'Mikrofon açık · odadakiler seni duyabilir':'Mikrofon kapalı');
      status.textContent=localVoiceStatus;
    }
  });
  mic.addEventListener('click',()=>{resumeAudio();void voice.toggleMic();});
  sound.addEventListener('click',()=>{voice.setMuted(!muted);resumeAudio();});
  get('form').addEventListener('submit',event=>{
    event.preventDefault();
    const message=roomChatText(input.value);if(!ready||!message)return;
    if(!send(message)){status.textContent='Mesajlar arasında kısa bir süre bekle.';return;}
    input.value='';status.textContent=localVoiceStatus;
  });
  root.addEventListener('keydown',event=>{
    const editing=event.isComposing||event.target?.closest?.('input,textarea,select,[contenteditable]');
    // Closing chat focuses its launcher; T must still reopen from that focus.
    if(event.code==='KeyT'&&!editing&&!event.repeat&&!event.altKey&&!event.ctrlKey&&!event.metaKey){
      event.preventDefault();if(panel.hidden)open(true);else close();event.stopPropagation();return;
    }
    if(panel.hidden){
      // Native Enter/Space activation stays local, but ordinary gameplay keys
      // (including Escape to pause) must not be swallowed by a closed chat.
      if(event.target===launcher&&['Enter','Space'].includes(event.code))event.stopPropagation();
      return;
    }
    if(event.key==='Escape'&&!event.isComposing&&!event.repeat){event.preventDefault();close();}
    event.stopPropagation();
  });
  root.addEventListener('keyup',event=>{if(!panel.hidden||(event.target===launcher&&['Enter','Space'].includes(event.code)))event.stopPropagation();});
  function add(name,message){
    if(!ready)return;
    const clean=roomChatText(message);if(!clean)return;
    const stick=panel.hidden||log.scrollHeight-log.scrollTop-log.clientHeight<32;
    const line=document.createElement('article'),monogram=document.createElement('span'),bubble=document.createElement('div'),meta=document.createElement('div'),author=document.createElement('b'),stamp=document.createElement('time'),content=document.createElement('p');
    line.className='rc-message';monogram.className='rc-avatar';monogram.setAttribute('aria-hidden','true');bubble.className='rc-bubble';meta.className='rc-meta';
    author.textContent=roomChatText(name).slice(0,24)||'Gezgin';monogram.textContent=[...author.textContent][0].toLocaleUpperCase('tr');
    const receipt=new Date();stamp.dateTime=receipt.toISOString();stamp.textContent=receipt.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});stamp.title='Alınma zamanı';
    content.textContent=clean;meta.append(author,stamp);bubble.append(meta,content);line.append(monogram,bubble);log.append(line);
    while(log.childElementCount>ROOM_CHAT_HISTORY)log.firstElementChild.remove();
    if(stick)log.scrollTop=log.scrollHeight;
    if(panel.hidden){unread++;label();}
  }
  function reset(){
    voice.reset();close(false);ready=false;root.hidden=true;
    log.replaceChildren();input.value='';unread=0;label();play.hidden=true;
  }
  function active(peer,room,ids){
    if(!peer)return;
    voice.bind(peer,room);voice.roster(ids);
    ready=true;root.hidden=false;
  }
  window.addEventListener('pagehide',reset);
  return {active,add,reset,open,close,speakerStopped:voice.closeIncoming,isOpen:()=>!panel.hidden};
}
