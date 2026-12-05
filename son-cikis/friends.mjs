const day=86400000, pendingLife=7*day, inviteLife=5*60000;
const version=1;
const codePattern=/^[0-9A-F]{20}$/;
const idPattern=/^[0-9a-f-]{36}$/;
const kinds=new Set(['request','accept','decline','remove','invite']);
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const toB64=buffer=>btoa(String.fromCharCode(...new Uint8Array(buffer)));
const fromB64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const safeName=value=>String(value||'Gezgin').replace(/[\u0000-\u001f\u007f<>]/g,'').trim().slice(0,16)||'Gezgin';
export function normalizeFriendCode(value){
  const code=String(value||'').trim().toUpperCase().replace(/^RM[ -]*/,'').replace(/[\s-]/g,'');
  return codePattern.test(code)?code:'';
}
export function formatFriendCode(code){
  return codePattern.test(code)?'RM-'+code.match(/.{1,5}/g).join('-'):'';
}
export function normalizeRoomCode(value){
  const code=String(value||'').trim().toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code)?code:'';
}
export const friendPeerId=code=>'rm-friend-v1-'+code.toLowerCase();
async function keyCode(publicKey,subtle){
  const raw=await subtle.exportKey('raw',publicKey);
  return hex(await subtle.digest('SHA-256',raw)).slice(0,20).toUpperCase();
}
export async function createFriendIdentity(saved,crypto=globalThis.crypto){
  let keys,exported;
  const {subtle}=crypto, options={name:'ECDSA',namedCurve:'P-256'};
  if(saved?.publicKey&&saved?.privateKey){
    try{
      const publicKey=await subtle.importKey('jwk',saved.publicKey,options,true,['verify']);
      const privateKey=await subtle.importKey('jwk',saved.privateKey,options,false,['sign']);
      if(saved.publicKey.x===saved.privateKey.x && saved.publicKey.y===saved.privateKey.y){
        keys={publicKey,privateKey};exported=saved;
      }
    }catch{/* A corrupt key resets the local profile. */}
  }
  if(!keys){
    keys=await subtle.generateKey(options,true,['sign','verify']);
    exported={publicKey:await subtle.exportKey('jwk',keys.publicKey),privateKey:await subtle.exportKey('jwk',keys.privateKey)};
  }
  return {code:await keyCode(keys.publicKey,subtle),keys,exported};
}
const payload=e=>encoder.encode(JSON.stringify([
  e.v,e.from,e.to,e.id,e.kind,e.at,e.name,e.room??'',e.ack??''
]));
export async function signFriendMessage(identity,to,kind,data={},crypto=globalThis.crypto){
  const envelope={v:version,from:identity.code,to,id:data.id||crypto.randomUUID(),
    kind,at:data.at??Date.now(),name:safeName(data.name),room:data.room||'',
    ack:data.ack||'',key:identity.exported.publicKey};
  envelope.signature=toB64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},
    identity.keys.privateKey,payload(envelope)));
  return envelope;
}
export async function verifyFriendMessage(envelope,self,remotePeer,now=Date.now(),crypto=globalThis.crypto){
  const e=envelope;
  if(e?.v!==version||e.to!==self||e.from===self||!codePattern.test(e.from)||
      friendPeerId(e.from)!==remotePeer||!idPattern.test(e.id)||
      !(kinds.has(e.kind)||e.kind==='ack')||!Number.isFinite(e.at)||
      e.at>now+180000||now-e.at>(e.kind==='invite'?inviteLife:pendingLife)||
      typeof e.name!=='string'||e.name!==safeName(e.name)||
      typeof e.room!=='string'||typeof e.ack!=='string'||
      (e.kind==='invite'?!normalizeRoomCode(e.room):e.room!=='')||
      (e.kind==='ack'?!idPattern.test(e.ack):e.ack!=='')||
      typeof e.signature!=='string'||e.signature.length>100||e.key?.crv!=='P-256')return false;
  try{
    const publicKey=await crypto.subtle.importKey('jwk',e.key,{name:'ECDSA',namedCurve:'P-256'},true,['verify']);
    return await keyCode(publicKey,crypto.subtle)===e.from &&
      await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,fromB64(e.signature),payload(e));
  }catch{return false;}
}
export function createFriendBook(saved={},clock=()=>Date.now()){
  const map=(entries=[],limit=80)=>new Map((Array.isArray(entries)?entries:[]).slice(-limit)
    .filter(entry=>Array.isArray(entry)&&codePattern.test(entry[0])&&entry[1]));
  const friends=map(saved.friends),incoming=map(saved.incoming,30),outgoing=map(saved.outgoing,30);
  const seen=new Map((Array.isArray(saved.seen)?saved.seen:[]).slice(-320));
  let queue=(Array.isArray(saved.queue)?saved.queue:[]).slice(-100).filter(x=>x&&codePattern.test(x.to)&&kinds.has(x.kind));
  const invites=new Map();
  function prune(){
    const now=clock();
    queue=queue.filter(x=>now-x.at<(x.kind==='invite'?inviteLife:pendingLife));
    for(const records of [incoming,outgoing])
      for(const [id,p] of records)if(now-p.at>pendingLife)records.delete(id);
    for(const [id,i] of invites)if(now-i.at>inviteLife)invites.delete(id);
    for(const [id,when] of seen)if(now-when>pendingLife||seen.size>320)seen.delete(id);
  }
  function add(to,kind,room=''){
    const entry={to,kind,room,id:globalThis.crypto.randomUUID(),at:clock()};
    queue.push(entry);return entry;
  }
  return {
    friends,incoming,outgoing,invites,
    pending(){prune();return [...queue].slice(0,100);},
    save(){prune();return {friends:[...friends],incoming:[...incoming],outgoing:[...outgoing],
      queue:queue.filter(x=>x.kind!=='invite'),seen:[...seen]};},
    request(code,name){
      prune();
      if(!codePattern.test(code)||friends.has(code)||incoming.has(code)||outgoing.has(code)||outgoing.size>=30)return false;
      add(code,'request');
      outgoing.set(code,{name:name?safeName(name):'',at:clock(),delivered:false});return true;
    },
    respond(code,approve){
      const details=incoming.get(code);
      if(!details||approve&&friends.size>=80)return false;
      incoming.delete(code);outgoing.delete(code);
      queue=queue.filter(x=>x.to!==code||x.kind!=='request');
      if(approve)friends.set(code,{name:details.name,at:clock()});
      add(code,approve?'accept':'decline');return true;
    },
    remove(code){
      if(!friends.delete(code))return false;
      queue=queue.filter(x=>x.to!==code||x.kind==='remove');
      invites.delete(code);add(code,'remove');return true;
    },
    invite(code,room){
      room=normalizeRoomCode(room);
      if(!room||!friends.has(code)||queue.some(x=>x.to===code&&x.kind==='invite'))return null;
      return add(code,'invite',room);
    },
    dismissInvite(code){return invites.delete(code);},
    acknowledge(id,from){
      const sent=queue.find(x=>x.id===id&&x.to===from);
      if(!sent)return null;
      queue=queue.filter(x=>x!==sent);
      if(sent.kind==='request'&&outgoing.has(from))outgoing.get(from).delivered=true;
      return sent.kind;
    },
    receive(e){
      prune();
      if(e.kind==='invite'&&!friends.has(e.from))return '';
      if(seen.has(e.id))return e.kind==='invite'?'invite-duplicate':'';
      seen.set(e.id,clock());prune();
      const code=e.from,name=safeName(e.name),at=e.at;
      switch(e.kind){
        case 'request':
          if(friends.has(code)||incoming.size>=30)return '';
          incoming.set(code,{name,at});return 'request';
        case 'accept':
          if(!outgoing.has(code)||friends.size>=80)return '';
          outgoing.delete(code);incoming.delete(code);
          queue=queue.filter(x=>x.to!==code||x.kind!=='request');
          friends.set(code,{name,at});return 'accept';
        case 'decline':
          if(!outgoing.delete(code))return '';
          queue=queue.filter(x=>x.to!==code||x.kind!=='request');
          return 'decline';
        case 'remove':
          if(!friends.delete(code))return '';
          invites.delete(code);return 'remove';
        case 'invite':
          if(!friends.has(code))return '';
          invites.set(code,{name,at,room:e.room});return 'invite';
        default:return '';
      }
    }
  };
}
export function createFriendTransport({Peer,identity,getName,onOpen,onMessage,onStatus}){
  let peer,ready=false,retryAfter=0;
  function bootPeer(){
  const current=new Peer(friendPeerId(identity.code),{debug:0});
  peer=current;
  peer.on('open',()=>{if(peer!==current)return;ready=true;onStatus('online');onOpen();});
  peer.on('disconnected',()=>{ready=false;onStatus('offline');});
  peer.on('close',()=>{ready=false;onStatus('offline');});
  peer.on('error',error=>{
    if(error.type==='unavailable-id'){ready=false;retryAfter=Date.now()+20000;onStatus('duplicate');}
    else if(!ready)onStatus('offline');
  });
  peer.on('connection',connection=>{
    // Process at most one signed message per connection.
    let used=false;
    const cutoff=setTimeout(()=>connection.close(),16000);
    connection.on('close',()=>clearTimeout(cutoff));
    connection.on('data',async message=>{
      if(used)return;
      used=true;
      if(!await verifyFriendMessage(message,identity.code,connection.peer)||message.kind==='ack'){connection.close();return;}
      const result=onMessage(message);
      if(message.kind==='invite'&&!['invite','invite-duplicate'].includes(result)){connection.close();return;}
      try{
        const ack=await signFriendMessage(identity,message.from,'ack',{name:getName(),ack:message.id});
        if(connection.open)connection.send(ack);
      }catch{connection.close();}
    });
  });
  }
  bootPeer();
  return {
    get ready(){return ready;},
    retry(){
      if(Date.now()<retryAfter)return;
      if(peer.destroyed){retryAfter=Date.now()+8000;bootPeer();return;}
      if(peer.disconnected)try{peer.reconnect();}catch{}
    },
    async send(entry){
      if(!ready)return false;
      const envelope=await signFriendMessage(identity,entry.to,entry.kind,{...entry,name:getName()});
      return new Promise(resolve=>{
        const connection=peer.connect(friendPeerId(entry.to),{reliable:true});
        if(!connection){resolve(false);return;}
        let done=false;
        const finish=ok=>{
          if(done)return;
          done=true;clearTimeout(timer);
          resolve(ok);
          try{connection.close();}catch{}
        };
        const timer=setTimeout(()=>finish(false),14000);
        connection.on('error',()=>finish(false));
        connection.on('close',()=>finish(false));
        connection.on('open',()=>{try{connection.send(envelope);}catch{finish(false);}});
        connection.on('data',async result=>{
          if(result?.kind==='ack'&&result.ack===entry.id&&result.from===entry.to&&
             await verifyFriendMessage(result,identity.code,connection.peer))finish(true);
        });
      });
    },
    destroy(){peer.destroy();}
  };
}
