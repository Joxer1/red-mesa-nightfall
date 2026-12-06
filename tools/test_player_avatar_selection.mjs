import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PLAYABLE_AVATARS,DEFAULT_PLAYABLE_AVATAR,PLAYER_VIEW_HEIGHT,PLAYER_RIG_HEIGHT,playableAvatarId} from '../son-cikis/player-avatar-selection.mjs';

test('playable list is limited to two rigged characters; legacy rooms and saves resolve safely',()=>{
  assert.deepEqual(PLAYABLE_AVATARS.map(p=>[p.id,p.label]),[['player-female','Kadın'],['player-male','Erkek']]);
  for(const p of PLAYABLE_AVATARS){
    assert.equal(playableAvatarId(p.id),p.id);
    assert.match(p.file,/quaternius-(female|male)\.glb$/);
  }
  assert.equal(playableAvatarId('gas-attendant-f'),'player-female');
  assert.equal(playableAvatarId('camper-f'),'player-female');
  assert.equal(playableAvatarId('trucker'),'player-male');
  assert.equal(playableAvatarId('__proto__'),'player-male');
  assert.equal(playableAvatarId(),DEFAULT_PLAYABLE_AVATAR);
  assert.equal(PLAYER_VIEW_HEIGHT,1.66);
  assert.ok(PLAYER_RIG_HEIGHT<1.78);
});
test('startup prepares both player models; old cast remains for NPC use, not the character menu',()=>{
  const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(page,/function populateCharacterSelection[\s\S]*?for\(const choice of PLAYABLE_AVATARS\)/);
  assert.match(page,/const playableTask=Promise.all\(PLAYABLE_AVATARS.map/);
  assert.match(page,/characters.set\(choice.id,rig\)/);
  assert.match(page,/selectedCharacterId=playableAvatarId\(player.character\)/);
  assert.match(page,/const characterId=playableAvatarId\(isLocal\?selectedCharacterId:remote\?\.characterId\);/);
  assert.match(page,/const id=playerRig.characterId\|\|selectedCharacterId,color=selectedOutfitColor/);
});
