extends RefCounted
# Faceted low-poly pig (side view, facing +X, standing on y = 0), built entirely from code.
# Every triangle owns its three vertices and one face normal, so shading is flat.
# Two palettes are baked per face: the roasted ("cooked") colour in COLOR and the pale raw
# colour in UV. COLOR.a is a skin mask (1 = can take seasoning speckles), UV.a is a per-face
# hash used by the roast shader for pepper / garlic speckles.

const SEED := 20261229

# ---- palette (roast pig / lechon)
const C_BELLY := Color("f7d9ab")
const C_GOLD := Color("d78d3f")
const C_ROAST := Color("b25c1d")
const C_DARK := Color("823c13")
const C_SNOUT_TOP := Color("cd864e")
const C_SNOUT_LOW := Color("e8b587")
const C_NOSE := Color("c26e56")
const C_NOSTRIL := Color("3a1c0e")
const C_EAR_OUT := Color("b25f26")
const C_EAR_IN := Color("e7ab7c")
const C_HOOF := Color("5a2d14")
const C_EYE := Color("1e110a")
const C_TAIL := Color("d5833c")

# ---- palette (raw pale pig)
const R_SKIN := Color("f0bda6")
const R_SKIN_DEEP := Color("e09e86")
const R_BELLY := Color("f6d2bf")
const R_SNOUT := Color("eaa892")
const R_NOSE := Color("d98f7a")
const R_EAR_OUT := Color("e6a28c")
const R_EAR_IN := Color("f1bba9")
const R_TAIL := Color("e8a892")


class FlatBuilder:
	var verts := PackedVector3Array()
	var cols := PackedColorArray()
	var uvs := PackedVector2Array()

	# Adds one triangle whose front face points along out_dir (flips winding if needed).
	# col = roasted colour (a = skin mask), raw = pale raw colour (null -> same as col).
	func tri(a: Vector3, b: Vector3, c: Vector3, col: Color, out_dir: Vector3, raw = null, mask := 0.0) -> void:
		var n := (c - a).cross(b - a)
		if n.length_squared() < 1e-14:
			return
		if n.dot(out_dir) < 0.0:
			var tmp := b
			b = c
			c = tmp
		verts.append(a)
		verts.append(b)
		verts.append(c)
		# cooked rgb + raw blue in alpha; raw red/green go to UV
		var rc: Color = raw if raw != null else col
		var cc := Color(col.r, col.g, col.b, rc.b)
		var uv := Vector2(rc.r, rc.g)
		cols.append(cc)
		cols.append(cc)
		cols.append(cc)
		uvs.append(uv)
		uvs.append(uv)
		uvs.append(uv)

	func quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color, out_dir: Vector3, raw = null, mask := 0.0) -> void:
		tri(a, b, c, col, out_dir, raw, mask)
		tri(a, c, d, col, out_dir, raw, mask)

	func tris() -> int:
		return int(verts.size() / 3)

	func to_mesh() -> ArrayMesh:
		var count := verts.size()
		var nrm := PackedVector3Array()
		nrm.resize(count)
		for t in range(int(count / 3)):
			var a := verts[t * 3]
			var b := verts[t * 3 + 1]
			var c := verts[t * 3 + 2]
			var n := (c - a).cross(b - a)
			n = n.normalized() if n.length_squared() > 1e-14 else Vector3.UP
			nrm[t * 3] = n
			nrm[t * 3 + 1] = n
			nrm[t * 3 + 2] = n
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = verts
		arrays[Mesh.ARRAY_NORMAL] = nrm
		arrays[Mesh.ARRAY_COLOR] = cols
		arrays[Mesh.ARRAY_TEX_UV] = uvs
		var mesh := ArrayMesh.new()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		return mesh


static func build() -> Dictionary:
	var rng := RandomNumberGenerator.new()
	rng.seed = SEED
	var fb := FlatBuilder.new()
	_add_body(fb, rng)
	_add_head(fb, rng)
	_add_snout(fb, rng)
	_add_ears(fb, rng)
	_add_legs(fb, rng)
	_add_tail(fb, rng)
	_add_eyes(fb, rng)
	# centre on X, sit on y = 0, centre on Z
	var mn := Vector3(1e9, 1e9, 1e9)
	var mx := Vector3(-1e9, -1e9, -1e9)
	for v in fb.verts:
		mn = mn.min(v)
		mx = mx.max(v)
	var shift := Vector3((mn.x + mx.x) * 0.5, mn.y, (mn.z + mx.z) * 0.5)
	for i in range(fb.verts.size()):
		fb.verts[i] = fb.verts[i] - shift
	return {"mesh": fb.to_mesh(), "tris": fb.tris(), "points": fb.verts.duplicate(), "size": mx - mn, "shift": shift}


