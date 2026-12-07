// Lightweight opt-in discovery over the same PeerJS signalling as rooms.
// A public host can temporarily answer as the directory; another takes over
// if it leaves. Closed rooms never register, and no player roster is listed.
import {ROOM_MAX_PLAYERS as CAPACITY} from './assets/station-scenery/room-chat.mjs?v=room-eight1';
export const PUBLIC_DIRECTORY='rm-son-cikis-open-lobbies-v1';
const PROTOCOL='son-cikis-public-rooms-v1';
export const DIRECTORY_TTL=65000;
const CODE=/^[A-Z0-9]{6}$/;
const PEER=/^rm-([a-z0-9]{6})$/;
const LIST_LIMIT=60;
const titleOf=name=>typeof name==='string'?name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,24):'';
export function normalizePublicRoom(data){
  if(!data||typeof data.code!=='string'||!CODE.test(data.code)||
     !Number.isInteger(data.count)||data.count<1||data.count>CAPACITY)return null;
  return {code:data.code,name:titleOf(data.name)||'Gezgin',count:data.count};
}
export function createPublicRoomTable(now=Date.now){
  const rooms=new Map();
  function sweep(){
    for(const [code,row] of rooms)if(row.until<=now())rooms.delete(code);
  }
  function publish(owner,raw){
    const match=typeof owner==='string'&&owner.match(PEER),row=normalizePublicRoom(raw);
    if(!row||!match||match[1].toUpperCase()!==row.code)return false;
    sweep();
    if(rooms.size>=240&&!rooms.has(row.code))return false;
    rooms.set(row.code,{owner,until:now()+DIRECTORY_TTL,row});
    return true;
  }
  function remove(owner,evidence=null){
    const match=typeof owner==='string'&&owner.match(PEER);
    if(!match)return;
    const code=match[1].toUpperCase(),record=rooms.get(code);
    if(record?.owner===owner&&(!evidence||record.channel===evidence))rooms.delete(code);
  }
  function announce(owner,data,channel){
    if(!publish(owner,data))return false;
    rooms.get(data.code).channel=channel;
    return true;
  }
  return {announce,remove,rows(){
    sweep();
    return [...rooms.values()].map(x=>x.row).sort((a,b)=>
      Number(a.count===CAPACITY)-Number(b.count===CAPACITY)||b.count-a.count||a.code.localeCompare(b.code))
      .slice(0,LIST_LIMIT);
  }};
}
export function bindPublicDirectory(peer,{now=Date.now,wait=12000}={}){
  const table=createPublicRoomTable(now),channels=new Set();
  peer.on('connection',conn=>{
    const kind=conn.metadata?.kind;
    if(conn.metadata?.protocol!==PROTOCOL||!['read','host'].includes(kind)||channels.size>=240||
       (kind==='host'&&!PEER.test(conn.peer))){conn.close();return;}
    channels.add(conn);
    let timer=setTimeout(()=>{afterClose();conn.close();},wait);
    function afterClose(){
      clearTimeout(timer);
      channels.delete(conn);
      if(kind==='host')table.remove(conn.peer,conn);
    }
    conn.on('close',afterClose);
    conn.on('error',()=>{afterClose();conn.close();});
    conn.on('data',data=>{
      if(kind==='read'&&data?.type==='list'){
        conn.send({type:'rooms',rows:table.rows()});return;
      }
      if(kind==='host'&&data?.type==='announce'&&table.announce(conn.peer,data.room,conn)){
        clearTimeout(timer);
        timer=setTimeout(()=>{afterClose();conn.close();},DIRECTORY_TTL);
      }
    });
  });
  return {publish:(id,row)=>table.announce(id,row,peer),close(){
    for(const connection of channels)connection.close();
    channels.clear();
  }};
}

