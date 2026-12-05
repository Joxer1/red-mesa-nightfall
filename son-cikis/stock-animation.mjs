import {contactWindow,easeContact} from './rig-contact.mjs?v=1';

export const STOCK_TAKE_CONTACT=.48;
export const STOCK_PLACE_CONTACT=.62;

// The pose clock owns the shape of the reach. The sender/room host owns
// whether a product actually changes hands; a refused placement keeps it held.
export function remoteStockPose(action,progress,holding){
  const take=action?.type==='take-product',place=action?.type==='place-product';
  if(!take&&!place)return {take,place,holding:Boolean(holding),reach:0,handoffMix:0};
  const hit=take?STOCK_TAKE_CONTACT:STOCK_PLACE_CONTACT,hold=take?.065:.045;
  const transferred=progress>=hit&&
    (action.handoff==='done'||action.handoff==null);
  return {take,place,
    holding:take?transferred:!transferred,
    reach:contactWindow(progress,hit,hold),
    handoffMix:transferred?easeContact((progress-hit-hold)/Math.max(.01,1-hit-hold)):0
  };
}
export function stockInventoryPhase(hands){
  return hands.inventoryAction?.handoff??hands.networkAction?.stockEnd?.packet.handoff??null;
}
