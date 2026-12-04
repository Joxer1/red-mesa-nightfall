extends SceneTree
func _initialize() -> void:
	call_deferred("run")
func run() -> void:
	var game = load("res://main.tscn").instantiate()
	root.add_child(game)
	var map = game.get_child(2)
	var terrain = map.get_child(0)
	assert(terrain.mesh.surface_get_material(0).vertex_color_use_as_albedo, "Map palette must be enabled")
	game.menu.hide()
	game.player.enabled = true
	for i in range(90):
		await physics_frame
	assert(game.player.position.y > -0.1, "Player must not fall through terrain")
	assert(game.player.is_on_floor(), "Player must settle on terrain")
	game.player.position = Vector3(20,0.12,-1)
	game.interact_story()
	assert(game.stage == 1, "Cashier interaction must advance story")
	game.player.position = Vector3(10,0.12,7)
	game.interact_story()
	assert(game.stage == 2, "Gul interaction must complete introduction")
	game.show_viewer()
	assert(game.viewer_camera.current, "Character gallery must have active camera")
	game.show_menu()
	assert(game.player.camera.current and not game.player.enabled, "Menu must restore player view and pause input")
	print("World integration checks: PASS")
	quit()
