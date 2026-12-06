// The cardboard geometry’s origin is its outer bottom. Treat the carton
// as a rigid foot print, not a point at the holder's feet.
export const STOCK_CARTON_HALF_WIDTH=.46;
export const STOCK_CARTON_HALF_DEPTH=.36;
export const STOCK_CARTON_FLOOR_GAP=.003;
export function stockCartonFloorY(x,z,yaw,supportAt){
  const angle=Number.isFinite(yaw)?yaw:0,c=Math.cos(angle),s=Math.sin(angle);
  let highest=-Infinity;
  // Midpoints as well as corners catch the ridges/creases of triangulated
  // terrain and support the full bottom over the doorway lip.
  for(const u of [-STOCK_CARTON_HALF_WIDTH,0,STOCK_CARTON_HALF_WIDTH])
    for(const v of [-STOCK_CARTON_HALF_DEPTH,0,STOCK_CARTON_HALF_DEPTH]){
      const h=supportAt(x+c*u+s*v,z-s*u+c*v);
      if(Number.isFinite(h))highest=Math.max(highest,h);
    }
  return (Number.isFinite(highest)?highest:0)+STOCK_CARTON_FLOOR_GAP;
}
