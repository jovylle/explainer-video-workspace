extends RefCounted
# Mang Ben v1 - procedural faceted character, 1.80 m tall, facing +Z.
#
# Named jointed parts (MeshInstance3D nodes placed at their pivots):
#   pelvis > abdomen > chest > neck > head
#   chest > upper_arm_L/R > forearm_L/R > hand_L/R
#   pelvis > thigh_L/R > shin_L/R > foot_L/R
#   head > hair (same mesh as head), ear_L, ear_R, nose, face_* (4 expressions)
# The character's right side is -X (viewer's left when seen from the front).
# forearm_R carries hand_R as its child, so the pair can be hidden, removed or
# re-parented as one subtree.

const CM = preload("res://scripts/char_mesh.gd")
const FACE = preload("res://scripts/char_face.gd")
const ProcMesh = preload("res://scripts/proc_mesh.gd")

const HEIGHT := 1.8

const PALETTE := {
	"skin": "#D9A27E",
	"skin_warm": "#CC9070",
	"tank_top": "#F3F0E7",
	"shorts": "#2E5FA3",
	"hair": "#1A1411",
	"face_ink": "#2A1A12",
	"teeth": "#F6F1E4",
	"mouth_accent": "#C4553F",
	"sandal": "#5A3E2A",
	"sole": "#2C1F17",
}

# ---- head shape (coordinates are head-node local; head pivot = world y 1.525)
const HEAD_C := Vector3(0.0, 0.115, 0.004)
const HEAD_RX := 0.131
const HEAD_RY := 0.142
const HEAD_RZ := 0.139
const HEAD_LATS := [-72.0, -54.0, -36.0, -18.0, 0.0, 18.0, 36.0, 54.0, 72.0]
const HEAD_SIDES := 12

const ARM_TILT_DEG := 7.0
const FOOT_TOE_OUT_DEG := 8.0

# ---- chest profile shared by the mesh and the strap sweep
const CHEST_ROWS := [
	[-0.014, 0.166, 0.110, 0.0, 0.0],
	[0.000, 0.172, 0.113, 0.0, 0.0],
	[0.062, 0.196, 0.131, 0.0, 0.004],
	[0.128, 0.208, 0.136, 0.0, 0.004],
	[0.190, 0.206, 0.124, 0.0, 0.0],
	[0.236, 0.188, 0.106, 0.0, -0.002],
	[0.262, 0.170, 0.096, 0.0, -0.003],
]
const YOKE_ROWS := [
	[0.256, 0.168, 0.094, 0.0, -0.003],
	[0.287, 0.110, 0.078, 0.0, -0.004],
	[0.304, 0.066, 0.062, 0.0, -0.004],
]


static func make_materials() -> Dictionary:
	var m := {}
	for k in ["skin", "skin_warm", "tank_top", "shorts", "hair", "sandal", "sole"]:
		var mat := StandardMaterial3D.new()
		mat.resource_name = k
		mat.albedo_color = Color(PALETTE[k])
		mat.roughness = 0.95
		mat.metallic = 0.0
		mat.cull_mode = BaseMaterial3D.CULL_BACK
		m[k] = mat
	for k in ["face_ink", "teeth", "mouth_accent"]:
		var mat := StandardMaterial3D.new()
		mat.resource_name = k
		mat.albedo_color = Color(PALETTE[k])
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.cull_mode = BaseMaterial3D.CULL_BACK
		m[k] = mat
	return m


# ---------------------------------------------------------------------------
# Head profile helpers
# ---------------------------------------------------------------------------

static func _head_y(lat_deg: float) -> float:
	# relative to the head centre; lower rings are compressed for a shorter chin
	var y := HEAD_RY * sin(deg_to_rad(lat_deg))
	if lat_deg < -36.0:
		y = -0.5 * HEAD_RY + (y + 0.5 * HEAD_RY) * 0.78
	return y


static func _head_k(lat_deg: float) -> float:
	# jaw taper
	if lat_deg >= 0.0:
		return 1.0
	return 1.0 - 0.30 * pow(sin(deg_to_rad(-lat_deg)), 1.6)


