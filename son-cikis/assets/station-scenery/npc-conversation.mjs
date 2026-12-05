const LOCAL='http://127.0.0.1:8736';
const normalize=s=>s.normalize('NFC').toLocaleLowerCase('tr').normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/ı/g,'i').replace(/[^a-z0-9.]+/g,' ').trim();
const clean=s=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,280):'';
const NUM={sekiz:8,dokuz:9,on:10,'on bir':11,'on iki':12,'on uc':13,'on dort':14,'on bes':15,'on alti':16};
const yes=/^(?:evet(?: lutfen)?|tamam(?: yap)?|dogru|onayliyorum|aynen|olur)\.?$/;
const no=/^(?:hayir|vazgec(?:tim)?|iptal(?: et)?)\.?$/;
const READY=('Mikrofonla ya da yazarak konuş. Yanıt bu bilgisayardaki modele gider.');

export function npcSpokenTask(role,raw){
  const phrase=normalize(clean(raw));
  // Limit actions to explicit opt-in requests. Model prose never drives a game event.
  if(/\b(?:yapma|doldurma|verme|girme|cikma|bakma|dokunma|etme)\b/.test(phrase))return null;
  if(role==='Pompacı'&&/\b(?:yakiti|yakit|benzin|litre|litrelik|pompaya|pompada|musteriye)\b/.test(phrase)
     &&/\b(?:doldur\w*|bak\w*|ilgilen\w*|yakiti ver\w*)\b/.test(phrase)){
    const m=phrase.match(/\b(\d+(?:\.\d+)?|on(?: bir| iki| uc| dort| bes| alti)?|sekiz|dokuz)\s+litre(?:\b|lik)/);
    const litres=m?(NUM[m[1]]??Number(m[1])):null;
    const other=/\b(?:kirmizi|benim|bizim|sahsi)\b/.test(phrase);
    const unknownAmount=!m&&/\blitre\b/.test(phrase);
    return {kind:'fuel',litres,other,unknownAmount};
  }
  if(role==='Kasiyer'&&/\b(?:molaya cik|mola ver|izne cik)(?:ar misin|abilir misin)?\b/.test(phrase))return {kind:'break'};
  return null;
}
export function npcLocalBridge({key,fetchImpl=globalThis.fetch}){
  async function send(path,payload,signal){
    const pending=AbortSignal.timeout(path==='chat'?32000:path==='status'?6000:95000);
    const response=await fetchImpl(LOCAL+'/'+path,{method:'POST',credentials:'omit',mode:'cors',cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(payload),
      signal:signal?AbortSignal.any([signal,pending]):pending});
    if(!response.ok)throw Error(response.status===403?'Bağlantı kodunu kontrol et.':'Yerel model yanıt vermedi.');
    return response;
  }
  return {
    async ready(){return (await send('status',{})).json();},
    async reply(role,history,signal){return (await send('chat',{role,history},signal)).json();},
    async voice(text,role,voice,signal){
      const r=await send('voice',{text:text.slice(0,180),role,voice},signal);
      if(!r.headers.get('Content-Type')?.startsWith('audio/wav'))throw Error('Geçersiz ses');
      return r.arrayBuffer();
    }
  };
}
export function createNpcConversations({reply,offer,apply,now=()=>Date.now()}){
  const people=new Map();
  function get(key){
    let state=people.get(key);
    if(!state){
      state={turns:[],pending:null};people.set(key,state);
      if(people.size>20)people.delete(people.keys().next().value);
    }
    return state;
  }
  function add(state,role,text){state.turns.push({role,text});state.turns=state.turns.slice(-8);}
  return {
    reset(){people.clear();},
    async turn(person,value,signal){
      const text=clean(value);
      if(!text||signal?.aborted)return null;
      const state=get(person.key), norm=normalize(text), pending=state.pending;
      if(pending&&pending.until<=now())state.pending=null;
      let output=null;
      add(state,'user',text);
      if(pending&&yes.test(norm)){
        state.pending=null;
        output=pending.until<=now()?'İstek zaman aşımına uğradı. Ne yapmamı istediğini tekrar söyle.':apply(person,pending.task);
      }else if(pending&&no.test(norm)){
        state.pending=null;output='Peki, yapmıyorum.';
      }else{
        const request=npcSpokenTask(person.label,text);
        if(request){
          state.pending=null;
          const idea=offer(person,request);
          if(idea?.task)state.pending={task:idea.task,until:now()+35000};
          output=idea?.reply||'Şu anda bu işi yapamam.';
        }
      }
      let matchedVoice=null;
      if(!output){
        const data=await reply(person.label,state.turns.slice(),signal);
        output=data?.reply;
        matchedVoice=data?.matchedVoice===true;
      }
      if(signal?.aborted)return null;
      output=clean(output).slice(0,180);
      if(!output)throw Error('Karakter boş yanıt verdi.');
      add(state,'assistant',output);
      return {text:output,matchedVoice};
    }
  };
}
export function mountNpcLocalSetting(root,onChange,onManual=()=>{}){
  const row=document.createElement('details');
  row.className='settings-detail';
  row.innerHTML='<summary>Yerel NPC yapay zekâsı</summary><p>Ücretsiz bilgisayar modu. Konuşma metni yalnızca bu bilgisayardaki Son Çıkış yardımcısına gider; odaya gönderilmez. Mikrofon için tarayıcı kendi ses tanıma hizmetini kullanabilir.</p><label>Yardımcı bağlantı kodu <input type="password" autocomplete="off" maxlength="64"></label><button type="button">Bağla</button><button type="button" disabled>Bağlantıyı kes</button><label><input type="checkbox" disabled> Pompacılar yeni müşteriler için talimat beklesin</label><p role="status"></p>';
  root.append(row);
  const code=row.querySelector('input[type=password]'),manual=row.querySelector('input[type=checkbox]'),[connect,disconnect]=row.querySelectorAll('button'),status=row.querySelector('[role=status]');
  manual.onchange=()=>onManual(manual.checked);
  connect.onclick=async()=>{
    const key=code.value.trim();
    if(!/^[\w-]{22,64}$/.test(key)){status.textContent='Yardımcıda görünen kodu gir.';return;}
    const bridge=npcLocalBridge({key});
    connect.disabled=true;disconnect.disabled=true;status.textContent='Yerel yardımcı doğrulanıyor…';
    try{
      if((await bridge.ready())?.ready!==true)throw Error('Yerel yardımcı hazır değil.');
      onChange(bridge);code.value='';status.textContent=READY;manual.disabled=false;
    }catch(error){
      onChange(null);onManual(false);manual.checked=false;manual.disabled=true;
      status.textContent=error?.message==='Bağlantı kodunu kontrol et.'?error.message:'Yerel yardımcıya ulaşılamadı.';
    }finally{connect.disabled=false;disconnect.disabled=manual.disabled;}

  };
  disconnect.onclick=()=>{onChange(null);status.textContent='Yerel bağlantı kapalı.';disconnect.disabled=manual.disabled=true;manual.checked=false;onManual(false);};
}
