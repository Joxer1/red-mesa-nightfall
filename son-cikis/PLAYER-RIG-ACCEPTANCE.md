# Player-rig acceptance criteria

Tune contact in the original weighted female and male avatars at runtime, not
just on a model preview. Independently good clips can still pop when blended.

## References

- [Godot's TPS player code](https://github.com/godotengine/tps-demo/blob/master/player/player.gd)
  drives continuous animation blend parameters rather than flipping between
  poses for each input. Apply that principle to finger closure from the
  wheel to a gear lever or window switch, and when taking/releasing a door.
- [Three.js CCD IK implementation](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/animation/CCDIKSolver.js)
  separates joint constraints from blending the solved rotations. A bounded
  two-joint solution is sufficient for these arms and avoids per-frame
  multi-pass IK.

- [Blender IK: joint constraints and pole targets](https://docs.blender.org/manual/en/5.0/animation/constraints/ik_solver.html).
  Pick a stable outward/downward elbow plane and rotate existing joints.
- [Unity Animation Rigging: Two Bone IK](https://docs.unity3d.com/Packages/com.unity.animation.rigging@1.2/manual/constraints/TwoBoneIKConstraint.html).
  Treat target position, palm orientation and the elbow hint as independent.
- [Epic: Foot sliding and Speed Planting](https://dev.epicgames.com/documentation/en-us/unreal-engine/fix-foot-sliding-with-ik-retargeter-in-unreal-engine).
  Check foot placement in world space. Preserve stance and stride cadence,
  and do not add forced steps to the player’s existing smooth turn.
- [Three.js: SkinnedMesh](https://threejs.org/docs/pages/SkinnedMesh.html).
  Measure the weighted mesh after updating the bone and bind transforms.

## Release checks

| Sequence | Acceptance |
| --- | --- |
| Walk, run, crouch, turn | No ground intersection, body swaps, or eye-height jump. Check slopes and transitions, not only idle. |
| Touch, grip, pull, release | The index pad reaches the real button. The moving handle owns the palm target. No elbow flip or fake scale. Check all screen corners and both sides of doors. |
| Home use | Fingers and utensils track the sinks, table and cup. Render one arm set only. Check both avatars and observers. |
| Vehicle and transit | Reach both steering locks. Check entry, exit, shifts, windows and passenger view. |
| Bed and rescue | Distinct approach, contact and settle phases. No mattress intersection, raising before stable contact, or snap to idle. |
| Room and platforms | Verify host and guest action phases, desktop view and physical phone controls. |

The contact regression tests load both production GLBs to measure arm lengths,
index contact, both steering locks, door pivots and the windshield. They are
not a substitute for playing every sequence on two live clients or a phone.
