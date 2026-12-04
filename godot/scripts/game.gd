extends Node3D

const BUILD := "GODOT • 1.0.2 · FARE SIÇRAMA KORUMASI"
const Player = preload("res://scripts/player.gd")
const CHARACTERS := ["Mert", "Gül", "Kasiyer", "Kızıl"]
const MODELS := [preload("res://assets/mert.glb"), preload("res://assets/gul.glb"), preload("res://assets/cashier.glb"), preload("res://assets/kizil.glb")]
var player: CharacterBody3D
var menu: PanelContainer
var box: VBoxContainer
var hud: Label
var prompt: Label
var notice: Label
var retro: ShaderMaterial
var viewer: Node3D
var viewer_camera: Camera3D
var model: Node3D
var viewing := false
var model_index := 0
var started := false
var stage := 0
var cfg := ConfigFile.new()
var brightness := 1.15
var pixels := 2.0
var touch_ui: Control
var had_mouse_capture := false
var capture_wait := 0.0

func _ready() -> void:
	cfg.load("user://settings.cfg")
	build_world()
	player = Player.new()
	add_child(player)
	player.position = Vector3(8, 0.4, 13)
	player.sensitivity = float(cfg.get_value("controls", "sensitivity", Player.MOUSE_SENSITIVITY))
	player.bob_enabled = bool(cfg.get_value("controls", "bob", true))
	brightness = float(cfg.get_value("video", "brightness", 1.15))
	pixels = float(cfg.get_value("video", "pixels", 2.0))
	build_ui()
	show_menu()

func build_world() -> void:
	var world := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("262a32")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("8291a6")
	env.ambient_light_energy = 0.4
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	world.environment = env
	add_child(world)
	var moon := DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-38, -35, 0)
	moon.light_color = Color("a9b9d0")
	moon.light_energy = 0.3
	add_child(moon)
	var map := preload("res://assets/mesa.glb").instantiate()
	add_child(map)
	restore_palette(map)
	add_collisions(map)
	for pos in [Vector3(5, 3.7, 1), Vector3(11, 3.7, 1), Vector3(21, 3.2, -1.4)]:
		var lamp := OmniLight3D.new()
		lamp.position = pos
		lamp.light_color = Color("ffcc8c")
		lamp.light_energy = 1.6
		lamp.omni_range = 10
		add_child(lamp)
	var cashier := MODELS[2].instantiate()
	cashier.position = Vector3(20, 0.12, -1)
	cashier.rotation.y = PI
	add_child(cashier)
	restore_palette(cashier)
	var gul := MODELS[1].instantiate()
	gul.position = Vector3(10, 0.12, 7)
	gul.rotation.y = PI
	add_child(gul)
	restore_palette(gul)
	var sign := Label3D.new()
	sign.text = "RED MESA\n24 SAAT"
	sign.font_size = 64
	sign.pixel_size = 0.009
	sign.position = Vector3(18, 3.5, -2.05)
	sign.modulate = Color("e7c593")
	add_child(sign)
	viewer = Node3D.new()
	viewer.position = Vector3(0, 100, 0)
	add_child(viewer)
	viewer_camera = Camera3D.new()
	viewer_camera.position = Vector3(0, 1.2, 4.3)
	viewer_camera.fov = 42
	viewer.add_child(viewer_camera)
	var light := OmniLight3D.new()
	light.position = Vector3(1, 3, 3)
	light.light_energy = 3
	light.omni_range = 10
	viewer.add_child(light)

func restore_palette(node: Node) -> void:
	if node is MeshInstance3D:
		for surface in range(node.mesh.get_surface_count()):
			var colors = node.mesh.surface_get_arrays(surface)[Mesh.ARRAY_COLOR]
			var material = node.mesh.surface_get_material(surface)
			if colors != null and colors.size() > 0 and material is StandardMaterial3D:
				material.vertex_color_use_as_albedo = true
	for child in node.get_children():
		restore_palette(child)

func add_collisions(node: Node) -> void:
	if node is MeshInstance3D:
		node.create_trimesh_collision()
	for child in node.get_children():
		if not child is StaticBody3D:
			add_collisions(child)

