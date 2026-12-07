import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {COMIC_DRIVER_CLIPS} from '../son-cikis/comic-driver-clips.mjs';
import {MARKET_QUEUE_COMEDY_CLIPS} from '../son-cikis/market-queue-comedy-clips.mjs';
import {trafficDriverLine,queueDriverFrame} from '../son-cikis/station-traffic.mjs';
import {recordedDriverFace} from '../son-cikis/station-speech.mjs';
import {marketComplaintPose,newMarketQueue,marketCreateCue,marketQueueCueWire} from '../son-cikis/market-queue.mjs';
const base=new URL('../son-cikis/assets/',import.meta.url);
function checkMp3(file,min,max){
  const b=readFileSync(file);
  assert.ok(b.length>=min&&b.length<=max,'asset budget');
  assert.ok(b.subarray(0,3).toString()==='ID3'||b[0]===255);
}
test('16 unique driver jokes preserve category timing, exact captions and lip envelopes',()=>{
  const keys=Object.keys(COMIC_DRIVER_CLIPS);
  assert.equal(keys.length,16);
  assert.equal(new Set(keys.map(trafficDriverLine)).size,16);
  let end=0;
  for(const [key,clip] of Object.entries(COMIC_DRIVER_CLIPS)){
    assert.ok(clip.at>=end-.001);
    assert.ok(clip.duration>.62&&clip.duration<=1.80);
    assert.ok(clip.curve.length>=clip.duration*40-.1&&clip.curve.length<=clip.duration*40+1.1);
    for(let t=.05;t<clip.duration;t+=.1)assert.equal(recordedDriverFace(key,trafficDriverLine(key),t)?.lineText,clip.text);
    assert.equal(recordedDriverFace(key,clip.text,clip.duration+.01),null);
    end=clip.at+clip.duration;
  }
  const frames=[4,5,6].map(key=>queueDriverFrame({kind:'road-rage',elapsed:1.17,lineKey:'blocked-'+key}));
  assert.ok(frames[0].appeal>frames[1].appeal&&frames[2].recoil>frames[0].recoil);
  assert.ok(frames.some(f=>Math.abs(f.doubleTake)>.1));
  checkMp3(new URL('police-open/traffic-voices/comic-driver-v1.mp3',base),50000,165000);
});
test('ten shop jokes are mirrored with their id, two real speaker recordings and three gesture styles',()=>{
  const entries=Object.entries(MARKET_QUEUE_COMEDY_CLIPS);
  assert.equal(entries.length,10);
  assert.equal(new Set(entries.map(([,v])=>v.f[0].text)).size,10);
  for(const sex of ['f','m']){
    let end=0;for(const [,byVoice] of entries){
      const item=byVoice[sex][0];
      assert.ok(item.at>=end-.001&&item.duration>1&&item.duration<=4.72);
      end=item.at+item.duration;
    }
    checkMp3(new URL('station-scenery/voices/market-queue-comedy-'+sex+'.mp3',base),80000,245000);
  }
  const s=newMarketQueue();s.voiceSerial=6;
  const cue=marketCreateCue(s,'gas-attendant-f',1);
  assert.equal(marketQueueCueWire(cue,s.clock+.5).key,'market_queue_depart_6');
  const [a,b,c]=[6,7,8].map(i=>marketComplaintPose(1.2,4,'market_queue_depart_'+i));
  assert.ok(a.shrug>.98&&b.watch>.98&&c.lean>.98);
  assert.equal(marketComplaintPose(4,4,'market_queue_depart_7').stance,0);
});
