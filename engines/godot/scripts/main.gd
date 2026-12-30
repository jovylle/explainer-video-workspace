extends Node3D
# Spec-driven renderer (docs/spec.md): reads <project>/video.json, <project>/scene.json and
# <project>/build/subtitles.json (optional) and renders every frame as a pure function of
# t = frame / fps. Never uses wall-clock time or randomness.
#
# User args (after `--`): --project=<abs dir> [--still=<seconds>] [--compat]

const FlatMesh = preload("res://scripts/flat_mesh.gd")

const STRIP_H_AT_1920 := 270.0
const CAPTION_MAX_CHARS := 28
const CAPTION_MAX_LINES := 2
const LABEL_FADE := 0.2
const LABEL_FONT_AT_1920 := 44.0
const CAPTION_FONT_AT_1920 := 54.0
const COL_CAPTION := Color(0.949, 0.965, 0.984)            # #F2F6FB
const COL_STRIP := Color(0.012, 0.020, 0.050, 0.94)
const COL_STRIP_LINE := Color(0.45, 0.85, 0.92, 0.32)
const TRACK_PROPS := ["pos", "rot", "scale", "color", "emissive", "visible"]


# Labels overlay: dark pills with #F2F6FB text, drawn above the 3D picture.
class LabelLayer extends Control:
	var font: Font
	var items: Array = []

	func _draw() -> void:
		if font == null:
			return
		for it in items:
			var a: float = float(it["alpha"])
			if a <= 0.002:
				continue
			var text: String = String(it["text"])
			var p: Vector2 = it["pos"]
			var fs: int = int(it["size"])
			var ts := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs)
			var asc := font.get_ascent(fs)
			var desc := font.get_descent(fs)
			var pad_x := float(fs) * 0.55
			var pad_y := float(fs) * 0.30
			var w := ts.x + pad_x * 2.0
			var h := asc + desc + pad_y * 2.0
			var rect := Rect2(p.x - w * 0.5, p.y - h * 0.5, w, h)
			var sb := StyleBoxFlat.new()
			sb.bg_color = Color(0.02, 0.032, 0.075, 0.86 * a)
			sb.border_color = Color(0.62, 0.78, 0.95, 0.35 * a)
			sb.set_border_width_all(2)
			sb.set_corner_radius_all(int(round(h * 0.42)))
			draw_style_box(sb, rect)
			draw_string(font, Vector2(rect.position.x + pad_x, rect.position.y + pad_y + asc), text,
				HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(COL_CAPTION.r, COL_CAPTION.g, COL_CAPTION.b, a))


