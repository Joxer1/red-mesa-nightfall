extends CharacterBody3D

const MOUSE_SENSITIVITY := 0.002
var sensitivity := MOUSE_SENSITIVITY
var bob_enabled := true
var enabled := false
var touch_move := Vector2.ZERO
var yaw := 0.0
var pitch := 0.0
var bob_time := 0.0
var head: Node3D
var camera: Camera3D
var flashlight: SpotLight3D
var _awaiting_first_motion := true
var _previous_accumulation := true
const PITCH_LIMIT := deg_to_rad(85.0)
# Per-event guards, not a frame-rate-dependent speed limit. Reject corrupt
# pointer-lock/recentering deltas entirely so they cannot leak into later frames.
const MAX_MOUSE_EVENT_PIXELS := 256.0
const MAX_MOUSE_EVENT_ANGLE := PI / 4.0
var rejected_mouse_events := 0

func _ready() -> void:
	name = "PlayerBody"
	_previous_accumulation = Input.use_accumulated_input
	Input.use_accumulated_input = false
	var shape := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.3
	capsule.height = 1.75
	shape.shape = capsule
	shape.position.y = 0.9
	add_child(shape)
	floor_snap_length = 0.3
	head = Node3D.new()
	head.name = "PitchPivot"
	head.position.y = 1.62
	add_child(head)
	camera = Camera3D.new()
	camera.name = "Camera"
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

func _exit_tree() -> void:
	Input.use_accumulated_input = _previous_accumulation

func capture() -> void:
	enabled = true
	_awaiting_first_motion = true
	if not DisplayServer.is_touchscreen_available():
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func release() -> void:
	enabled = false
	_awaiting_first_motion = true
	touch_move = Vector2.ZERO
	velocity = Vector3.ZERO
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

# One input route on desktop and web. No DOM accumulator or frame-time scaling.
func consume_mouse_motion(motion: Vector2, captured: bool) -> void:
	if not enabled or not captured:
		_awaiting_first_motion = true
		return
	if not motion.is_finite() or motion.is_zero_approx():
		return
	# Pointer capture can reposition the cursor. Ignore that transition event.
	if _awaiting_first_motion:
		_awaiting_first_motion = false
		return
	var largest_axis := maxf(absf(motion.x), absf(motion.y))
	if largest_axis > MAX_MOUSE_EVENT_PIXELS or largest_axis * sensitivity > MAX_MOUSE_EVENT_ANGLE:
		rejected_mouse_events += 1
		return
	apply_look(motion)

func movement_direction(move: Vector2) -> Vector3:
	return Basis(Vector3.UP, yaw) * Vector3(move.limit_length().x, 0, move.limit_length().y)

func _unhandled_input(event: InputEvent) -> void:
	if not enabled:
		return
	if event is InputEventMouseMotion:
		consume_mouse_motion(event.screen_relative, Input.mouse_mode == Input.MOUSE_MODE_CAPTURED)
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
	var direction := movement_direction(move)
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