static func _head_oz(lat_deg: float) -> float:
	# chin pushed slightly forward relative to the head centre
	return 0.010 * clampf((-lat_deg - 8.0) / 55.0, 0.0, 1.0)


# Returns absolute head-local [y, rx, rz, oz] for a latitude, optionally scaled
# about the head centre and inflated by `extra` (used for the hair shell).
static func _head_ring(lat_deg: float, sx: float, sy: float, sz: float, extra: float) -> Array:
	var c := cos(deg_to_rad(lat_deg))
	var k := _head_k(lat_deg)
	return [
		HEAD_C.y + _head_y(lat_deg) * sy + extra,
		HEAD_RX * c * k * sx + extra,
		HEAD_RZ * c * k * sz + extra,
		HEAD_C.z + _head_oz(lat_deg) * sz,
	]


static func head_verts() -> PackedVector3Array:
	var rows := []
	for lat in HEAD_LATS:
		rows.append(_head_ring(lat, 1.0, 1.0, 1.0, 0.0))
	var bp := Vector3(0.0, HEAD_C.y + _head_y(-90.0), HEAD_C.z + _head_oz(-90.0))
	var tp := Vector3(0.0, HEAD_C.y + _head_y(90.0), HEAD_C.z + _head_oz(90.0))
	var out := PackedVector3Array()
	CM.lat_long(rows, HEAD_SIDES, 0.5, bp, tp, out)
	return out


static func hair_verts() -> PackedVector3Array:
	# Faceted hair helmet: one shell that hugs the skull from the crown down to a
	# per-column hairline (high over the forehead, low at the temples and nape).
	# Column k sits at ang = (k + 0.5) * 30 deg; k = 2, 3 are the front facet.
	var out := PackedVector3Array()
	var hairline := [12.0, 34.0, 38.0, 38.0, 34.0, 12.0, -14.0, -24.0, -26.0, -26.0, -24.0, -14.0]
	var ts := [-0.16, 0.0, 0.3, 0.6, 0.85]
	var secs := []
	for t in ts:
		var pts := PackedVector3Array()
		for k in range(HEAD_SIDES):
			var ang := (float(k) + 0.5) / float(HEAD_SIDES) * TAU
			var lat: float = lerpf(hairline[k], 90.0, maxf(t, 0.0))
			var p: Vector3
			if t < 0.0:
				# inner rim tucked into the skull so the hairline edge has thickness
				var r_in := _head_ring(lat - 3.0, 0.975, 0.975, 0.975, -0.007)
				p = Vector3(cos(ang) * r_in[1], r_in[0], r_in[3] + sin(ang) * r_in[2])
			else:
				var r := _head_ring(lat, 1.055, 1.068, 1.055, 0.0082)
				p = Vector3(cos(ang) * r[1], r[0], r[3] + sin(ang) * r[2])
			pts.append(p)
		secs.append(pts)
	for sidx in range(secs.size() - 1):
		var ra: PackedVector3Array = secs[sidx]
		var rb: PackedVector3Array = secs[sidx + 1]
		for i in range(HEAD_SIDES):
			var j := (i + 1) % HEAD_SIDES
			out.append(ra[i]); out.append(ra[j]); out.append(rb[i])
			out.append(ra[j]); out.append(rb[j]); out.append(rb[i])
	# crown: fan from the top ring up to the pole (second triangle of each quad is degenerate and dropped)
	var top := Vector3(0.0, HEAD_C.y + HEAD_RY * 1.068 + 0.0082, HEAD_C.z + 0.011)
	var rl: PackedVector3Array = secs[secs.size() - 1]
	for i in range(HEAD_SIDES):
		var j := (i + 1) % HEAD_SIDES
		out.append(rl[i]); out.append(rl[j]); out.append(top)
	return out


