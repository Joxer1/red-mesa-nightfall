const BUSY_TRAFFIC=Object.freeze({quiet:false,capacity:3,eastBase:14,eastSpread:7,westBase:9,westSpread:4});
const CALM_TRAFFIC=Object.freeze({quiet:true,capacity:2,eastBase:22,eastSpread:9,westBase:15,westSpread:6});
export function trafficDayProfile(day){
  const index=Number.isSafeInteger(day)&&day>0?(day-1)%7:0;
  return index>=5?CALM_TRAFFIC:BUSY_TRAFFIC;
}
// Keep this projection stable across saves. No vehicle pose, action, sound,
// pump transaction ID or player connection is persisted.
export function normalizeTrafficCheckpoint(raw){
  if(!raw||raw.version!==1||!Number.isSafeInteger(raw.queued)||raw.queued<0||raw.queued>BUSY_TRAFFIC.capacity)return null;
  return {version:1,queued:raw.queued};
}