func label(text: String, size := 20) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", Color("e5d2ab"))
	return l

func button(text: String, action: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size.y = 44
	b.pressed.connect(action)
	box.add_child(b)
	return b

func build_ui() -> void:
	var fx := CanvasLayer.new()
	fx.layer = 1
	add_child(fx)
	var screen := ColorRect.new()
	screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	retro = ShaderMaterial.new()
	retro.shader = preload("res://scripts/retro.gdshader")
	retro.set_shader_parameter("brightness", brightness)
	retro.set_shader_parameter("pixel_size", pixels)
	screen.material = retro
	fx.add_child(screen)
	var ui := CanvasLayer.new()
	ui.layer = 2
	add_child(ui)
	hud = label("RED MESA  /  " + BUILD + "\nİLK GECE — İstasyondaki kasiyeri bul", 19)
	hud.position = Vector2(24, 20)
	ui.add_child(hud)
	prompt = label("+", 20)
	prompt.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	ui.add_child(prompt)
	notice = label("WASD  Yürü     SHIFT  Koş     F  Fener     E  Konuş     ESC  Menü", 16)
	notice.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	notice.position = Vector2(24, -40)
	ui.add_child(notice)
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(center)
	menu = PanelContainer.new()
	menu.custom_minimum_size = Vector2(480, 0)
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.045, 0.048, 0.055, 0.97)
	style.border_color = Color("92734d")
	style.set_border_width_all(1)
	style.content_margin_left = 32
	style.content_margin_right = 32
	style.content_margin_top = 24
	style.content_margin_bottom = 24
	menu.add_theme_stylebox_override("panel", style)
	center.add_child(menu)
	box = VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	menu.add_child(box)
	build_touch(ui)

func clear_menu() -> void:
	for child in box.get_children():
		box.remove_child(child)
		child.queue_free()
	menu.show()
	player.release()
	touch_ui.hide()

func show_menu() -> void:
	viewing = false
	viewer_camera.current = false
	player.camera.current = true
	clear_menu()
	box.add_child(label("R E D   M E S A", 38))
	box.add_child(label("SON GECE VARDİYASI", 17))
	box.add_child(label(BUILD + "  ·  Oynanabilir başlangıç", 14))
	button("DEVAM ET" if started else "GECEYE BAŞLA", start_game)
	button("AYARLAR", show_settings)
	button("KARAKTERLERİ İNCELE", show_viewer)
	box.add_child(label("İstasyona ulaş. Kasiyerle konuş. Yoldan ayrılma.", 15))

func start_game() -> void:
	started = true
	menu.hide()
	had_mouse_capture = false
	capture_wait = 0.0
	player.capture()
	if DisplayServer.is_touchscreen_available():
		touch_ui.show()

func slider_row(title: String, low: float, high: float, step: float, value: float, change: Callable) -> void:
	box.add_child(label(title, 17))
	var slider := HSlider.new()
	slider.min_value = low
	slider.max_value = high
	slider.step = step
	slider.value = value
	slider.custom_minimum_size.y = 26
	slider.value_changed.connect(change)
	box.add_child(slider)

func save_settings() -> void:
	cfg.set_value("controls", "sensitivity", player.sensitivity)
	cfg.set_value("controls", "bob", player.bob_enabled)
	cfg.set_value("video", "brightness", brightness)
	cfg.set_value("video", "pixels", pixels)
	cfg.save("user://settings.cfg")

func show_settings() -> void:
	clear_menu()
	box.add_child(label("AYARLAR", 30))
	box.add_child(label(BUILD + "  ·  Godot FPS kontrolü", 14))
	box.add_child(label("Engellenen ani fare verisi: %d" % player.rejected_mouse_events, 14))
	slider_row("Fare hassasiyeti", 0.0005, 0.006, 0.0001, player.sensitivity, func(v): player.sensitivity = v; save_settings())
	slider_row("Parlaklık", 0.7, 2.0, 0.05, brightness, func(v): brightness = v; retro.set_shader_parameter("brightness", v); save_settings())
	slider_row("Retro piksel boyutu", 1, 4, 1, pixels, func(v): pixels = v; retro.set_shader_parameter("pixel_size", v); save_settings())
	var bob := CheckButton.new()
	bob.text = "Yürürken hafif kamera sallantısı"
	bob.button_pressed = player.bob_enabled
	bob.toggled.connect(func(v): player.bob_enabled = v; player.camera.position.y = 0; save_settings())
	box.add_child(bob)
	button("TAM EKRAN", func():
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if DisplayServer.window_get_mode() == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN))
	button("GERİ", show_menu)