# Caption overlay: up to 2 centred lines inside the top strip.
class CaptionLayer extends Control:
	var font: Font
	var lines := PackedStringArray()
	var strip_h := 270.0
	var base_size := 54

	func _draw() -> void:
		if font == null or lines.is_empty():
			return
		var fs := base_size
		var max_w := size.x * 0.88
		while fs > 20:
			var widest := 0.0
			for ln in lines:
				widest = maxf(widest, font.get_string_size(ln, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x)
			if widest <= max_w:
				break
			fs -= 2
		var asc := font.get_ascent(fs)
		var desc := font.get_descent(fs)
		var line_h := (asc + desc) * 1.18
		var block_h := line_h * float(lines.size())
		var y0 := (strip_h - block_h) * 0.5
		for i in range(lines.size()):
			var ln: String = lines[i]
			var ws := font.get_string_size(ln, HORIZONTAL_ALIGNMENT_LEFT, -1, fs)
			var baseline := y0 + line_h * float(i) + (line_h - (asc + desc)) * 0.5 + asc
			draw_string(font, Vector2((size.x - ws.x) * 0.5, baseline), ln,
				HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(COL_CAPTION.r, COL_CAPTION.g, COL_CAPTION.b, 1.0))


var project_dir := ""
var has_still := false
var still_t := 0.0
var compat := false

var fmt_w := 1080
var fmt_h := 1920
var fps := 30.0
var duration := 0.0

var video: Dictionary = {}
var scene_data: Dictionary = {}
var shots: Array = []
var objects: Array = []

var obj_nodes := {}        # id -> Node3D
var obj_mats := {}         # id -> StandardMaterial3D or null
var obj_state := {}        # id -> {pos, rot, scale, color, emissive, visible} (base values)
var tracks_by_target := {} # id -> {prop -> Array of keys sorted by t}
var labels: Array = []
var cam_keys: Array = []
var cam_fov := 45.0
var caption_entries: Array = []
var total_tris := 0

var cam: Camera3D
var env: Environment
var font: FontFile
var labels_ctl: LabelLayer
var caption_ctl: CaptionLayer
var strip_h := 270.0

var frame_idx := 0
var fatal := false


# =====================================================================
#  START-UP
# =====================================================================
func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--project="):
			project_dir = a.substr(10).strip_edges()
		elif a.begins_with("--still="):
			has_still = true
			still_t = float(a.substr(8).strip_edges())
		elif a == "--compat":
			compat = true
	if project_dir == "":
		_fail("missing --project=<dir>")
		return
	project_dir = project_dir.simplify_path()
	if not _load_spec():
		return
	_setup_window()
	_build_environment()
	_build_objects()
	if fatal:
		return
	_compile_tracks()
	_parse_labels()
	_build_camera()
	_build_ui()
	if fatal:
		return
	_build_captions()
	print("SCENE objects=%d tris=%d shots=%d" % [objects.size(), total_tris, shots.size()])
	if has_still:
		_apply_time(still_t)
		set_process(false)
	else:
		_apply_time(0.0)


func _fail(msg: String) -> void:
	fatal = true
	push_error("EVW: " + msg)
	printerr("EVW: " + msg)
	get_tree().quit(1)


func _process(_delta: float) -> void:
	# t comes from the frame counter only, never from wall-clock delta.
	var t := float(frame_idx) / fps
	_apply_time(t)
	frame_idx += 1


# =====================================================================
#  SPEC LOADING
# =====================================================================
func _read_json(path: String):
	if not FileAccess.file_exists(path):
		return null
	var txt := FileAccess.get_file_as_string(path)
	if txt == "":
		return null
	var json := JSON.new()
	if json.parse(txt) != OK:
		return null
	return json.data


func _load_spec() -> bool:
	var vpath := project_dir.path_join("video.json")
	var spath := project_dir.path_join("scene.json")
	if not FileAccess.file_exists(vpath):
		_fail("video.json not found: " + vpath)
		return false
	if not FileAccess.file_exists(spath):
		_fail("scene.json not found: " + spath)
		return false
	var v = _read_json(vpath)
	if not (v is Dictionary):
		_fail("video.json is not valid JSON: " + vpath)
		return false
	var s = _read_json(spath)
	if not (s is Dictionary):
		_fail("scene.json is not valid JSON: " + spath)
		return false
	video = v
	scene_data = s
	var fmt = video.get("format", {})
	if not (fmt is Dictionary):
		fmt = {}
	fmt_w = int(_num(fmt.get("width"), 1080))
	fmt_h = int(_num(fmt.get("height"), 1920))
	fps = maxf(1.0, _num(fmt.get("fps"), 30.0))
	duration = _num(video.get("duration"), 0.0)
	var sh = video.get("shots", [])
	shots = sh if sh is Array else []
	var ob = scene_data.get("objects", [])
	objects = ob if ob is Array else []
	return true


func _setup_window() -> void:
	if fmt_w != 1080 or fmt_h != 1920:
		var win := get_window()
		win.content_scale_size = Vector2i(fmt_w, fmt_h)
		win.size = Vector2i(fmt_w, fmt_h)


# =====================================================================
#  VALUE HELPERS
# =====================================================================
func _num(v, def: float) -> float:
	if v is float or v is int:
		return float(v)
	if v is bool:
		return 1.0 if v else 0.0
	return def


func _vec3(v, def: Vector3) -> Vector3:
	if v is Array and (v as Array).size() >= 3:
		var a: Array = v
		return Vector3(_num(a[0], def.x), _num(a[1], def.y), _num(a[2], def.z))
	return def


func _color(v, def: Color) -> Color:
	if v is Color:
		return v
	if v is String:
		var s := (v as String).strip_edges()
		if s.begins_with("#"):
			s = s.substr(1)
		if s.length() == 6 or s.length() == 8:
			return Color.html(s)
		if s.length() == 3:
			return Color.html(s + "f")
	return def


func _ease(name: String, u: float) -> float:
	match name:
		"in":
			return u * u
		"out":
			return 1.0 - (1.0 - u) * (1.0 - u)
		"inout":
			return u * u * (3.0 - 2.0 * u)
		"hold":
			return 0.0
		_:
			return u


# =====================================================================
#  ENVIRONMENT, CAMERA, LIGHTS
# =====================================================================
func _build_environment() -> void:
	cam = Camera3D.new()
	cam.name = "Camera"
	cam.keep_aspect = Camera3D.KEEP_HEIGHT
	cam.near = 0.05
	cam.far = 600.0
	cam.current = true
	add_child(cam)

	env = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = _color(scene_data.get("background", "#0b1020"), Color("#0b1020"))
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	var amb = scene_data.get("ambient", {})
	if not (amb is Dictionary):
		amb = {}
	env.ambient_light_color = _color(amb.get("color", "#ffffff"), Color.WHITE)
	env.ambient_light_energy = _num(amb.get("energy"), 0.6)
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	if compat:
		# Low-spec path: no MSAA (the render wrapper switches to gl_compatibility).
		get_viewport().msaa_3d = Viewport.MSAA_DISABLED

	var lights = scene_data.get("lights", [])
	if lights is Array:
		for ld in lights:
			if ld is Dictionary:
				_add_light(ld)


func _add_light(ld: Dictionary) -> void:
	var kind := String(ld.get("type", "directional"))
	var col := _color(ld.get("color", "#ffffff"), Color.WHITE)
	var energy := _num(ld.get("energy"), 1.0)
	var rot := _vec3(ld.get("rot", [0, 0, 0]), Vector3.ZERO)
	var pos := _vec3(ld.get("pos", [0, 0, 0]), Vector3.ZERO)
	var shadow := false
	var light: Light3D = null
	match kind:
		"directional":
			var l := DirectionalLight3D.new()
			l.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
			l.directional_shadow_max_distance = 100.0
			l.shadow_bias = 0.05
			l.shadow_normal_bias = 1.5
			light = l
			shadow = true
		"point":
			var l := OmniLight3D.new()
			l.omni_range = _num(ld.get("distance"), 10.0)
			l.omni_attenuation = _num(ld.get("decay"), 1.0)
			light = l
		"spot":
			var l := SpotLight3D.new()
			l.spot_range = _num(ld.get("distance"), 10.0)
			l.spot_angle = _num(ld.get("angle"), 30.0)
			l.spot_attenuation = _num(ld.get("decay"), 1.0)
			light = l
		_:
			push_warning("EVW: unknown light type '%s' ignored" % kind)
			return
	light.light_color = col
	light.light_energy = energy
	light.rotation_degrees = rot
	light.position = pos
	light.shadow_enabled = shadow and not compat
	add_child(light)


func _build_camera() -> void:
	var c = scene_data.get("camera", {})
	if not (c is Dictionary):
		c = {}
	cam_fov = _num(c.get("fov"), 45.0)
	cam_keys.clear()
	var ks = c.get("keys", [])
	if ks is Array:
		for k in ks:
			if k is Dictionary:
				cam_keys.append(k)
	cam_keys.sort_custom(func(a, b): return _num(a.get("t"), 0.0) < _num(b.get("t"), 0.0))


# =====================================================================
#  OBJECTS
# =====================================================================
func _build_objects() -> void:
	for od in objects:
		if not (od is Dictionary):
			continue
		var id := String(od.get("id", ""))
		var shape := String(od.get("shape", "box"))
		var size := _vec3(od.get("size", [1, 1, 1]), Vector3.ONE)
		var node := Node3D.new()
		node.name = id
		var parent_id := String(od.get("parent", ""))
		if parent_id != "" and obj_nodes.has(parent_id):
			(obj_nodes[parent_id] as Node3D).add_child(node)
		else:
			if parent_id != "":
				push_warning("EVW: parent '%s' of '%s' not found" % [parent_id, id])
			add_child(node)
		obj_nodes[id] = node
		obj_state[id] = {
			"pos": _vec3(od.get("pos", [0, 0, 0]), Vector3.ZERO),
			"rot": _vec3(od.get("rot", [0, 0, 0]), Vector3.ZERO),
			"scale": _vec3(od.get("scale", [1, 1, 1]), Vector3.ONE),
			"color": _color(od.get("color", "#cccccc"), Color("#cccccc")),
			"emissive": _num(od.get("emissive"), 0.0),
			"visible": bool(od.get("visible", true)),
		}
		obj_mats[id] = null
		if shape == "group":
			continue
		if shape == "glb":
			var tris := _add_glb(node, od, size)
			if tris < 0:
				return
			total_tris += tris
			continue
		var seg := clampi(int(_num(od.get("segments"), 8.0)), 5, 12)
		var fb = FlatMesh.build(shape, size, seg)
		if fb == null:
			push_warning("EVW: unknown shape '%s' on object '%s'" % [shape, id])
			continue
		if fb.tris() <= 0:
			continue
		var mi := MeshInstance3D.new()
		mi.name = "mesh"
		mi.mesh = fb.to_mesh()
		var st: Dictionary = obj_state[id]
		var mat := _make_material(st["color"], st["emissive"])
		mi.material_override = mat
		if not bool(od.get("cast_shadow", true)):
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		node.add_child(mi)
		obj_mats[id] = mat
		total_tris += fb.tris()


func _make_material(col: Color, emissive: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.roughness = 0.9
	m.metallic = 0.0
	m.metallic_specular = 0.2
	_set_material(m, col, emissive)
	return m


# `emissive` is the self-lit fraction of the colour: albedo is scaled by (1 - e) so lighting
# only acts on the unlit part, and the colour is emitted at energy e.
func _set_material(m: StandardMaterial3D, col: Color, emissive: float) -> void:
	var em := maxf(emissive, 0.0)
	var k := 1.0 - clampf(em, 0.0, 1.0)
	m.albedo_color = Color(col.r * k, col.g * k, col.b * k, 1.0)
	m.emission_enabled = em > 0.0
	m.emission = Color(col.r, col.g, col.b)
	m.emission_energy_multiplier = em


func _resolve_glb(src: String) -> String:
	if src == "":
		return ""
	if src.is_absolute_path() or src.begins_with("/") or (src.length() > 1 and src[1] == ":"):
		return src if FileAccess.file_exists(src) else ""
	var a := project_dir.path_join(src)
	if FileAccess.file_exists(a):
		return a
	var b := project_dir.path_join("assets").path_join(src)
	if FileAccess.file_exists(b):
		return b
	return ""


# Loads a glb, scales it uniformly to fit inside `size` (proportions kept) and centres its
# bounding box on the object origin. Returns the triangle count, or -1 on failure.
func _add_glb(parent: Node3D, od: Dictionary, size: Vector3) -> int:
	var id := String(od.get("id", "?"))
	var src := String(od.get("src", ""))
	if src == "":
		_fail("glb object '%s' has no src" % id)
		return -1
	var path := _resolve_glb(src)
	if path == "":
		_fail("glb src not found for '%s': %s" % [id, src])
		return -1
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_file(path, state)
	if err != OK:
		_fail("glb load failed (%d) for '%s': %s" % [err, id, path])
		return -1
	var model = doc.generate_scene(state)
	if model == null or not (model is Node3D):
		_fail("glb generate_scene failed for '%s': %s" % [id, path])
		return -1
	var fit := Node3D.new()
	fit.name = "glb"
	parent.add_child(fit)
	fit.add_child(model as Node3D)

	var mn := Vector3(1e30, 1e30, 1e30)
	var mx := Vector3(-1e30, -1e30, -1e30)
	var tris := 0
	var found_any := false
	var stack: Array = [[model, Transform3D.IDENTITY]]
	while stack.size() > 0:
		var item: Array = stack.pop_back()
		var n: Node = item[0]
		var xf: Transform3D = item[1]
		if n is Node3D:
			xf = xf * (n as Node3D).transform
		if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
			var mesh: Mesh = (n as MeshInstance3D).mesh
			for si in range(mesh.get_surface_count()):
				var arr = mesh.surface_get_arrays(si)
				var vv = arr[Mesh.ARRAY_VERTEX]
				if vv != null:
					for v in (vv as PackedVector3Array):
						var p: Vector3 = xf * v
						mn = mn.min(p)
						mx = mx.max(p)
						found_any = true
				var idx = arr[Mesh.ARRAY_INDEX]
				if idx != null and (idx as PackedInt32Array).size() > 0:
					tris += int((idx as PackedInt32Array).size() / 3)
				elif vv != null:
					tris += int((vv as PackedVector3Array).size() / 3)
		for c in n.get_children():
			stack.append([c, xf])
	if not found_any:
		print("GLB %s: tris=0 (no mesh)" % id)
		return 0
	var bsize := mx - mn
	var bcenter := (mn + mx) * 0.5
	var s := -1.0
	for axis in range(3):
		var b: float = bsize[axis]
		var target: float = size[axis]
		if b > 1e-9 and target > 0.0:
			var k: float = target / b
			if s < 0.0 or k < s:
				s = k
	if s <= 0.0:
		s = 1.0
	fit.scale = Vector3(s, s, s)
	fit.position = -bcenter * s
	print("GLB %s: tris=%d bbox=%.3f x %.3f x %.3f scale=%.4f" % [id, tris, bsize.x, bsize.y, bsize.z, s])
	return tris


# =====================================================================
#  TRACKS
# =====================================================================
func _compile_tracks() -> void:
	tracks_by_target.clear()
	var tr = scene_data.get("tracks", [])
	if not (tr is Array):
		return
	for td in tr:
		if not (td is Dictionary):
			continue
		var target := String(td.get("target", ""))
		var prop := String(td.get("prop", ""))
		if not obj_state.has(target):
			push_warning("EVW: track target '%s' not found" % target)
			continue
		if not (prop in TRACK_PROPS):
			push_warning("EVW: track prop '%s' not supported" % prop)
			continue
		var keys: Array = []
		var raw = td.get("keys", [])
		if raw is Array:
			for k in raw:
				if k is Dictionary:
					keys.append(k)
		if keys.is_empty():
			continue
		keys.sort_custom(func(a, b): return _num(a.get("t"), 0.0) < _num(b.get("t"), 0.0))
		if not tracks_by_target.has(target):
			tracks_by_target[target] = {}
		tracks_by_target[target][prop] = keys


func _interp(prop: String, a, b, e: float):
	match prop:
		"pos", "rot", "scale":
			return _vec3(a, Vector3.ZERO).lerp(_vec3(b, Vector3.ZERO), e)
		"color":
			var ca := _color(a, Color("#cccccc"))
			var cb := _color(b, Color("#cccccc"))
			return Color(lerpf(ca.r, cb.r, e), lerpf(ca.g, cb.g, e), lerpf(ca.b, cb.b, e), 1.0)
		"emissive":
			return lerpf(_num(a, 0.0), _num(b, 0.0), e)
		"visible":
			return (bool(a) if e < 1.0 else bool(b))
	return a


func _eval_track(keys: Array, prop: String, t: float, base):
	if prop == "visible":
		# `visible` is always a step: the value of the latest key with t_key <= t.
		var val = bool(keys[0].get("v", false))
		for k in keys:
			if _num(k.get("t"), 0.0) <= t:
				val = bool(k.get("v", false))
			else:
				break
		return val
	var n := keys.size()
	if t < _num(keys[0].get("t"), 0.0):
		var v0 = keys[0].get("v", base)
		return _interp(prop, v0, v0, 0.0)
	var last: Dictionary = keys[n - 1]
	if t >= _num(last.get("t"), 0.0):
		var vl = last.get("v", base)
		return _interp(prop, vl, vl, 0.0)
	for i in range(n - 1):
		var k0: Dictionary = keys[i]
		var k1: Dictionary = keys[i + 1]
		var t0 := _num(k0.get("t"), 0.0)
		var t1 := _num(k1.get("t"), 0.0)
		if t >= t0 and t < t1:
			var u := (t - t0) / (t1 - t0)
			# The ease belongs to the segment that starts at key i.
			var e := _ease(String(k0.get("ease", "linear")), u)
			return _interp(prop, k0.get("v", base), k1.get("v", base), e)
	return last.get("v", base)


func _eval_camera(t: float) -> Array:
	var def_pos := Vector3(0.0, 0.0, 5.0)
	var def_look := Vector3.ZERO
	var n := cam_keys.size()
	if n == 0:
		return [def_pos, def_look]
	if t <= _num(cam_keys[0].get("t"), 0.0):
		return [_vec3(cam_keys[0].get("pos", [0, 0, 0]), def_pos), _vec3(cam_keys[0].get("look", [0, 0, 0]), def_look)]
	var last: Dictionary = cam_keys[n - 1]
	if t >= _num(last.get("t"), 0.0):
		return [_vec3(last.get("pos", [0, 0, 0]), def_pos), _vec3(last.get("look", [0, 0, 0]), def_look)]
	for i in range(n - 1):
		var k0: Dictionary = cam_keys[i]
		var k1: Dictionary = cam_keys[i + 1]
		var t0 := _num(k0.get("t"), 0.0)
		var t1 := _num(k1.get("t"), 0.0)
		if t >= t0 and t < t1:
			var p0 := _vec3(k0.get("pos", [0, 0, 0]), def_pos)
			var l0 := _vec3(k0.get("look", [0, 0, 0]), def_look)
			if bool(k1.get("cut", false)):
				# The next key cuts: hold this key's pose until t reaches the cut key.
				return [p0, l0]
			var p1 := _vec3(k1.get("pos", [0, 0, 0]), def_pos)
			var l1 := _vec3(k1.get("look", [0, 0, 0]), def_look)
			var u := (t - t0) / (t1 - t0)
			var e := _ease(String(k0.get("ease", "linear")), u)
			return [p0.lerp(p1, e), l0.lerp(l1, e)]
	return [_vec3(last.get("pos", [0, 0, 0]), def_pos), _vec3(last.get("look", [0, 0, 0]), def_look)]


# =====================================================================
#  UI: CAPTIONS + LABELS
# =====================================================================
func _build_ui() -> void:
	strip_h = STRIP_H_AT_1920 * float(fmt_h) / 1920.0
	font = FontFile.new()
	var err := font.load_dynamic_font("res://fonts/Lato-Regular.ttf")
	if err != OK:
		_fail("failed to load font res://fonts/Lato-Regular.ttf (%d)" % err)

	var cl := CanvasLayer.new()
	cl.layer = 1
	add_child(cl)

	labels_ctl = LabelLayer.new()
	labels_ctl.font = font
	labels_ctl.position = Vector2.ZERO
	labels_ctl.size = Vector2(fmt_w, fmt_h)
	labels_ctl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cl.add_child(labels_ctl)

	var strip := ColorRect.new()
	strip.position = Vector2.ZERO
	strip.size = Vector2(fmt_w, strip_h)
	strip.color = COL_STRIP
	strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cl.add_child(strip)

	var line_h := maxf(3.0, 3.0 * float(fmt_h) / 1920.0)
	var line := ColorRect.new()
	line.position = Vector2(0.0, strip_h - line_h)
	line.size = Vector2(fmt_w, line_h)
	line.color = COL_STRIP_LINE
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cl.add_child(line)

	caption_ctl = CaptionLayer.new()
	caption_ctl.font = font
	caption_ctl.position = Vector2.ZERO
	caption_ctl.size = Vector2(fmt_w, strip_h)
	caption_ctl.strip_h = strip_h
	caption_ctl.base_size = int(round(CAPTION_FONT_AT_1920 * float(fmt_h) / 1920.0))
	caption_ctl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cl.add_child(caption_ctl)


func _parse_labels() -> void:
	labels.clear()
	var raw = scene_data.get("labels", [])
	if not (raw is Array):
		return
	for ld in raw:
		if not (ld is Dictionary):
			continue
		var lab := {
			"t0": _num(ld.get("t0"), 0.0),
			"t1": _num(ld.get("t1"), 0.0),
			"text": String(ld.get("text", "")),
			"anchor": String(ld.get("anchor", "")),
			"offset": _vec3(ld.get("offset", [0, 0, 0]), Vector3.ZERO),
			"screen": null,
		}
		var sc = ld.get("screen")
		if sc is Array and (sc as Array).size() >= 2:
			lab["screen"] = Vector2(_num((sc as Array)[0], 0.0) * float(fmt_w), _num((sc as Array)[1], 0.0) * float(fmt_h))
		labels.append(lab)


func _wrap_words(words: PackedStringArray, width: int) -> Array:
	var lines: Array = []
	var cur := ""
	for wd in words:
		if cur == "":
			cur = wd
		elif cur.length() + 1 + wd.length() <= width:
			cur += " " + wd
		else:
			lines.append(cur)
			cur = wd
	if cur != "":
		lines.append(cur)
	return lines


# Wraps narration into the fewest lines at <= CAPTION_MAX_CHARS, balancing line lengths,
# then groups the lines into chunks of at most CAPTION_MAX_LINES lines.
func _wrap_caption(text: String) -> Array:
	var words := text.split(" ", false)
	if words.is_empty():
		return []
	var min_count := _wrap_words(words, CAPTION_MAX_CHARS).size()
	var width := CAPTION_MAX_CHARS
	for w in range(CAPTION_MAX_CHARS - 1, 0, -1):
		if _wrap_words(words, w).size() <= min_count:
			width = w
		else:
			break
	var lines := _wrap_words(words, width)
	var chunks: Array = []
	var i := 0
	while i < lines.size():
		var c: Array = []
		while i < lines.size() and c.size() < CAPTION_MAX_LINES:
			c.append(lines[i])
			i += 1
		chunks.append(c)
	return chunks


func _build_captions() -> void:
	caption_entries.clear()
	var sub_path := project_dir.path_join("build").path_join("subtitles.json")
	var subs = null
	if FileAccess.file_exists(sub_path):
		subs = _read_json(sub_path)
	if subs is Array:
		for e in subs:
			if not (e is Dictionary):
				continue
			var lines: Array = []
			var raw = e.get("lines", [])
			if raw is Array:
				for ln in raw:
					var s := String(ln).strip_edges()
					if s != "":
						lines.append(s)
					if lines.size() >= CAPTION_MAX_LINES:
						break
			if lines.is_empty():
				continue
			caption_entries.append({"start": _num(e.get("start"), 0.0), "end": _num(e.get("end"), 0.0), "lines": lines})
		return
	if FileAccess.file_exists(sub_path):
		push_warning("EVW: build/subtitles.json is not a JSON array; falling back to narration")
	# Fallback: spread each shot's narration evenly across the shot.
	for sh in shots:
		if not (sh is Dictionary):
			continue
		var t0 := _num(sh.get("start"), 0.0)
		var t1 := _num(sh.get("end"), 0.0)
		var nar := String(sh.get("narration", ""))
		var tag_rx := RegEx.new()
		tag_rx.compile("\\[[^\\]]*\\]")
		nar = tag_rx.sub(nar, " ", true)
		nar = " ".join(nar.split(" ", false)).strip_edges()
		if nar == "" or t1 <= t0:
			continue
		var chunks := _wrap_caption(nar)
		var n: int = chunks.size()
		for i in range(n):
			caption_entries.append({
				"start": t0 + (t1 - t0) * float(i) / float(n),
				"end": t0 + (t1 - t0) * float(i + 1) / float(n),
				"lines": chunks[i],
			})


# =====================================================================
#  PER-FRAME UPDATE (pure function of t)
# =====================================================================
func _apply_time(t: float) -> void:
	for id in obj_state.keys():
		var base: Dictionary = obj_state[id]
		var pos: Vector3 = base["pos"]
		var rot: Vector3 = base["rot"]
		var scl: Vector3 = base["scale"]
		var col: Color = base["color"]
		var em: float = base["emissive"]
		var vis: bool = base["visible"]
		if tracks_by_target.has(id):
			var by_prop: Dictionary = tracks_by_target[id]
			if by_prop.has("pos"):
				pos = _eval_track(by_prop["pos"], "pos", t, pos)
			if by_prop.has("rot"):
				rot = _eval_track(by_prop["rot"], "rot", t, rot)
			if by_prop.has("scale"):
				scl = _eval_track(by_prop["scale"], "scale", t, scl)
			if by_prop.has("color"):
				col = _eval_track(by_prop["color"], "color", t, col)
			if by_prop.has("emissive"):
				em = _eval_track(by_prop["emissive"], "emissive", t, em)
			if by_prop.has("visible"):
				vis = _eval_track(by_prop["visible"], "visible", t, vis)
		var node: Node3D = obj_nodes[id]
		node.position = pos
		node.rotation_degrees = rot
		node.scale = scl
		node.visible = vis
		var mat: StandardMaterial3D = obj_mats.get(id)
		if mat != null:
			_set_material(mat, col, em)
	_apply_camera(t)
	_update_ui(t)


func _apply_camera(t: float) -> void:
	var v := _eval_camera(t)
	var pos: Vector3 = v[0]
	var look: Vector3 = v[1]
	var dir := look - pos
	if dir.length_squared() < 1e-12:
		dir = Vector3(0.0, 0.0, -1.0)
	var up := Vector3.UP
	if absf(dir.normalized().dot(up)) > 0.9999:
		up = Vector3(0.0, 0.0, 1.0)
	cam.fov = cam_fov
	cam.look_at_from_position(pos, look, up)


func _update_ui(t: float) -> void:
	var items: Array = []
	var label_px := int(round(LABEL_FONT_AT_1920 * float(fmt_h) / 1920.0))
	for lab in labels:
		var t0: float = lab["t0"]
		var t1: float = lab["t1"]
		if t < t0 or t >= t1:
			continue
		var a := clampf((t - t0) / LABEL_FADE, 0.0, 1.0) * clampf((t1 - t) / LABEL_FADE, 0.0, 1.0)
		if a <= 0.002:
			continue
		var p := Vector2.ZERO
		var ok := false
		if lab["screen"] != null:
			p = lab["screen"]
			ok = true
		elif String(lab["anchor"]) != "" and obj_nodes.has(lab["anchor"]):
			var node: Node3D = obj_nodes[lab["anchor"]]
			var wp: Vector3 = node.global_position + (lab["offset"] as Vector3)
			if not cam.is_position_behind(wp):
				p = cam.unproject_position(wp)
				ok = true
		if ok:
			items.append({"pos": p, "text": lab["text"], "alpha": a, "size": label_px})
	labels_ctl.items = items
	labels_ctl.queue_redraw()

	var lines := PackedStringArray()
	for e in caption_entries:
		if t >= float(e["start"]) and t < float(e["end"]):
			lines = PackedStringArray(e["lines"])
			break
	if lines != caption_ctl.lines:
		caption_ctl.lines = lines
		caption_ctl.queue_redraw()
