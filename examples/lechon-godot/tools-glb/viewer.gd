extends Node3D
# Still viewer for models/characters/mang_ben_v1.glb.
# Loads the exported GLB at runtime with GLTFDocument (so it also proves Godot
# can re-import the file), applies the shared light rig (same numbers as
# tools/three-check/src/sheet.js), shows one face_* node and saves a PNG.
#
#   godot --path tools/godot-char res://scenes/viewer.tscn --resolution 900x1200 -- --out=/abs/front.png
# Optional args after "--":
#   --glb=/abs/mang_ben_v1.glb  --face=face_neutral  --az=0  --dist=4.41  --fov=28  --ty=0.90  --w=900 --h=1200

const BG := Color(0.1372549, 0.15686275, 0.2)   # #232833, same as sheet.js
const TARGET_Y := 0.90

# Shared rig (Godot energies; three.js uses energy * PI)
const RIG_AMBIENT := {"color": Color(1.0, 1.0, 1.0), "energy": 0.40}
const RIG_LIGHTS := [
	{"color": Color(1.0, 0.97, 0.93), "energy": 0.62, "offset": Vector3(-1.6, 2.6, 3.2)},   # key
	{"color": Color(0.82, 0.88, 1.0), "energy": 0.20, "offset": Vector3(2.4, 0.9, 2.2)},    # fill
	{"color": Color(0.90, 0.94, 1.0), "energy": 0.32, "offset": Vector3(0.5, 1.5, -3.0)},   # rim
]

var face_nodes := {}


func _parse_args() -> Dictionary:
	var out := {}
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--"):
			var kv := a.substr(2).split("=", true, 1)
			out[kv[0]] = kv[1] if kv.size() > 1 else "1"
	return out


func _ready() -> void:
	var args := _parse_args()
	var proj_dir := ProjectSettings.globalize_path("res://").simplify_path()
	var glb_path: String = args.get("glb", proj_dir.path_join("../../models/characters/mang_ben_v1.glb").simplify_path())
	var face: String = args.get("face", "face_neutral")
	var az := deg_to_rad(float(args.get("az", "0")))
	var dist := float(args.get("dist", "4.41"))
	var fov := float(args.get("fov", "28"))
	var ty := float(args.get("ty", str(TARGET_Y)))
	var w := int(args.get("w", "900"))
	var h := int(args.get("h", "1200"))
	var out_path: String = args.get("out", proj_dir.path_join("out/view.png"))


	# ---- environment
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = BG
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = RIG_AMBIENT["color"]
	env.ambient_light_energy = RIG_AMBIENT["energy"]
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.tonemap_exposure = 1.0
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	# ---- lights (direction set with Basis.looking_at: -Z travels along `travel`)
	var target := Vector3(0.0, ty, 0.0)
	for l in RIG_LIGHTS:
		var dl := DirectionalLight3D.new()
		dl.light_color = l["color"]
		dl.light_energy = l["energy"]
		dl.shadow_enabled = false
		dl.light_specular = 1.0
		var travel: Vector3 = (-(l["offset"] as Vector3)).normalized()
		dl.basis = Basis.looking_at(travel, Vector3.UP)
		add_child(dl)

	# ---- camera
	var cam := Camera3D.new()
	cam.fov = fov
	cam.near = 0.05
	cam.far = 60.0
	cam.keep_aspect = Camera3D.KEEP_HEIGHT
	add_child(cam)
	cam.position = target + Vector3(dist * sin(az), 0.0, dist * cos(az))
	cam.look_at(target, Vector3.UP)
	cam.current = true

	# ---- model: re-load the exported GLB
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_file(glb_path, state)
	if err != OK:
		push_error("GLB load failed (%d): %s" % [err, glb_path])
		get_tree().quit(1)
		return
	var model: Node = doc.generate_scene(state)
	add_child(model)
	var stack: Array = [model]
	var mesh_count := 0
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		for c in n.get_children():
			stack.append(c)
		if n is MeshInstance3D:
			mesh_count += 1
			(n as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if n.name in ["face_neutral", "face_happy", "face_surprised", "face_worried"]:
			face_nodes[String(n.name)] = n
		if n is Node3D:
			(n as Node3D).visible = (n.name == face) if String(n.name).begins_with("face_") else true
	print("VIEWER loaded %s: meshes=%d faces=%s showing=%s" % [glb_path.get_file(), mesh_count, str(face_nodes.keys()), face])

	# ---- resize after the window exists, then let the renderer draw a few frames
	await get_tree().process_frame
	if DisplayServer.get_name() != "headless" and get_window().size != Vector2i(w, h):
		get_window().size = Vector2i(w, h)
	for i in range(4):
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	DirAccess.make_dir_recursive_absolute(out_path.get_base_dir())
	var serr := img.save_png(out_path)
	print("VIEWER saved %s (%dx%d) err=%d" % [out_path, img.get_width(), img.get_height(), serr])
	get_tree().quit(0 if serr == OK else 1)