static func ear_verts() -> PackedVector3Array:
	# left ear, built along +X; the right ear is mirror_x of this
	# sections: [x, rz, ry, oy, oz]
	var secs := []
	for p in [[-0.014, 0.020, 0.024, 0.0, 0.0], [0.006, 0.024, 0.036, 0.0, -0.002], [0.022, 0.022, 0.034, 0.002, -0.001], [0.029, 0.013, 0.020, 0.003, 0.0]]:
		secs.append(CM.ring_pts(Vector3(p[0], p[3], p[4]), Vector3.BACK, Vector3.UP, p[1], p[2], 6, 0.5))
	var out := PackedVector3Array()
	CM.hull(secs, out, true, true)
	return out


static func nose_verts() -> PackedVector3Array:
	# wedge in nose-node local coords (node sits at the head centre, y = HEAD_C.y)
	var b := Vector3(0.0, 0.036, 0.128)
	var wl := Vector3(0.024, -0.018, 0.120)
	var wr := Vector3(-0.024, -0.018, 0.120)
	var bl := Vector3(0.019, -0.032, 0.110)
	var br := Vector3(-0.019, -0.032, 0.110)
	var tip := Vector3(0.0, -0.024, 0.166)
	var out := PackedVector3Array()
	for tri in [[b, wl, tip], [b, tip, wr], [wl, bl, tip], [wr, tip, br]]:
		out.append(tri[0]); out.append(tri[1]); out.append(tri[2])
	return out


# ---------------------------------------------------------------------------
# Body part geometry (local to each part's pivot)
# ---------------------------------------------------------------------------

static func pelvis_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.vloft([
		[-0.150, 0.150, 0.100, 0.0, 0.004],
		[-0.105, 0.176, 0.116, 0.0, 0.002],
		[-0.020, 0.184, 0.120, 0.0, 0.0],
		[0.040, 0.180, 0.116, 0.0, 0.0],
		[0.062, 0.172, 0.110, 0.0, 0.0],
	], 8, 0.5, out)
	return out


static func abdomen_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.vloft([
		[0.000, 0.184, 0.122, 0.0, 0.002],
		[0.040, 0.182, 0.130, 0.0, 0.008],
		[0.115, 0.176, 0.126, 0.0, 0.004],
		[0.190, 0.172, 0.114, 0.0, 0.0],
	], 8, 0.5, out)
	return out


static func chest_tank_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.vloft(CHEST_ROWS, 8, 0.5, out, false, false)
	return out


static func chest_yoke_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.vloft(YOKE_ROWS, 8, 0.5, out, false, true)
	return out


static func _oct_front_z(rx: float, rz: float, x: float) -> float:
	var ax := absf(x)
	var s1 := 0.3826834
	var c1 := 0.9238795
	if ax <= rx * s1:
		return rz * c1
	var t := clampf((ax - rx * s1) / maxf(rx * (c1 - s1), 1e-5), 0.0, 1.0)
	return lerpf(rz * c1, rz * s1, t)


static func strap_verts(x_s: float) -> PackedVector3Array:
	# White tank-top strap at x = +-x_s, swept front-to-back over the shoulder.
	# Path points are (z, y) on the chest hull at x = 0.085: down the outer
	# front facet, across the flat shoulder top, then down the back. The two
	# lower ends sit on the tank body, so their caps are white-on-white.
	var path := [
		Vector2(0.0885, 0.228), Vector2(0.0885, 0.236), Vector2(0.0745, 0.262),
		Vector2(0.0377, 0.288), Vector2(0.0233, 0.2945), Vector2(-0.029, 0.2945),
		Vector2(-0.0457, 0.288), Vector2(-0.0805, 0.262), Vector2(-0.0925, 0.236), Vector2(-0.0925, 0.228),
	]
	var centers: Array = []
	var normals: Array = []
	var n := path.size()
	for i in range(n):
		var t: Vector2
		if i <= 1:
			t = path[2] - path[0]
		elif i >= n - 2:
			t = path[n - 1] - path[n - 3]
		else:
			t = path[i + 1] - path[i - 1]
		t = t.normalized()
		var nr := Vector2(t.y, -t.x)   # left of travel = outward
		var p: Vector2 = path[i] + nr * 0.002
		centers.append(Vector3(x_s, p.y, p.x))
		normals.append(Vector3(0.0, nr.y, nr.x))
	# thin band (half thickness 5.5 mm) that hugs the shoulder; both ends are
	# buried inside the torso so no cap ledge shows on the tank front or back
	centers[0] = (centers[0] as Vector3) - (normals[0] as Vector3) * 0.013
	centers[n - 1] = (centers[n - 1] as Vector3) - (normals[n - 1] as Vector3) * 0.013
	var out := PackedVector3Array()
	CM.sweep_rect(centers, normals, 0.023, 0.0055, out)
	return out


