import {test} from 'node:test';
import assert from 'node:assert/strict';
import {timedDialogueBeat} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';

const lines=[
  {name:'Selin',at:1.8,clip:{duration:4.0}},
  {name:'Mert',at:7,clip:{duration:3.2}}
];
test('a late witness catches up with the exact current spoken line, not the beginning',()=>{
  assert.equal(timedDialogueBeat(lines,0),null);
  assert.equal(timedDialogueBeat(lines,2.3).line.name,'Selin');
  assert.equal(timedDialogueBeat(lines,8.5).line.name,'Mert');
  assert.equal(timedDialogueBeat(lines,8.5).offset,1.5);
  assert.equal(timedDialogueBeat(lines,6.7),null);
  assert.equal(timedDialogueBeat(lines,Infinity),null);
  assert.equal(timedDialogueBeat(lines,12),null);
});
