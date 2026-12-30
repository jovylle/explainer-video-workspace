extends RefCounted
# Faceted (flat-shaded) geometry helpers for the Mang Ben character.
#
# Winding rule (same as proc_mesh.gd, copied from v3-godot):
#   a ring P(ang) = center + U*cos(ang)*ru + V*sin(ang)*rv is wound outward when
#   U x V = -(travel direction).  Godot front faces are clockwise, so the
#   outward face normal is (c - a) x (b - a).  Every triangle is emitted with
#   its own three vertices and a per-face normal (no shared/smooth normals).


static func ring_pts(center: Vector3, u: Vector3, v: Vector3, ru: float, rv: float, sides: int, phase: float) -> PackedVector3Array:
	var pts := PackedVector3Array()
	for i in range(sides):
		var ang := (float(i) + phase) / float(sides) * TAU
		pts.append(center + u * (cos(ang) * ru) + v * (sin(ang) * rv))
	return pts


static func rect_ring(center: Vector3, u: Vector3, v: Vector3, hu: float, hv: float) -> PackedVector3Array:
	return PackedVector3Array([
		center + u * hu + v * hv, center - u * hu + v * hv,
		center - u * hu - v * hv, center + u * hu - v * hv
	])


static func _cap(r: PackedVector3Array, out: PackedVector3Array, end_cap: bool) -> void:
	var sides := r.size()
	var ctr := Vector3.ZERO
	for p in r:
		ctr += p
	ctr /= float(sides)
	for i in range(sides):
		var j := (i + 1) % sides
		if end_cap:
			out.append(ctr); out.append(r[i]); out.append(r[j])
		else:
			out.append(ctr); out.append(r[j]); out.append(r[i])


# Loft through explicit rings (equal side count), optional flat fan caps.
static func hull(sections: Array, out: PackedVector3Array, cap_start := true, cap_end := true) -> void:
	var ns := sections.size()
	if ns < 2:
		return
	var sides: int = (sections[0] as PackedVector3Array).size()
	for s in range(ns - 1):
		var r0: PackedVector3Array = sections[s]
		var r1: PackedVector3Array = sections[s + 1]
		for i in range(sides):
			var j := (i + 1) % sides
			out.append(r0[i]); out.append(r0[j]); out.append(r1[i])
			out.append(r0[j]); out.append(r1[j]); out.append(r1[i])
	if cap_start:
		_cap(sections[0], out, false)
	if cap_end:
		_cap(sections[ns - 1], out, true)


# Vertical loft. rows = [[y, rx, rz, ox?, oz?], ...] with ascending y.
# U = +X, V = +Z.  phase 0.5 on 8 sides gives flat facets facing +Z, -Z, +X, -X.
static func vloft(rows: Array, sides: int, phase: float, out: PackedVector3Array, cap_start := true, cap_end := true) -> void:
	var secs := []
	for p in rows:
		var ox: float = p[3] if p.size() > 3 else 0.0
		var oz: float = p[4] if p.size() > 4 else 0.0
		secs.append(ring_pts(Vector3(ox, p[0], oz), Vector3.RIGHT, Vector3.BACK, p[1], p[2], sides, phase))
	hull(secs, out, cap_start, cap_end)


# Limb loft. rows = [[y, rx, rz, ox?, oz?], ...] ordered TOP to BOTTOM (descending y).
# U = +X, V = -Z (U x V = +Y = -(travel)), so winding stays outward going down.
# 6 sides, phase 0 gives a flat facet facing front (+Z) and back (-Z).
static func dloft(rows: Array, sides: int, phase: float, out: PackedVector3Array, cap_start := true, cap_end := true) -> void:
	var secs := []
	for p in rows:
		var ox: float = p[3] if p.size() > 3 else 0.0
		var oz: float = p[4] if p.size() > 4 else 0.0
		secs.append(ring_pts(Vector3(ox, p[0], oz), Vector3.RIGHT, Vector3(0.0, 0.0, -1.0), p[1], p[2], sides, phase))
	hull(secs, out, cap_start, cap_end)


