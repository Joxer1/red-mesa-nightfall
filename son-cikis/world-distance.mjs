// The game world can extend beyond the area rendered around a player. These
// view limits are camera-relative and intentionally independent of simulation
// boundaries, destinations, and the host's network interest radius.
export function worldDistanceProfile(mobile=false){
  return mobile
    ?{fogStart:55,fogEnd:106,cameraFar:111}
    :{fogStart:76,fogEnd:148,cameraFar:154};
}
