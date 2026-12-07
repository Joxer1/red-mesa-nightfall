// Innerscene large-shelter.glb after the installed (2.4, 1.13, 1.70)
// scale. These are the top and foremost edge of Seat_plank_005.
export const WAIT_BENCH_TOP=.55935;
export const WAIT_BENCH_FRONT=.153;
export const WAIT_BENCH_PELVIS_Z=WAIT_BENCH_FRONT-.11;
export const WAIT_BENCH_THIGH_HEIGHT=.123;
export function waitingBenchLegTargets(hip,forward,upper,lower,ground){
  const drop=Math.min(.048,upper*.23);
  const upperRun=Math.sqrt(Math.max(0,upper*upper-drop*drop));
  const knee={x:hip.x+forward.x*upperRun,y:hip.y-drop,z:hip.z+forward.z*upperRun};
  const allowedDrop=Math.max(.001,knee.y-ground-.105);
  // Tall benches leave the shoes dangling a little. If the road rises
  // underneath, keep the ankles above it without stretching the shin.
  const lowerRun=Math.min(lower*.84,Math.max(Math.min(.052,lower*.26),
    Math.sqrt(Math.max(0,lower*lower-allowedDrop*allowedDrop))));
  const lowerDrop=Math.sqrt(Math.max(0,lower*lower-lowerRun*lowerRun));
  return {knee,ankle:{x:knee.x+forward.x*lowerRun,y:knee.y-lowerDrop,z:knee.z+forward.z*lowerRun}};
}