static func neck_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.vloft([
		[-0.060, 0.062, 0.060, 0.0, -0.004],
		[-0.020, 0.057, 0.056, 0.0, -0.002],
		[0.030, 0.053, 0.053, 0.0, 0.0],
		[0.085, 0.055, 0.055, 0.0, 0.004],
	], 8, 0.5, out)
	return out


static func upper_arm_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[0.036, 0.030, 0.031, 0.0, 0.0],
		[0.010, 0.056, 0.058, 0.0, 0.0],
		[-0.050, 0.066, 0.068, 0.0, 0.0],
		[-0.160, 0.056, 0.058, 0.0, 0.0],
		[-0.290, 0.046, 0.048, 0.0, 0.0],
	], 6, 0.0, out)
	return out


static func forearm_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[0.024, 0.043, 0.045, 0.0, 0.0],
		[-0.040, 0.059, 0.061, 0.0, 0.0],
		[-0.140, 0.051, 0.053, 0.0, 0.0],
		[-0.262, 0.039, 0.041, 0.0, 0.0],
	], 6, 0.0, out)
	return out


static func _box_rows(out: PackedVector3Array, rows: Array) -> void:
	# rows: [y, half_x, half_z, ox, oz]; 4-sided prism with axis-aligned faces
	var scaled := []
	for p in rows:
		scaled.append([p[0], p[1] * 1.4142136, p[2] * 1.4142136, p[3], p[4]])
	CM.dloft(scaled, 4, 0.5, out)


static func hand_verts() -> PackedVector3Array:
	# left hand: wrist pivot at origin, fingers along -Y, palm faces -X (inward),
	# thumb on the front (+Z) side.
	var out := PackedVector3Array()
	CM.dloft([
		[0.024, 0.020, 0.034, 0.0, 0.0],
		[-0.018, 0.026, 0.044, 0.0, 0.002],
		[-0.052, 0.026, 0.046, 0.0, 0.002],
		[-0.076, 0.022, 0.043, 0.0, 0.001],
	], 8, 0.5, out)
	# fingers: [z offset, length]
	for f in [[0.031, 0.062], [0.0105, 0.070], [-0.0105, 0.064], [-0.031, 0.052]]:
		var z: float = f[0]
		var l: float = f[1]
		_box_rows(out, [
			[-0.066, 0.0105, 0.0100, -0.001, z],
			[-0.066 - l * 0.55, 0.0100, 0.0096, -0.006, z],
			[-0.066 - l, 0.0078, 0.0080, -0.012, z],
		])
	# thumb
	_box_rows(out, [
		[-0.012, 0.0155, 0.0150, -0.004, 0.038],
		[-0.040, 0.0125, 0.0120, -0.011, 0.064],
		[-0.066, 0.0092, 0.0088, -0.016, 0.073],
	])
	return out


static func thigh_shorts_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[0.040, 0.070, 0.080, 0.0, 0.0],
		[-0.060, 0.088, 0.098, 0.0, 0.002],
		[-0.150, 0.090, 0.100, 0.0, 0.004],
		[-0.235, 0.086, 0.096, 0.0, 0.004],
	], 8, 0.5, out)
	return out


static func thigh_skin_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[-0.225, 0.066, 0.072, 0.0, 0.002],
		[-0.320, 0.064, 0.068, 0.0, 0.002],
		[-0.455, 0.055, 0.058, 0.0, 0.0],
	], 8, 0.5, out, false, true)
	return out