func show_viewer() -> void:
	clear_menu()
	viewing = true
	viewer_camera.current = true
	# Move the menu left; keep the model visible on the right.
	viewer_camera.h_offset = 0.0
	box.add_child(label("KARAKTER ARŞİVİ", 28))
	box.add_child(label(CHARACTERS[model_index], 22))
	button("SONRAKİ KARAKTER →", func(): model_index = (model_index + 1) % MODELS.size(); show_viewer())
	button("GERİ", show_menu)
	if is_instance_valid(model):
		model.queue_free()
	model = MODELS[model_index].instantiate()
	viewer.add_child(model)
	restore_palette(model)
	model.position.x = 1.8

func build_touch(ui: CanvasLayer) -> void:
	touch_ui = Control.new()
	touch_ui.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	touch_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(touch_ui)
	for spec in [["↑", Vector2(90,-160), Vector2(0,-1)], ["↓",Vector2(90,-70),Vector2(0,1)], ["←",Vector2(15,-115),Vector2(-1,0)], ["→",Vector2(165,-115),Vector2(1,0)]]:
		var b := Button.new()
		b.text = spec[0]
		b.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
		b.position = spec[1]
		b.size = Vector2(68,60)
		var direction: Vector2 = spec[2]
		b.button_down.connect(func(): player.touch_move += direction)
		b.button_up.connect(func(): player.touch_move -= direction)
		touch_ui.add_child(b)
	var interact := Button.new()
	interact.text = "KONUŞ"
	interact.position = Vector2(1080,610)
	interact.size = Vector2(140,60)
	interact.pressed.connect(interact_story)
	touch_ui.add_child(interact)
	var pause := Button.new()
	pause.text = "MENÜ"
	pause.position = Vector2(1130,20)
	pause.size = Vector2(120,44)
	pause.pressed.connect(show_menu)
	touch_ui.add_child(pause)
	touch_ui.hide()

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_instance_valid(player) and player.enabled:
		show_menu()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_ESCAPE:
			show_menu()
		elif event.physical_keycode == KEY_E and player.enabled:
			interact_story()

func interact_story() -> void:
	if player.position.distance_to(Vector3(20,0.12,-1)) < 3.2 and stage == 0:
		stage = 1
		hud.text = "RED MESA  /  " + BUILD + "\nGÖREV — Gül'e geri dön"
		notice.text = "KASİYER: Yol kapalı. Arkadaşına söyle, bu gece burada kalmalısınız."
	elif player.position.distance_to(Vector3(10,0.12,7)) < 3.2 and stage == 1:
		stage = 2
		hud.text = "RED MESA  /  " + BUILD + "\nİLK GECE — Başlangıç bölümü tamamlandı"
		notice.text = "GÜL: O tabelanın arkasında biri vardı…  •  Hikâye burada devam edecek."

func _process(delta: float) -> void:
	if viewing and is_instance_valid(model):
		model.rotate_y(delta * 0.35)
	if player.enabled:
		var near_cashier := player.position.distance_to(Vector3(20,0.12,-1)) < 3.2
		var near_gul := player.position.distance_to(Vector3(10,0.12,7)) < 3.2
		prompt.text = "E · Konuş" if (stage == 0 and near_cashier) or (stage == 1 and near_gul) else "+"
		if not DisplayServer.is_touchscreen_available():
			capture_wait += delta
			if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
				had_mouse_capture = true
			elif had_mouse_capture:
				show_menu()
			elif capture_wait > 1.0 and stage == 0:
				notice.text = "Fare kilidi açılamadı. ESC → DEVAM ET ile yeniden dene."
