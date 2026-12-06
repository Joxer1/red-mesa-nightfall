# Manual sedan avatar fit

The existing licensed Poly Molly passenger car stays in use. This revision moves its manual shifter assembly together with the gate into the driver's natural reach, seats the driver slightly farther back, and uses a lowered elbow pole for the shift. It does not change the exterior, vehicle dimensions, steering/shift physics, animations transmitted to other players, or arrangement of the automatic vehicles.

The actual Quaternius male and female shoulder, elbow and wrist drive the shared seated avatar in the exterior and first-person views. After solving for the knob or wheel, the code limits the right wrist’s bend relative to the solved forearm and corrects the anatomical grip without scaling or stretching the limb.

Run from the repository root, with `three` installed (or `THREE_MODULE_DIR` pointing to its package). The optional argument is the existing published `passenger-car.glb`, if not already in the default asset folder:

```sh
node tools/test_manual_car_avatar_fit.mjs path/to/passenger-car.glb
```

The test animates both shipped avatars across six shifts, from full left lock to full right lock. It verifies palm contact on the moving knob/rim, wrist orientation against the forearm, per-frame joint angles, driver head visibility for both views, and the seated boots/head against cabin clearances.