static func shin_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[0.026, 0.050, 0.052, 0.0, 0.0],
		[-0.020, 0.056, 0.060, 0.0, 0.004],
		[-0.120, 0.066, 0.072, 0.0, -0.006],
		[-0.260, 0.050, 0.054, 0.0, -0.002],
		[-0.425, 0.041, 0.044, 0.0, 0.0],
	], 6, 0.0, out)
	return out


static func foot_upper_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[0.034, 0.040, 0.050, 0.0, 0.010],
		[0.004, 0.056, 0.108, 0.0, 0.046],
		[-0.040, 0.060, 0.120, 0.0, 0.052],
		[-0.060, 0.060, 0.120, 0.0, 0.052],
	], 8, 0.5, out, true, false)
	return out


static func foot_sole_verts() -> PackedVector3Array:
	var out := PackedVector3Array()
	CM.dloft([
		[-0.058, 0.062, 0.122, 0.0, 0.052],
		[-0.075, 0.062, 0.122, 0.0, 0.052],
	], 8, 0.5, out, false, true)
	return out


# ---------------------------------------------------------------------------
# Node tree
# ---------------------------------------------------------------------------

static func _part(parent: Node3D, node_name: String, pos: Vector3, surfaces: Array, mats: Dictionary, rot_deg := Vector3.ZERO) -> MeshInstance3D:
	# surfaces: [[PackedVector3Array, palette_key], ...]
	var mesh := ArrayMesh.new()
	mesh.resource_name = node_name
	for s in surfaces:
		var verts: PackedVector3Array = s[0]
		if verts.size() > 0:
			CM.add_surface(mesh, verts, mats[s[1]])
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.mesh = mesh
	mi.position = pos
	mi.rotation_degrees = rot_deg
	parent.add_child(mi)
	return mi


