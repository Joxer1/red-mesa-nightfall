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
	print("FPS regression checks: ", "PASS" if failures == 0 else "FAIL")
	player.queue_free()
	quit(failures)
