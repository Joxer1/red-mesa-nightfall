extends CharacterBody3D

var sensitivity := 0.0022
var bob_enabled := true
var enabled := false
var touch_move := Vector2.ZERO
var yaw := 0.0
var pitch := 0.0
var bob_time := 0.0
var head: Node3D
var camera: Camera3D
var flashlight: SpotLight3D
var _web_mouse_installed := false
const PITCH_LIMIT := deg_to_rad(85.0)

func _ready() -> void:
	var shape := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.3
	capsule.height = 1.75
	shape.shape = capsule
	shape.position.y = 0.9
	add_child(shape)
	floor_snap_length = 0.3
	head = Node3D.new()
	head.position.y = 1.62
	add_child(head)
	camera = Camera3D.new()
	camera.fov = 75
	camera.far = 180
	head.add_child(camera)
	camera.current = true
	flashlight = SpotLight3D.new()
	flashlight.position = Vector3(0.16, -0.12, 0)
	flashlight.light_color = Color(1.0, 0.87, 0.65)
	flashlight.light_energy = 3
	flashlight.spot_range = 32
	flashlight.spot_angle = 36
	flashlight.spot_attenuation = 0.65
	camera.add_child(flashlight)

	# Web export: install the same raw DOM Pointer Lock mouse listener
	# used by the working Three.js build. Godot's translated HTML5 mouse
	# motion events are ignored on web; the browser deltas are accumulated
	# without clamping and consumed once per rendered frame.
	if OS.has_feature("web"):
		_install_web_mouse_listener()

func capture() -> void:
	enabled = true
	if OS.has_feature("web"):
		_clear_web_mouse_delta()
	if not DisplayServer.is_touchscreen_available():
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func release() -> void:
	enabled = false
	touch_move = Vector2.ZERO
	velocity = Vector3.ZERO
	if OS.has_feature("web"):
		_clear_web_mouse_delta()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

# Absolute yaw/pitch state is never read back from Euler angles or the camera.
# Bob only translates the camera: it cannot overwrite mouse rotation.
func apply_look(motion: Vector2) -> void:
	if not motion.is_finite():
		return
	yaw = wrapf(yaw - motion.x * sensitivity, -PI, PI)
	pitch = clampf(pitch - motion.y * sensitivity, -PITCH_LIMIT, PITCH_LIMIT)
	rotation.y = yaw
	head.rotation.x = pitch

func _install_web_mouse_listener() -> void:
	if _web_mouse_installed:
		return
	var script := """
		(() => {
			if (window.__redMesaRawMouseInstalled) return "ready";
			window.__redMesaRawMouseDX = 0;
			window.__redMesaRawMouseDY = 0;
			document.addEventListener("mousemove", (event) => {
				const canvas = document.querySelector("canvas");
				if (!canvas || document.pointerLockElement !== canvas) return;
				const dx = Number(event.movementX);
				const dy = Number(event.movementY);
				if (Number.isFinite(dx)) window.__redMesaRawMouseDX += dx;
				if (Number.isFinite(dy)) window.__redMesaRawMouseDY += dy;
			}, { passive: true });
			window.__redMesaReadRawMouse = () => {
				const dx = window.__redMesaRawMouseDX || 0;
				const dy = window.__redMesaRawMouseDY || 0;
				window.__redMesaRawMouseDX = 0;
				window.__redMesaRawMouseDY = 0;
				return String(dx) + "," + String(dy);
			};
			window.__redMesaClearRawMouse = () => {
				window.__redMesaRawMouseDX = 0;
				window.__redMesaRawMouseDY = 0;
			};
			window.__redMesaRawMouseInstalled = true;
			return "ready";
		})();
	"""
	JavaScriptBridge.eval(script)
	_web_mouse_installed = true

func _clear_web_mouse_delta() -> void:
	if OS.has_feature("web") and _web_mouse_installed:
		JavaScriptBridge.eval("if (window.__redMesaClearRawMouse) window.__redMesaClearRawMouse();")

func _read_web_mouse_delta() -> void:
	if not enabled or not _web_mouse_installed:
		return
	# Read accumulated native browser deltas. No dt scaling, no clamping,
	# and no rejection of large values: this is the same handling as the
	# working RED_MESA_INDEX_YENI.html Pointer Lock implementation.
	var raw: String = str(JavaScriptBridge.eval("window.__redMesaReadRawMouse ? window.__redMesaReadRawMouse() : '0,0'"))
	var values := raw.split(",", false, 2)
	if values.size() != 2:
		return
	var dx := values[0].to_float()
	var dy := values[1].to_float()
	if dx != 0.0 or dy != 0.0:
		apply_look(Vector2(dx, dy))

func _process(_delta: float) -> void:
	if OS.has_feature("web"):
		_read_web_mouse_delta()

func _unhandled_input(event: InputEvent) -> void:
	if not enabled:
		return
	if event is InputEventMouseMotion:
		# Browser builds use the raw DOM listener above to avoid corrupted
		# HTML5 mouse-motion deltas. Native desktop builds use Godot input.
		if OS.has_feature("web"):
			return
		if Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
			apply_look(event.screen_relative)
		elif Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
			apply_look(event.screen_relative)
	elif event is InputEventScreenDrag and event.position.x > get_viewport().get_visible_rect().size.x * 0.45:
		apply_look(event.screen_relative * 1.8)
	elif event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_F:
			flashlight.visible = not flashlight.visible

func _physics_process(delta: float) -> void:
	if not enabled:
		return
	var move := Vector2.ZERO
	move.x = float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A))
	move.y = float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W))
	move = (move + touch_move).limit_length()
	var direction := transform.basis * Vector3(move.x, 0, move.y)
	var speed := 5.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 3.0
	velocity.x = move_toward(velocity.x, direction.x * speed, delta * 20)
	velocity.z = move_toward(velocity.z, direction.z * speed, delta * 20)
	if not is_on_floor():
		velocity.y -= 16 * delta
	else:
		velocity.y = -0.2
	move_and_slide()
	if position.y < -10:
		position = Vector3(8, 1, 13)
		velocity = Vector3.ZERO
	if move.length() > 0.1 and is_on_floor():
		bob_time += delta * speed * 2.8
		camera.position.y = sin(bob_time) * 0.035 if bob_enabled else 0.0
	else:
		camera.position.y = move_toward(camera.position.y, 0, delta * 0.2)