export function hostPublicRoom({Peer,roomPeer,getRoom,directory=PUBLIC_DIRECTORY,
  heartbeat=13500,retry=7200,lease=8500}){
  let leader=null,registry=null,channel=null,isStopped=false,ticker=null,delayed=null,busy=false,probeTimer=null;
  const destroy=peer=>{try{peer?.destroy();}catch{}};
  function send(){
    const row=normalizePublicRoom(getRoom());
    if(!isStopped&&row&&roomPeer.open){
      if(registry)registry.publish(roomPeer.id,row);
      else if(channel?.open){try{channel.send({type:'announce',room:row});}catch{}}
    }
  }
  function schedule(){
    if(isStopped||delayed)return;
    delayed=setTimeout(()=>{delayed=null;attempt();},retry);
  }
  function attempt(){
    if(isStopped||busy||registry||channel||!roomPeer.open)return;
    busy=true;
    let candidate;
    try{candidate=new Peer(directory,{debug:0});leader=candidate;}
    catch{busy=false;schedule();return;}
    let settled=false;
    function follow(){
      if(isStopped||settled||leader!==candidate)return;
      settled=true;clearTimeout(probeTimer);probeTimer=null;
      leader=null;destroy(candidate);busy=false;
      if(!roomPeer.open){schedule();return;}
      let conn;
      try{conn=roomPeer.connect(directory,{reliable:true,serialization:'json',metadata:{protocol:PROTOCOL,kind:'host'}});}
      catch{schedule();return;}
      if(!conn){schedule();return;}
      channel=conn;
      const alarm=setTimeout(retrySoon,lease);
      function retrySoon(){
        clearTimeout(alarm);
        if(channel!==conn)return;
        channel=null;conn.close();schedule();
      }
      conn.on('open',()=>{clearTimeout(alarm);send();});
      conn.on('close',retrySoon);conn.on('error',retrySoon);
    }
    probeTimer=setTimeout(follow,lease);
    candidate.on('open',()=>{
      if(isStopped||settled||leader!==candidate)return;
      clearTimeout(probeTimer);probeTimer=null;settled=true;busy=false;
      registry=bindPublicDirectory(candidate);send();
    });
    function failed(){
      if(!settled){follow();return;}
      if(isStopped||leader!==candidate)return;
      leader=null;registry?.close();registry=null;destroy(candidate);schedule();
    }
    candidate.on('error',failed);candidate.on('disconnected',failed);candidate.on('close',failed);
  }
  ticker=setInterval(()=>{if(registry||channel)send();else attempt();},heartbeat);
  attempt();
  return {update:send,stop(){
    isStopped=true;clearInterval(ticker);clearTimeout(delayed);clearTimeout(probeTimer);
    const old=channel;channel=null;old?.close();
    registry?.close();registry=null;const dev=leader;leader=null;destroy(dev);
  }};
}

export function fetchPublicRooms({Peer,directory=PUBLIC_DIRECTORY,signal,timeout=9200}){
  return new Promise((resolve,reject)=>{
    let peer=null,conn=null,settled=false;
    const failure=()=>finish(new Error('directory-unavailable'));
    const abort=()=>finish(new Error('directory-aborted'));
    const timer=setTimeout(failure,timeout);
    function finish(error,data){
      if(settled)return;settled=true;clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      try{conn?.close();peer?.destroy();}catch{}
      if(error)reject(error);else resolve(data);
    }
    if(signal?.aborted){abort();return;}
    signal?.addEventListener('abort',abort,{once:true});
    try{peer=new Peer(undefined,{debug:0});}catch{failure();return;}
    peer.on('open',()=>{
      if(settled)return;
      try{conn=peer.connect(directory,{reliable:true,serialization:'json',metadata:{protocol:PROTOCOL,kind:'read'}});}
      catch{failure();return;}
      if(!conn){failure();return;}
      conn.on('open',()=>{try{conn.send({type:'list'});}catch{failure();}});
      conn.on('error',failure);conn.on('close',failure);
      conn.on('data',data=>{
        if(data?.type!=='rooms'||!Array.isArray(data.rows))return;
        const rows=new Map();
        for(const raw of data.rows.slice(0,LIST_LIMIT)){
          const row=normalizePublicRoom(raw);if(row)rows.set(row.code,row);
        }
        finish(null,[...rows.values()]);
      });
    });
    peer.on('error',e=>{
      if(e.type==='peer-unavailable')finish(null,[]);
      else failure();
    });
    peer.on('disconnected',failure);peer.on('close',failure);
  });
}
