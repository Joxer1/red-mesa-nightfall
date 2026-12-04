extends SceneTree
var failures := 0
func check(ok: bool, message: String) -> void:
	if not ok:
		push_error(message)
		failures += 1
func _initialize() -> void:
	call_deferred("run")
func run() -> void:
	var player = load("res://scripts/player.gd").new()
	root.add_child(player)
	player.apply_look(Vector2(0,-20))
	check(player.pitch > 0, "Upward mouse motion must look up")
	player.apply_look(Vector2(0,40))
	check(player.pitch < 0, "Downward mouse motion must look down")
	player.apply_look(Vector2(20,0))
	check(player.yaw < 0, "Rightward mouse motion must turn right")
	player.apply_look(Vector2(0,100000))
	check(is_equal_approx(player.pitch, -player.PITCH_LIMIT), "Downward pitch must clamp")
	player.apply_look(Vector2(0,-1))
	check(player.pitch > -player.PITCH_LIMIT and player.pitch < 0, "Reversing at limit must move immediately without flipping")
	for i in range(10000):
		player.apply_look(Vector2(10,0))
	check(is_equal_approx(player.head.rotation.x,player.pitch), "Yaw rotation must never change pitch")
	player.apply_look(Vector2(0,-100000))
	check(is_equal_approx(player.pitch, player.PITCH_LIMIT), "Upward pitch must clamp")
	var before: float = player.pitch
	player.camera.position.y = 0.03
	check(player.pitch == before, "Bob must not affect pitch")
	player.release()
	var event := InputEventMouseMotion.new()
	event.screen_relative = Vector2(100,100)
	player._unhandled_input(event)
	check(player.pitch == before, "Menus must not rotate camera")
	check(player.camera.get_parent() == player.head and player.head.get_parent() == player, "Camera must inherit pitch and body yaw")
	player.yaw = 0.0
	player.pitch = 0.0
	player.apply_look(Vector2.ZERO)
	player.enabled = true
	player.consume_mouse_motion(Vector2(20000, -20000), true)
	check(player.yaw == 0.0 and player.pitch == 0.0, "Capture transition must not teleport view")
	player.consume_mouse_motion(Vector2(10, -20), true)
	check(is_equal_approx(player.yaw, -0.02) and is_equal_approx(player.pitch, 0.04), "One mouse event must apply once at 0.002 sensitivity")
	var saved_yaw: float = player.yaw
	player.consume_mouse_motion(Vector2(1000, 1000), false)
	check(player.yaw == saved_yaw, "Unlocked mouse must never turn player")
	player.consume_mouse_motion(Vector2(1000, 1000), true)
	check(player.yaw == saved_yaw, "Recapture must discard transition motion")
	player.release()
	check(player.yaw == saved_yaw, "Release must preserve heading")
	player.apply_look(Vector2(INF, 0))
	check(player.yaw == saved_yaw, "Non-finite motion must not poison rotation")
	player.yaw = PI / 2
	player.pitch = 0.8
	player.apply_look(Vector2.ZERO)
	var forward: Vector3 = player.movement_direction(Vector2(0, -1))
	check(forward.is_equal_approx(Vector3(-1, 0, 0)), "W must follow body yaw without vertical motion")
	check(is_equal_approx(player.movement_direction(Vector2(1, -1)).length(), 1.0), "Diagonal movement must have unit speed")
	check((-player.camera.global_basis.z).normalized().dot(forward) > 0, "Camera and W must face the same horizontal direction")
	player.enabled = true
	player._awaiting_first_motion = false
	var stable_yaw: float = player.yaw
	var stable_pitch: float = player.pitch
	for spike in [Vector2(1571, 0), Vector2(-1571, 0), Vector2(0, 900), Vector2(800, -900)]:
		player.consume_mouse_motion(spike, true)
		check(player.yaw == stable_yaw and player.pitch == stable_pitch, "Intermittent spike must not rotate either axis")
	check(player.rejected_mouse_events == 4, "Rejected events must be counted")
	player.consume_mouse_motion(Vector2(10, -5), true)
	check(is_equal_approx(player.yaw, stable_yaw - 0.02), "Normal input after spike must work immediately")
	check(is_equal_approx(player.pitch, stable_pitch + 0.01), "Rejected pitch must not accumulate")
	player.sensitivity = 0.006
	stable_yaw = player.yaw
	player.consume_mouse_motion(Vector2(200, 0), true)
	check(player.yaw == stable_yaw, "High sensitivity must also enforce angular spike limit")
	player.sensitivity = player.MOUSE_SENSITIVITY
	player.yaw = 0.0
	for i in range(100):
		player.consume_mouse_motion(Vector2(20, 0), true)
	check(is_equal_approx(player.yaw, wrapf(-4.0, -PI, PI)), "Sustained fast turning must cross 180 degrees without clipping")
	print("FPS regression checks: ", "PASS" if failures == 0 else "FAIL")
	player.queue_free()
	quit(failures)
