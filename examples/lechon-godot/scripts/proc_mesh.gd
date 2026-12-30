class_name ProcMesh
extends RefCounted

# Faceted (flat-shaded) procedural mesh helpers.
# Every triangle gets its own face normal; meshes are non-indexed.
# Winding rule: a ring P(ang) = center + U*cos(ang)*ru + V*sin(ang)*rv is wound outward
# when U x V = -(travel axis) and sections advance along the travel axis.

static func _flat_mesh(verts: PackedVector3Array, uvs: PackedVector2Array) -> ArrayMesh:
	var count := verts.size()
	var nrm := PackedVector3Array()
	nrm.resize(count)
	var tri: int = count / 3
	for t in range(tri):
		var a := verts[t * 3]
		var b := verts[t * 3 + 1]
		var c := verts[t * 3 + 2]
		var n := (c - a).cross(b - a)
		if n.length_squared() > 1e-14:
			n = n.normalized()
		else:
			n = Vector3.UP
		nrm[t * 3] = n
		nrm[t * 3 + 1] = n
		nrm[t * 3 + 2] = n
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = nrm
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh

# Generic faceted hull through a list of rings (PackedVector3Array, same side count each).
# uv_ys: per-ring UV.y values (used by the growth / dissolve shaders).
static func build_hull(sections: Array, uv_ys: PackedFloat32Array, cap_start := true, cap_end := true) -> ArrayMesh:
	var verts := PackedVector3Array()
	var uvs := PackedVector2Array()
	var ns := sections.size()
	if ns < 2:
		return ArrayMesh.new()
	var sides: int = (sections[0] as PackedVector3Array).size()
	for s in range(ns - 1):
		var r0: PackedVector3Array = sections[s]
		var r1: PackedVector3Array = sections[s + 1]
		var v0: float = uv_ys[s] if s < uv_ys.size() else float(s) / float(ns - 1)
		var v1: float = uv_ys[s + 1] if s + 1 < uv_ys.size() else float(s + 1) / float(ns - 1)
		for i in range(sides):
			var j := (i + 1) % sides
			var a := r0[i]
			var b := r0[j]
			var c := r1[i]
			var d := r1[j]
			var u0 := float(i) / float(sides)
			var u1 := float(i + 1) / float(sides)
			verts.append(a); uvs.append(Vector2(u0, v0))
			verts.append(b); uvs.append(Vector2(u1, v0))
			verts.append(c); uvs.append(Vector2(u0, v1))
			verts.append(b); uvs.append(Vector2(u1, v0))
			verts.append(d); uvs.append(Vector2(u1, v1))
			verts.append(c); uvs.append(Vector2(u0, v1))
	if cap_start:
		var r: PackedVector3Array = sections[0]
		var ctr := Vector3.ZERO
		for p in r:
			ctr += p
		ctr /= float(sides)
		var vv: float = uv_ys[0] if uv_ys.size() > 0 else 0.0
		for i in range(sides):
			var j := (i + 1) % sides
			verts.append(ctr); uvs.append(Vector2(0.5, vv))
			verts.append(r[j]); uvs.append(Vector2(float(i + 1) / sides, vv))
			verts.append(r[i]); uvs.append(Vector2(float(i) / sides, vv))
	if cap_end:
		var r: PackedVector3Array = sections[ns - 1]
		var ctr := Vector3.ZERO
		for p in r:
			ctr += p
		ctr /= float(sides)
		var vv: float = uv_ys[ns - 1] if uv_ys.size() >= ns else 1.0
		for i in range(sides):
			var j := (i + 1) % sides
			verts.append(ctr); uvs.append(Vector2(0.5, vv))
			verts.append(r[i]); uvs.append(Vector2(float(i) / sides, vv))
			verts.append(r[j]); uvs.append(Vector2(float(i + 1) / sides, vv))
	return _flat_mesh(verts, uvs)

# Polygon ring: points = center + u*cos(ang)*ru + v*sin(ang)*rv, ang = (i + phase) * TAU / sides.
static func ring(center: Vector3, u: Vector3, v: Vector3, ru: float, rv: float, sides: int, phase := 0.0, twist := 0.0) -> PackedVector3Array:
	var pts := PackedVector3Array()
	for i in range(sides):
		var ang := (float(i) + phase) / float(sides) * TAU + twist
		pts.append(center + u * (cos(ang) * ru) + v * (sin(ang) * rv))
	return pts

