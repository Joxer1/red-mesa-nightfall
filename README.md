# RED MESA — Godot remake

The active game is now **Godot 4.7.2**, at `godot/project.godot`.
Play: https://joxer1.github.io/red-mesa-nightfall/

The old Three.js files remain as an archived reference, but are no longer built or deployed. Open `godot/project.godot` in Godot and press F6/F5 to run the new game. No Node.js server is needed for the hosted game.

## First playable slice (Godot 1.0.0)
- Original Red Mesa exterior map with mesh collisions, imported from the supplied OBJ with vertex colors preserved.
- Mert, Gül, cashier and Kızıl models, including a rotating character gallery.
- CharacterBody3D FPS movement, sprint, flashlight, separate yaw/pitch nodes, ±85° pitch limit. Mouse uses Godot `screen_relative` while captured; no camera Euler feedback, no custom browser pointer recentering.
- Optional positional head bob, persisted sensitivity/brightness/pixel settings, retro quantization/pixel shader.
- Short exterior introduction: talk to cashier, return to Gül. The supplied building is solid exterior geometry; no playable interior yet.
- Basic touch movement and look controls; Android packaging is deferred.

This is a single-player foundation. Multiplayer, full story, rigged character animation, sound design and Android release are not implemented yet.

## Checks and publishing
```
godot --headless --path godot --editor --import
godot --headless --path godot --script res://tests/test_player.gd
godot --headless --path godot --quit-after 120
godot --headless --path godot --export-release Web
```
`main` pushes import assets, run FPS regression checks, export a single-threaded Compatibility/WebGL2 build, then deploy GitHub Pages. Settings/menu show the Godot build identifier; `/build.txt` contains the deployed commit SHA. The web export intentionally disables PWA/service worker caching.

Source assets are in `public/assets` and `tools`; converted GLBs are in `godot/assets`. Character generator scripts and original user assets are retained.

## FPS input update (Godot 1.0.1)
The active controller owns body yaw, PitchPivot pitch and camera bob. Desktop and web both use Godot's unscaled `screen_relative` events with input accumulation disabled. There is no second DOM mouse listener or per-frame delta buffer. The default sensitivity is 0.002 radians/pixel; saved user sensitivity is preserved. Capture discards the first nonzero motion event, unlocked input does not rotate the player, and losing application focus opens the menu. WASD uses yaw only and normalizes diagonal movement. Test the deployed build with real mouse input after updating, including ESC/resume and Alt-Tab.

## Mouse spike protection (Godot 1.0.2)
Captured mouse events exceeding 256 pixels on either axis or 45 degrees at the current sensitivity are discarded as outliers. Ordinary events retain their exact deltas; rejected motion is never buffered or replayed. This mitigates occasional large pointer-lock deltas, not a confirmed diagnosis of a specific browser/device bug. Very fast real motion delivered in a single oversized event can also be discarded. The settings menu reports the number of rejected events to help verify this on the affected computer. Sustained turning across yaw wrap remains unrestricted.
