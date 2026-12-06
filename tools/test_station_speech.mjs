import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {activeFuelSpeaker,compileFuelSpeech,recordedDriverFace,trafficSpeechDuration} from '../son-cikis/station-speech.mjs';
import {trafficDriverLine,trafficSpeechOffset,QUEUE_DEPARTURE,ROAD_RAGE,QUEUE_MELTDOWN} from '../son-cikis/station-traffic.mjs';
import {selectNpcClip} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
import {fuelConversationLines} from '../son-cikis/fuel-service.mjs';
import {sampleCampFace} from '../son-cikis/camp-facial-acting.mjs';

test('fuel conversation host offsets match the exact prerecorded clip, including turns and pauses',()=>{
  for(const kind of ['order','manual-order','thanks'])for(const voice of ['f','m']){
    const input=fuelConversationLines(kind,13,voice,voice);
    const eventId='fuel:testing:5:1',lines=compileFuelSpeech(input,eventId,selectNpcClip);
    assert.equal(lines.length,input.length);
    for(const cue of lines){
      assert.equal(activeFuelSpeaker(lines,cue.at-.01),null);
      const loud=Array.from({length:23},(_,i)=>activeFuelSpeaker(lines,cue.at+cue.clip.duration*i/23));
      assert.ok(loud.some(v=>v.speechLevel>.55));
      assert.ok(loud.some(v=>v.speechLevel<.1));
      assert.ok(loud.every(v=>v.lineText===cue.clip.text&&v.speaker===cue.name&&v.strictSpeech));
      const midpoint=cue.at+cue.clip.duration/2;
      assert.deepEqual(activeFuelSpeaker(lines,midpoint),activeFuelSpeaker(
        compileFuelSpeech(input,eventId,selectNpcClip),midpoint),'late guest samples the same syllable instead of restarting');
    }
  }
});
test('recorded road insults use their own audio mouth envelope, with eyes and brows changing even during gaps',()=>{
  for(const [kind,phase,key] of [['queue-exit',QUEUE_DEPARTURE.yell,'departure-2'],['road-rage',ROAD_RAGE.shout,'blocked-3'],
    ['meltdown',QUEUE_MELTDOWN.yell,'queue-1']]){
    const offsets=[];
    assert.ok(readFileSync(new URL('../son-cikis/assets/police-open/traffic-voices/'+key+'.mp3',import.meta.url)).length>2000);
    assert.ok(trafficSpeechDuration(key)>1.1);
    const line=trafficDriverLine(key);
    assert.equal(recordedDriverFace(key,line,-.001),null);
    assert.equal(recordedDriverFace(key,line,trafficSpeechDuration(key)),null);
    for(let i=0;i<trafficSpeechDuration(key);i+=.045){
      const elapsed=trafficSpeechOffset({kind,lineKey:key,elapsed:phase+i});
      const frame=recordedDriverFace(key,line,elapsed);
      if(!frame)continue;
      assert.equal(frame.lineText,line);
      offsets.push({frame,face:sampleCampFace(frame)});
    }
    assert.ok(Math.max(...offsets.map(v=>v.face.open))>.30);
    assert.ok(offsets.some(v=>v.frame.speechLevel<=.01&&v.face.open<.012));
    const loud=offsets.find(v=>v.face.open>.25);
    const relaxed=sampleCampFace({...loud.frame,anger:0});
    assert.ok(loud.face.browTilt>relaxed.browTilt&&loud.face.shut>=relaxed.shut&&loud.face.smile<relaxed.smile);
  }
});
