import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const scene=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('showroom, offers and transport share an authoritative game path',()=>{
  assert.match(scene,/onNegotiate:\(id,style\)=>requestGarageAction\('negotiate',id,style\)/);
  assert.match(scene,/price=vehicleHagglePurchasePrice\(dealerHaggleSessions,\{actor,vehicleId:id,session:offer.session,revision:offer.revision,now\}\)/);
  assert.match(scene,/if\(price===null\)return \{code:'reprice'/);
  assert.match(scene,/if\(shiftState.cash<price\)return \{code:'funds'\}/);
  assert.match(scene,/if\(!flashlightEmergency.triggerDealer\(now,\{target:actor,driver,victim:/);
  assert.match(scene,/syncGameEmergency\(incident,now\);lastEmergencyId=incident.id;/);
  assert.match(scene,/const emergencyPosition=emergency\?\.position\|\|emergency\?\.victim/);
  assert.match(scene,/if\(emergencyPosition\)playerBody.position.set\(/);
  assert.match(scene,/if\(emergency.hidden\)remote.group.visible=false/);
  assert.match(scene,/if\(!renderRescueCamera\(sharedRescue,emergency,delta,timestamp\)&&!renderDealerShow\(delta,timestamp\)\)renderGameScene\(camera,timestamp\)/);
});
test('the removed mechanic is not mounted, does not block movement or leave a map pin',()=>{
  assert.doesNotMatch(scene,/farMechanicPlan|planFarMechanic|addFarMechanic|id:'repair'|label:'Tamirci'/);
  assert.match(scene,/worldMapLandmarks=\[[\s\S]+?label:'Benzinlik'[\s\S]+?label:'Araç galerisi'/);
});