# 6-sided limb ring travelling DOWNWARD (-Y): flat face towards +Z (front) and -Z (back).
static func limb_ring(y: float, rx: float, rz: float, ox := 0.0, oz := 0.0, sides := 6) -> PackedVector3Array:
	return ring(Vector3(ox, y, oz), Vector3.RIGHT, Vector3(0.0, 0.0, -1.0), rx, rz, sides, 0.0)

# Rectangle ring perpendicular to 'axis' (U x V = -axis).
static func axis_rect(c: Vector3, axis: Vector3, hu: float, hv: float) -> PackedVector3Array:
	var a := axis.normalized()
	var u := a.cross(Vector3.UP)
	if u.length_squared() < 0.01:
		u = a.cross(Vector3.RIGHT)
	u = u.normalized()
	var v := u.cross(a)
	return PackedVector3Array([
		c + u * hu + v * hv, c - u * hu + v * hv,
		c - u * hu - v * hv, c + u * hu - v * hv
	])

# Loft along +Y through profile rows [y, rx, rz, ox?, oz?]; slices ordered by increasing y.
static func build_loft(profile: Array, radial_segs := 8, uv_y_offset := 0.0, uv_y_scale := 1.0, phase := 0.5) -> ArrayMesh:
	var secs := []
	var uvs := PackedFloat32Array()
	var n := profile.size()
	for s in range(n):
		var p: Array = profile[s]
		var y: float = p[0]
		var rx: float = maxf(p[1], 0.0005)
		var rz: float = maxf(p[2], 0.0005)
		var ox: float = p[3] if p.size() > 3 else 0.0
		var oz: float = p[4] if p.size() > 4 else 0.0
		secs.append(ring(Vector3(ox, y, oz), Vector3.RIGHT, Vector3.BACK, rx, rz, radial_segs, phase))
		uvs.append(uv_y_offset + uv_y_scale * float(s) / float(maxi(n - 1, 1)))
	return build_hull(secs, uvs, true, true)

# Faceted tube swept along a 3D polyline with per-point radius. UV.y goes 0..1 along the tube.
static func build_tube(points: PackedVector3Array, radii: PackedFloat32Array, radial_segs := 6, cap_ends := true, uv_y_offset := 0.0, uv_y_scale := 1.0) -> ArrayMesh:
	var n := points.size()
	if n < 2:
		return ArrayMesh.new()
	var secs := []
	var uvs := PackedFloat32Array()
	var prev_normal := Vector3.ZERO
	for i in range(n):
		var tangent: Vector3
		if i == 0:
			tangent = (points[1] - points[0]).normalized()
		elif i == n - 1:
			tangent = (points[n - 1] - points[n - 2]).normalized()
		else:
			tangent = (points[i + 1] - points[i - 1]).normalized()
		if tangent.length_squared() < 0.0001:
			tangent = Vector3.UP
		var ref := Vector3.RIGHT if absf(tangent.dot(Vector3.UP)) > 0.92 else Vector3.UP
		var normal: Vector3
		if i == 0:
			normal = tangent.cross(ref).normalized()
		else:
			normal = (prev_normal - tangent * prev_normal.dot(tangent))
			if normal.length_squared() < 0.0001:
				normal = tangent.cross(ref)
			normal = normal.normalized()
		prev_normal = normal
		var binormal := tangent.cross(normal).normalized()
		# U = binormal, V = normal  =>  U x V = -tangent (outward winding)
		secs.append(ring(points[i], binormal, normal, radii[i], radii[i], radial_segs, 0.5))
		uvs.append(uv_y_offset + uv_y_scale * float(i) / float(n - 1))
	return build_hull(secs, uvs, cap_ends, cap_ends)


static func count_triangles(mesh: Mesh) -> int:
	if mesh == null:
		return 0
	var total := 0
	for s in range(mesh.get_surface_count()):
		var arr := mesh.surface_get_arrays(s)
		var idx = arr[Mesh.ARRAY_INDEX]
		if idx != null and (idx as PackedInt32Array).size() > 0:
			total += int((idx as PackedInt32Array).size() / 3)
		else:
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			total += int(verts.size() / 3)
	return total