# ---------------------------------------------------------------------
#  colour helpers
# ---------------------------------------------------------------------
static func _jitter(c: Color, rng: RandomNumberGenerator, amt := 0.05) -> Color:
	var j := rng.randf_range(-amt, amt)
	return Color(
		clampf(c.r * (1.0 + j), 0.0, 1.0),
		clampf(c.g * (1.0 + j * 0.9), 0.0, 1.0),
		clampf(c.b * (1.0 + j * 0.7), 0.0, 1.0))


static func _roast_color(p: Vector3, nrm: Vector3, rng: RandomNumberGenerator, pale := 1.0) -> Color:
	var h := clampf((p.y - 0.25) / 1.45, 0.0, 1.0)
	var c := C_GOLD.lerp(C_ROAST, smoothstep(0.25, 0.72, h))
	c = c.lerp(C_DARK, smoothstep(0.70, 1.0, h) * 0.8)
	var belly := clampf(-nrm.y, 0.0, 1.0) * clampf((0.62 - p.y) / 0.34, 0.0, 1.0)
	c = c.lerp(C_BELLY, clampf(belly * 1.15, 0.0, 1.0) * pale)
	return _jitter(c, rng)


static func _raw_color(p: Vector3, nrm: Vector3, rng: RandomNumberGenerator, deep := 1.0) -> Color:
	var top := clampf(nrm.y, 0.0, 1.0)
	var up := clampf((p.y - 0.6) / 0.8, 0.0, 1.0)
	var c := R_SKIN.lerp(R_SKIN_DEEP, clampf(top * 0.75 + up * 0.35, 0.0, 1.0) * deep)
	var belly := clampf(-nrm.y, 0.0, 1.0) * clampf((0.62 - p.y) / 0.34, 0.0, 1.0)
	c = c.lerp(R_BELLY, clampf(belly * 1.15, 0.0, 1.0))
	return _jitter(c, rng, 0.035)


# ---------------------------------------------------------------------
#  ring / hull helpers
# ---------------------------------------------------------------------
static func ring_x(c: Vector3, ry: float, rz: float, sides: int, phase := 0.0) -> PackedVector3Array:
	var pts := PackedVector3Array()
	for i in range(sides):
		var a := (float(i) + phase) / float(sides) * TAU
		pts.append(c + Vector3(0.0, cos(a) * ry, sin(a) * rz))
	return pts


static func ring_y(c: Vector3, rx: float, rz: float, sides: int, phase := 0.0) -> PackedVector3Array:
	var pts := PackedVector3Array()
	for i in range(sides):
		var a := (float(i) + phase) / float(sides) * TAU
		pts.append(c + Vector3(cos(a) * rx, 0.0, sin(a) * rz))
	return pts


static func _centroid(pts: PackedVector3Array) -> Vector3:
	var c := Vector3.ZERO
	for p in pts:
		c += p
	return c / float(pts.size())


# Lofts a closed hull through rings (same side count).
# color_fn(ctr, nrm, span, side) -> cooked colour; raw_fn (optional) -> raw colour.
static func _add_hull(fb: FlatBuilder, rings: Array, color_fn: Callable, cap_start: bool, cap_end: bool, start_col = null, end_col = null, raw_fn = null, mask := 1.0, start_raw = null, end_raw = null) -> void:
	var ns := rings.size()
	var sides: int = (rings[0] as PackedVector3Array).size()
	for s in range(ns - 1):
		var r0: PackedVector3Array = rings[s]
		var r1: PackedVector3Array = rings[s + 1]
		var axis_mid := _centroid(r0).lerp(_centroid(r1), 0.5)
		for i in range(sides):
			var j := (i + 1) % sides
			var a := r0[i]
			var b := r0[j]
			var c := r1[j]
			var d := r1[i]
			var ctr := (a + b + c + d) * 0.25
			var out := ctr - axis_mid
			var col: Color = color_fn.call(ctr, out.normalized(), s, i)
			var raw = raw_fn.call(ctr, out.normalized(), s, i) if raw_fn != null else null
			fb.quad(a, b, c, d, col, out, raw, mask)
	if cap_start:
		var r: PackedVector3Array = rings[0]
		var hint := _centroid(r) - _centroid(rings[1])
		var ctr0 := _centroid(r)
		var col: Color = start_col if start_col != null else color_fn.call(ctr0, hint.normalized(), 0, 0)
		var raw = start_raw if start_raw != null else (raw_fn.call(ctr0, hint.normalized(), 0, 0) if raw_fn != null else null)
		_cap(fb, r, hint, col, raw, mask)
	if cap_end:
		var r: PackedVector3Array = rings[ns - 1]
		var hint := _centroid(r) - _centroid(rings[ns - 2])
		var ctr1 := _centroid(r)
		var col: Color = end_col if end_col != null else color_fn.call(ctr1, hint.normalized(), ns - 2, 0)
		var raw = end_raw if end_raw != null else (raw_fn.call(ctr1, hint.normalized(), ns - 2, 0) if raw_fn != null else null)
		_cap(fb, r, hint, col, raw, mask)