# Lat-long faceted ball with explicit poles. rows = [[y, rx, rz, oz?], ...] ascending y.
static func lat_long(rows: Array, sides: int, phase: float, bottom_pole: Vector3, top_pole: Vector3, out: PackedVector3Array) -> void:
	var secs := []
	for p in rows:
		var oz: float = p[3] if p.size() > 3 else 0.0
		secs.append(ring_pts(Vector3(0.0, p[0], oz), Vector3.RIGHT, Vector3.BACK, p[1], p[2], sides, phase))
	var r0: PackedVector3Array = secs[0]
	for i in range(sides):
		var j := (i + 1) % sides
		out.append(bottom_pole); out.append(r0[j]); out.append(r0[i])
	for s in range(secs.size() - 1):
		var ra: PackedVector3Array = secs[s]
		var rb: PackedVector3Array = secs[s + 1]
		for i in range(sides):
			var j := (i + 1) % sides
			out.append(ra[i]); out.append(ra[j]); out.append(rb[i])
			out.append(ra[j]); out.append(rb[j]); out.append(rb[i])
	var rl: PackedVector3Array = secs[secs.size() - 1]
	for i in range(sides):
		var j := (i + 1) % sides
		out.append(top_pole); out.append(rl[i]); out.append(rl[j])


# Open lat-long band between two latitudes (used for the hair nape).
# Points are given per row; column k spans ang = (k + first_col) * TAU / total_cols.
static func lat_long_arc(rows: Array, total_cols: int, phase: float, first_col: int, col_count: int, out: PackedVector3Array, cap_bottom := true) -> void:
	# rows: [[y, rx, rz, oz?], ...] ascending y
	var secs := []
	for p in rows:
		var oz: float = p[3] if p.size() > 3 else 0.0
		var pts := PackedVector3Array()
		for k in range(col_count):
			var ang := (float(first_col + k) + phase) / float(total_cols) * TAU
			pts.append(Vector3(cos(ang) * p[1], p[0], oz + sin(ang) * p[2]))
		secs.append(pts)
	for s in range(secs.size() - 1):
		var ra: PackedVector3Array = secs[s]
		var rb: PackedVector3Array = secs[s + 1]
		for i in range(col_count - 1):
			out.append(ra[i]); out.append(ra[i + 1]); out.append(rb[i])
			out.append(ra[i + 1]); out.append(rb[i + 1]); out.append(rb[i])
	if cap_bottom:
		var rb2: PackedVector3Array = secs[0]
		var ctr := Vector3.ZERO
		for p in rb2:
			ctr += p
		ctr /= float(col_count)
		for i in range(col_count - 1):
			out.append(ctr); out.append(rb2[i + 1]); out.append(rb2[i])


# Rectangular-section sweep along a path (used for the tank-top straps).
# centers: Array[Vector3], normals: Array[Vector3] (outward), u_axis = "across" direction.
static func sweep_rect(centers: Array, normals: Array, half_w: float, half_d: float, out: PackedVector3Array, u_axis := Vector3.RIGHT) -> void:
	var secs := []
	for i in range(centers.size()):
		var n: Vector3 = (normals[i] as Vector3).normalized()
		secs.append(rect_ring(centers[i], u_axis, n, half_w, half_d))
	hull(secs, out, true, true)


static func mirror_x(verts: PackedVector3Array) -> PackedVector3Array:
	var out := PackedVector3Array()
	var n := verts.size()
	out.resize(n)
	for t in range(0, n, 3):
		var a := verts[t]
		var b := verts[t + 1]
		var c := verts[t + 2]
		out[t] = Vector3(-a.x, a.y, a.z)
		out[t + 1] = Vector3(-c.x, c.y, c.z)
		out[t + 2] = Vector3(-b.x, b.y, b.z)
	return out


static func translate(verts: PackedVector3Array, d: Vector3) -> PackedVector3Array:
	var out := PackedVector3Array()
	var n := verts.size()
	out.resize(n)
	for i in range(n):
		out[i] = verts[i] + d
	return out


# Append one flat-shaded surface to an ArrayMesh, dropping degenerate triangles.
static func add_surface(mesh: ArrayMesh, verts: PackedVector3Array, mat: Material) -> int:
	var clean := PackedVector3Array()
	var nrm := PackedVector3Array()
	var n := verts.size()
	for t in range(0, n, 3):
		var a := verts[t]
		var b := verts[t + 1]
		var c := verts[t + 2]
		var nn := (c - a).cross(b - a)
		if nn.length_squared() < 1e-16:
			continue
		nn = nn.normalized()
		clean.append(a); clean.append(b); clean.append(c)
		nrm.append(nn); nrm.append(nn); nrm.append(nn)
	if clean.size() == 0:
		return -1
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = clean
	arrays[Mesh.ARRAY_NORMAL] = nrm
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var idx := mesh.get_surface_count() - 1
	if mat != null:
		mesh.surface_set_material(idx, mat)
	return idx