static func build() -> Dictionary:
	var mats := make_materials()
	var root := Node3D.new()
	root.name = "MangBen"

	var meta := {}   # node name -> {"parent": String, "kind": "part"|"detail"|"face"}

	# ---- torso chain
	var pelvis := _part(root, "pelvis", Vector3(0.0, 0.985, 0.0), [[pelvis_verts(), "shorts"]], mats)
	meta["pelvis"] = {"parent": "MangBen", "kind": "part"}
	var abdomen := _part(pelvis, "abdomen", Vector3(0.0, 0.060, 0.0), [[abdomen_verts(), "tank_top"]], mats)
	meta["abdomen"] = {"parent": "pelvis", "kind": "part"}
	var chest := _part(abdomen, "chest", Vector3(0.0, 0.190, 0.0), [
		[chest_tank_verts(), "tank_top"],
		[chest_yoke_verts(), "skin"],
		[strap_verts(0.085), "tank_top"],
		[strap_verts(-0.085), "tank_top"],
	], mats)
	meta["chest"] = {"parent": "abdomen", "kind": "part"}
	var neck := _part(chest, "neck", Vector3(0.0, 0.262, 0.0), [[neck_verts(), "skin"]], mats)
	meta["neck"] = {"parent": "chest", "kind": "part"}

	# ---- head with hair, ears, nose and the four face expression nodes
	var hv := head_verts()
	var head := _part(neck, "head", Vector3(0.0, 0.028, 0.0), [[hv, "skin"], [hair_verts(), "hair"]], mats)
	meta["head"] = {"parent": "neck", "kind": "part"}
	var ear := ear_verts()
	_part(head, "ear_L", Vector3(0.126, 0.117, -0.006), [[ear, "skin_warm"]], mats)
	meta["ear_L"] = {"parent": "head", "kind": "detail"}
	_part(head, "ear_R", Vector3(-0.126, 0.117, -0.006), [[CM.mirror_x(ear), "skin_warm"]], mats)
	meta["ear_R"] = {"parent": "head", "kind": "detail"}
	_part(head, "nose", Vector3(0.0, HEAD_C.y, 0.0), [[nose_verts(), "skin_warm"]], mats)
	meta["nose"] = {"parent": "head", "kind": "detail"}
	var surface := FACE.Surface.new(hv, HEAD_C)
	for e in FACE.EXPRESSIONS:
		var expr: String = str(e)
		var fd: Dictionary = FACE.build(expr, surface)
		var fname: String = "face_" + expr
		_part(head, fname, Vector3.ZERO, [
			[fd["ink"], "face_ink"],
			[fd["teeth"], "teeth"],
			[fd["accent"], "mouth_accent"],
		], mats)
		meta[fname] = {"parent": "head", "kind": "face"}

	# ---- arms
	var ua := upper_arm_verts()
	var fa := forearm_verts()
	var hand := hand_verts()
	var arm_rot_l := Vector3(0.0, 0.0, ARM_TILT_DEG)
	var arm_rot_r := Vector3(0.0, 0.0, -ARM_TILT_DEG)
	var upper_l := _part(chest, "upper_arm_L", Vector3(0.238, 0.222, 0.0), [[ua, "skin"]], mats, arm_rot_l)
	meta["upper_arm_L"] = {"parent": "chest", "kind": "part"}
	var forearm_l := _part(upper_l, "forearm_L", Vector3(0.0, -0.290, 0.0), [[fa, "skin"]], mats)
	meta["forearm_L"] = {"parent": "upper_arm_L", "kind": "part"}
	_part(forearm_l, "hand_L", Vector3(0.0, -0.262, 0.0), [[hand, "skin"]], mats)
	meta["hand_L"] = {"parent": "forearm_L", "kind": "part"}
	var upper_r := _part(chest, "upper_arm_R", Vector3(-0.238, 0.222, 0.0), [[ua, "skin"]], mats, arm_rot_r)
	meta["upper_arm_R"] = {"parent": "chest", "kind": "part"}
	# detachable subtree: forearm_R + hand_R
	var forearm_r := _part(upper_r, "forearm_R", Vector3(0.0, -0.290, 0.0), [[fa, "skin"]], mats)
	meta["forearm_R"] = {"parent": "upper_arm_R", "kind": "part"}
	_part(forearm_r, "hand_R", Vector3(0.0, -0.262, 0.0), [[CM.mirror_x(hand), "skin"]], mats)
	meta["hand_R"] = {"parent": "forearm_R", "kind": "part"}

	# ---- legs
	var th_s := thigh_shorts_verts()
	var th_k := thigh_skin_verts()
	var shin := shin_verts()
	var foot_u := foot_upper_verts()
	var foot_s := foot_sole_verts()
	var thigh_l := _part(pelvis, "thigh_L", Vector3(0.096, -0.040, 0.0), [[th_s, "shorts"], [th_k, "skin"]], mats)
	meta["thigh_L"] = {"parent": "pelvis", "kind": "part"}
	var shin_l := _part(thigh_l, "shin_L", Vector3(0.0, -0.445, 0.0), [[shin, "skin"]], mats)
	meta["shin_L"] = {"parent": "thigh_L", "kind": "part"}
	_part(shin_l, "foot_L", Vector3(0.0, -0.425, 0.0), [[foot_u, "sandal"], [foot_s, "sole"]], mats, Vector3(0.0, FOOT_TOE_OUT_DEG, 0.0))
	meta["foot_L"] = {"parent": "shin_L", "kind": "part"}
	var thigh_r := _part(pelvis, "thigh_R", Vector3(-0.096, -0.040, 0.0), [[th_s, "shorts"], [th_k, "skin"]], mats)
	meta["thigh_R"] = {"parent": "pelvis", "kind": "part"}
	var shin_r := _part(thigh_r, "shin_R", Vector3(0.0, -0.445, 0.0), [[shin, "skin"]], mats)
	meta["shin_R"] = {"parent": "thigh_R", "kind": "part"}
	_part(shin_r, "foot_R", Vector3(0.0, -0.425, 0.0), [[foot_u, "sandal"], [foot_s, "sole"]], mats, Vector3(0.0, -FOOT_TOE_OUT_DEG, 0.0))
	meta["foot_R"] = {"parent": "shin_R", "kind": "part"}

	return {"root": root, "mats": mats, "meta": meta}