static func _cap(fb: FlatBuilder, r: PackedVector3Array, hint: Vector3, col: Color, raw = null, mask := 1.0) -> void:
	var ctr := _centroid(r)
	var n := r.size()
	for i in range(n):
		var j := (i + 1) % n
		fb.tri(ctr, r[i], r[j], col, hint, raw, mask)


# ---------------------------------------------------------------------
#  parts
# ---------------------------------------------------------------------
static func _add_body(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	var profile := [
		[-1.00, 1.03, 0.34, 0.34],
		[-0.80, 1.00, 0.60, 0.57],
		[-0.35, 0.97, 0.70, 0.64],
		[0.15, 0.95, 0.72, 0.66],
		[0.60, 0.97, 0.68, 0.62],
		[0.92, 1.02, 0.56, 0.54],
		[1.10, 1.06, 0.36, 0.36],
	]
	var rings := []
	for p in profile:
		rings.append(ring_x(Vector3(p[0], p[1], 0.0), p[2], p[3], 8, 0.0))
	var col_fn := func(ctr: Vector3, nrm: Vector3, _s: int, _i: int) -> Color:
		return _roast_color(ctr, nrm, rng, 1.0)
	var raw_fn := func(ctr: Vector3, nrm: Vector3, _s: int, _i: int) -> Color:
		return _raw_color(ctr, nrm, rng, 1.0)
	_add_hull(fb, rings, col_fn, true, true, null, null, raw_fn, 1.0)


static func _add_head(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	var profile := [
		[1.02, 1.16, 0.34, 0.33],
		[1.20, 1.17, 0.50, 0.47],
		[1.50, 1.16, 0.52, 0.50],
		[1.74, 1.13, 0.41, 0.39],
		[1.88, 1.10, 0.27, 0.26],
	]
	var rings := []
	for p in profile:
		rings.append(ring_x(Vector3(p[0], p[1], 0.0), p[2], p[3], 8, 0.0))
	var col_fn := func(ctr: Vector3, nrm: Vector3, _s: int, _i: int) -> Color:
		return _roast_color(ctr, nrm, rng, 0.5)
	var raw_fn := func(ctr: Vector3, nrm: Vector3, _s: int, _i: int) -> Color:
		return _raw_color(ctr, nrm, rng, 0.45)
	_add_hull(fb, rings, col_fn, true, true, null, null, raw_fn, 1.0)


static func _add_snout(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	var c0 := Vector3(1.72, 1.10, 0.0)
	var c1 := Vector3(2.02, 1.07, 0.0)
	var c2 := Vector3(2.29, 1.03, 0.0)
	var rings := [
		ring_x(c0, 0.265, 0.285, 6, 0.0),
		ring_x(c1, 0.186, 0.202, 6, 0.0),
		ring_x(c2, 0.190, 0.218, 6, 0.0),
	]
	var col_fn := func(ctr: Vector3, nrm: Vector3, _s: int, _i: int) -> Color:
		var t := clampf(nrm.y * 0.5 + 0.5, 0.0, 1.0)
		return _jitter(C_SNOUT_LOW.lerp(C_SNOUT_TOP, t), rng, 0.045)
	var raw_fn := func(_ctr: Vector3, nrm: Vector3, _s: int, _i: int) -> Color:
		var t := clampf(nrm.y * 0.5 + 0.5, 0.0, 1.0)
		return _jitter(R_SNOUT.lerp(R_BELLY, t * 0.6), rng, 0.035)
	_add_hull(fb, rings, col_fn, false, true, null, _jitter(C_NOSE, rng, 0.02), raw_fn, 1.0, null, _jitter(R_NOSE, rng, 0.02))

	# two dark nostrils on the nose disc (never recoloured)
	var n_dir := (c2 - c1).normalized()
	var u := Vector3(0.0, 0.0, 1.0)
	var v := u.cross(n_dir).normalized()
	for side: float in [-1.0, 1.0]:
		var nc: Vector3 = c2 + n_dir * 0.007 + u * (0.068 * side) + v * 0.012
		var p1 := nc + u * 0.034
		var p2 := nc + v * 0.058
		var p3 := nc - u * 0.034
		var p4 := nc - v * 0.058
		fb.tri(p1, p2, p3, C_NOSTRIL, n_dir)
		fb.tri(p1, p3, p4, C_NOSTRIL, n_dir)


static func _add_ear(fb: FlatBuilder, rng: RandomNumberGenerator, p0: Vector3, p1: Vector3, tip: Vector3, thick: float, outer_col: Color, inner_col: Color, r_out: Color, r_in: Color) -> void:
	var base_mid := (p0 + p1) * 0.5
	var dir_base := p1 - p0
	var dir_tip := tip - base_mid
	var n := dir_base.cross(dir_tip).normalized()
	var side_sign := signf(base_mid.z)
	if n.dot(Vector3(0.35, 0.0, side_sign)) < 0.0:
		n = -n
	var inner := -n
	var q0 := p0 + inner * thick
	var q1 := p1 + inner * thick
	var qt := tip + inner * thick * 0.55
	var core := (p0 + p1 + tip + q0 + q1 + qt) / 6.0
	var outer := _jitter(outer_col, rng, 0.04)
	var inner_c := _jitter(inner_col, rng, 0.04)
	var edge := _jitter(outer_col.darkened(0.12), rng, 0.04)
	var r_outer := _jitter(r_out, rng, 0.035)
	var r_inner := _jitter(r_in, rng, 0.035)
	var r_edge := _jitter(r_out.darkened(0.10), rng, 0.035)
	fb.tri(p0, p1, tip, outer, n, r_outer, 1.0)
	fb.tri(q0, q1, qt, inner_c, inner, r_inner, 1.0)
	fb.quad(p0, p1, q1, q0, edge, (p0 + p1 + q0 + q1) * 0.25 - core, r_edge, 1.0)
	fb.quad(p1, tip, qt, q1, edge, (p1 + tip + q1 + qt) * 0.25 - core, r_edge, 1.0)
	fb.quad(tip, p0, q0, qt, edge, (tip + p0 + q0 + qt) * 0.25 - core, r_edge, 1.0)


static func _add_ears(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	_add_ear(fb, rng, Vector3(1.50, 1.56, 0.08), Vector3(1.18, 1.56, 0.34), Vector3(1.50, 1.99, 0.43), 0.062, C_EAR_OUT, C_EAR_IN, R_EAR_OUT, R_EAR_IN)
	_add_ear(fb, rng, Vector3(1.50, 1.56, -0.08), Vector3(1.18, 1.56, -0.34), Vector3(1.46, 1.98, -0.45), 0.062, C_EAR_OUT, C_EAR_IN, R_EAR_OUT, R_EAR_IN)


static func _add_leg(fb: FlatBuilder, rng: RandomNumberGenerator, cx: float, cz: float) -> void:
	var profile := [
		[0.82, 0.180, 0.165],
		[0.30, 0.158, 0.148],
		[0.15, 0.150, 0.142],
		[0.00, 0.162, 0.152],
	]
	var rings := []
	for p in profile:
		rings.append(ring_y(Vector3(cx, p[0], cz), p[1], p[2], 6, 0.0))
	var col_fn := func(ctr: Vector3, _nrm: Vector3, s: int, _i: int) -> Color:
		if s >= 2:
			return _jitter(C_HOOF, rng, 0.05)
		var c := C_GOLD.lerp(Color("c2742d"), smoothstep(0.12, 0.66, ctr.y))
		c = c.lerp(C_BELLY, clampf((0.34 - ctr.y) / 0.30, 0.0, 1.0) * 0.35)
		return _jitter(c, rng, 0.05)
	var raw_fn := func(ctr: Vector3, nrm: Vector3, s: int, _i: int) -> Color:
		if s >= 2:
			return _jitter(Color("4e2c1c"), rng, 0.04)
		var c := R_SKIN.lerp(R_BELLY, clampf((0.45 - ctr.y) / 0.40, 0.0, 1.0) * 0.7)
		return _jitter(c, rng, 0.03)
	var top_col := _roast_color(Vector3(cx, 0.82, cz), Vector3.UP, rng, 0.0)
	var top_raw := _raw_color(Vector3(cx, 0.82, cz), Vector3.UP, rng, 0.3)
	var bot_col := _jitter(C_HOOF.darkened(0.12), rng, 0.04)
	var bot_raw := _jitter(Color("4e2c1c"), rng, 0.04)
	_add_hull(fb, rings, col_fn, true, true, top_col, bot_col, raw_fn, 1.0, top_raw, bot_raw)


static func _add_legs(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	_add_leg(fb, rng, 0.66, 0.36)
	_add_leg(fb, rng, 0.30, -0.36)
	_add_leg(fb, rng, -0.52, 0.36)
	_add_leg(fb, rng, -0.80, -0.36)


static func _add_tail(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	var centre := Vector2(-1.15, 1.48)
	var radii_curve := [0.36, 0.33, 0.295, 0.26, 0.22, 0.185, 0.15]
	var tube_r := [0.080, 0.070, 0.062, 0.055, 0.049, 0.044, 0.038]
	var zs := [0.0, 0.03, 0.05, 0.05, 0.03, 0.01, 0.0]
	var pts := PackedVector3Array()
	for i in range(7):
		var ang := deg_to_rad(-70.0 - 40.0 * float(i))
		var r: float = radii_curve[i]
		pts.append(Vector3(centre.x + cos(ang) * r, centre.y + sin(ang) * r, zs[i]))
	var sides := 6
	var rings := []
	for i in range(pts.size()):
		var tangent: Vector3
		if i == 0:
			tangent = (pts[1] - pts[0]).normalized()
		elif i == pts.size() - 1:
			tangent = (pts[i] - pts[i - 1]).normalized()
		else:
			tangent = (pts[i + 1] - pts[i - 1]).normalized()
		var side := Vector3(0.0, 0.0, 1.0)
		side = (side - tangent * side.dot(tangent)).normalized()
		var other := tangent.cross(side).normalized()
		var ring := PackedVector3Array()
		var rad: float = tube_r[i]
		for k in range(sides):
			var a := float(k) / float(sides) * TAU
			ring.append(pts[i] + side * (cos(a) * rad) + other * (sin(a) * rad))
		rings.append(ring)
	var col_fn := func(ctr: Vector3, _nrm: Vector3, s: int, _i: int) -> Color:
		var t := float(s) / 5.0
		return _jitter(C_TAIL.lerp(C_BELLY, t * 0.30), rng, 0.045)
	var raw_fn := func(ctr: Vector3, _nrm: Vector3, s: int, _i: int) -> Color:
		var t := float(s) / 5.0
		return _jitter(R_TAIL.lerp(R_BELLY, t * 0.35), rng, 0.03)
	_add_hull(fb, rings, col_fn, false, true, null, _jitter(C_TAIL.lightened(0.15), rng, 0.03), raw_fn, 1.0, null, _jitter(R_TAIL.lightened(0.12), rng, 0.03))


static func _add_eye(fb: FlatBuilder, rng: RandomNumberGenerator, x: float, y: float, sz: float) -> void:
	var cy := 1.1475
	var ry := 0.474
	var rz := 0.454
	var dy := y - cy
	var z_surf := rz * sqrt(maxf(1.0 - (dy / ry) * (dy / ry), 0.0))
	var centre := Vector3(x, y, z_surf * sz)
	var n := Vector3(0.0, dy / (ry * ry), (z_surf * sz) / (rz * rz)).normalized()
	var u := Vector3(1.0, 0.0, 0.0)
	var v := n.cross(u).normalized()
	var r := 0.060
	var apex := centre + n * 0.045
	var ring: Array[Vector3] = []
	for k in range(6):
		var a := float(k) / 6.0 * TAU
		ring.append(centre + n * 0.006 + u * (cos(a) * r) + v * (sin(a) * r))
	var col := _jitter(C_EYE, rng, 0.03)
	for k in range(6):
		fb.tri(apex, ring[k], ring[(k + 1) % 6], col, n)


static func _add_eyes(fb: FlatBuilder, rng: RandomNumberGenerator) -> void:
	_add_eye(fb, rng, 1.60, 1.33, 1.0)
	_add_eye(fb, rng, 1.60, 1.33, -1.0)
