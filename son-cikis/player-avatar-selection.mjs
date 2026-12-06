// The cast remains available to the world; only these rigs are playable.
export const PLAYABLE_AVATARS=Object.freeze([
  Object.freeze({id:'player-female',label:'Kadın',file:'./assets/station-scenery/player-avatars/quaternius-female.glb',source:'gas-attendant-f'}),
  Object.freeze({id:'player-male',label:'Erkek',file:'./assets/station-scenery/player-avatars/quaternius-male.glb',source:'office-worker'})
]);
export const DEFAULT_PLAYABLE_AVATAR=PLAYABLE_AVATARS[0].id;
export const PLAYER_VIEW_HEIGHT=1.66;
export const PLAYER_RIG_HEIGHT=1.73;
const oldFemale=new Set(['gas-attendant-f','diner-waitress-f','camp-female','camper-f','grandma','mechanic-f',
  'receptionist','schoolgirl','barista','cashier']);
const playable=new Set(PLAYABLE_AVATARS.map(p=>p.id));
export function playableAvatarId(id){
  if(playable.has(id))return id;
  if(typeof id!=='string'||!id)return DEFAULT_PLAYABLE_AVATAR;
  return oldFemale.has(id)||/(?:-f|female|woman|girl)$/i.test(id)?'player-female':'player-male';
}
