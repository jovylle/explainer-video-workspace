extends RefCounted
# Flat-shaded unit meshes for the spec shapes (docs/spec.md).
# Every triangle owns its three vertices and one face normal, so shading is faceted.
# Winding follows Godot's front-face convention: the outward normal is (c - a) x (b - a).


class FlatBuilder:
	var verts := PackedVector3Array()
	var norms := PackedVector3Array()

	# Adds one triangle whose front face points along out_dir (flips winding if needed).
	func tri(a: Vector3, b: Vector3, c: Vector3, out_dir: Vector3) -> void:
		var n := (c - a).cross(b - a)
		if n.length_squared() < 1e-16:
			return
		if n.dot(out_dir) < 0.0:
			var tmp := b
			b = c
			c = tmp
			n = -n
		n = n.normalized()
		verts.append(a)
		verts.append(b)
		verts.append(c)
		norms.append(n)
		norms.append(n)
		norms.append(n)

	func quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, out_dir: Vector3) -> void:
		tri(a, b, c, out_dir)
		tri(a, c, d, out_dir)

	func tris() -> int:
		return int(verts.size() / 3)

	func to_mesh() -> ArrayMesh:
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = verts
		arrays[Mesh.ARRAY_NORMAL] = norms
		var mesh := ArrayMesh.new()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		return mesh


# Returns a FlatBuilder for the given shape, or null for shapes that have no mesh here.
static func build(shape: String, size: Vector3, segments: int):
	match shape:
		"box":
			return _box(size)
		"sphere":
			return _sphere(size, segments)
		"cylinder":
			return _cylinder(size, segments)
		"cone":
			return _cone(size, segments)
		"plane":
			return _plane(size)
	return null


# Unit box: 1 x 1 x 1 centred on the origin.
static func _box(size: Vector3) -> FlatBuilder:
	var fb := FlatBuilder.new()
	var h := size * 0.5
	var p := [
		Vector3(-h.x, -h.y, -h.z), Vector3(h.x, -h.y, -h.z), Vector3(h.x, h.y, -h.z), Vector3(-h.x, h.y, -h.z),
		Vector3(-h.x, -h.y, h.z), Vector3(h.x, -h.y, h.z), Vector3(h.x, h.y, h.z), Vector3(-h.x, h.y, h.z),
	]
	fb.quad(p[1], p[2], p[6], p[5], Vector3.RIGHT)
	fb.quad(p[0], p[4], p[7], p[3], Vector3.LEFT)
	fb.quad(p[3], p[7], p[6], p[2], Vector3.UP)
	fb.quad(p[0], p[1], p[5], p[4], Vector3.DOWN)
	fb.quad(p[4], p[5], p[6], p[7], Vector3.BACK)
	fb.quad(p[0], p[3], p[2], p[1], Vector3.FORWARD)
	return fb


# Unit sphere: diameter 1, `seg` radial segments, seg / 2 latitude bands (rings).
static func _sphere(size: Vector3, seg: int) -> FlatBuilder:
	var fb := FlatBuilder.new()
	var rings := maxi(1, int(seg / 2))
	var r := size * 0.5
	for k in range(rings):
		var p0 := -PI * 0.5 + PI * float(k) / float(rings)
		var p1 := -PI * 0.5 + PI * float(k + 1) / float(rings)
		for j in range(seg):
			var t0 := TAU * float(j) / float(seg)
			var t1 := TAU * float(j + 1) / float(seg)
			var a := Vector3(cos(p0) * cos(t0) * r.x, sin(p0) * r.y, cos(p0) * sin(t0) * r.z)
			var b := Vector3(cos(p0) * cos(t1) * r.x, sin(p0) * r.y, cos(p0) * sin(t1) * r.z)
			var c := Vector3(cos(p1) * cos(t1) * r.x, sin(p1) * r.y, cos(p1) * sin(t1) * r.z)
			var d := Vector3(cos(p1) * cos(t0) * r.x, sin(p1) * r.y, cos(p1) * sin(t0) * r.z)
			# The origin is inside the convex shape, so the centroid points out of the face.
			fb.quad(a, b, c, d, (a + b + c + d) * 0.25)
	return fb


# Unit cylinder: radius 0.5, height 1 (y from -0.5 to 0.5), `seg` radial segments, capped.
static func _cylinder(size: Vector3, seg: int) -> FlatBuilder:
	var fb := FlatBuilder.new()
	var r := size * 0.5
	for j in range(seg):
		var t0 := TAU * float(j) / float(seg)
		var t1 := TAU * float(j + 1) / float(seg)
		var b0 := Vector3(cos(t0) * r.x, -r.y, sin(t0) * r.z)
		var b1 := Vector3(cos(t1) * r.x, -r.y, sin(t1) * r.z)
		var u0 := Vector3(b0.x, r.y, b0.z)
		var u1 := Vector3(b1.x, r.y, b1.z)
		fb.quad(b0, b1, u1, u0, b0 + b1 + u0 + u1)
		var ct := Vector3(0.0, r.y, 0.0)
		var cb := Vector3(0.0, -r.y, 0.0)
		fb.tri(ct, u0, u1, ct + u0 + u1)
		fb.tri(cb, b0, b1, cb + b0 + b1)
	return fb


# Unit cone: base radius 0.5 at y = -0.5, apex at y = +0.5, `seg` radial segments, capped base.
static func _cone(size: Vector3, seg: int) -> FlatBuilder:
	var fb := FlatBuilder.new()
	var r := size * 0.5
	var apex := Vector3(0.0, r.y, 0.0)
	var cb := Vector3(0.0, -r.y, 0.0)
	for j in range(seg):
		var t0 := TAU * float(j) / float(seg)
		var t1 := TAU * float(j + 1) / float(seg)
		var b0 := Vector3(cos(t0) * r.x, -r.y, sin(t0) * r.z)
		var b1 := Vector3(cos(t1) * r.x, -r.y, sin(t1) * r.z)
		fb.tri(b0, b1, apex, b0 + b1 + apex)
		fb.tri(cb, b0, b1, cb + b0 + b1)
	return fb


# Unit plane: 1 x 1 lying on XZ facing +Y.
static func _plane(size: Vector3) -> FlatBuilder:
	var fb := FlatBuilder.new()
	var hx := size.x * 0.5
	var hz := size.z * 0.5
	fb.quad(Vector3(-hx, 0.0, -hz), Vector3(hx, 0.0, -hz), Vector3(hx, 0.0, hz), Vector3(-hx, 0.0, hz), Vector3.UP)
	return fb
