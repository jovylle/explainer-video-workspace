extends RefCounted
# Drawn face marks for Mang Ben.
#
# Every expression is 2D "ink" art in face coordinates (u = +X, v = +Y, metres,
# origin at the head centre; lifted to head-local space by Surface.off = HEAD_C).
# The art is painted onto the faceted head by clipping, not by floating quads:
#   - the head's front-facing triangles project along -Z to convex 2D cells
#     that tile the visible face;
#   - each 2D art polygon is clipped against the cell under its centroid and
#     the inside piece is lifted flat onto that facet's plane (x, y kept exact,
#     z solved on the plane), then pushed out along the facet normal:
#     0.5 mm for the dark ink, 1.1 mm for teeth / tongue accents;
#   - whatever falls outside the cell is handed to the neighbouring cell and
#     clipped there, so marks wrap over facet creases like paint.
# Every emitted triangle is planar and lies on the true head surface, the mesh
# is watertight, nothing z-fights the head, accents always sit 0.6 mm in front
# of the ink behind them, and the front view shows the art exactly as drawn.


class Surface:
	extends RefCounted
	var tris: Array = []      # front-facing head triangles: [a, b, c, normal, 2D cell (CCW)]
	var cells: Array = []
	var off := Vector3.ZERO   # 2D (u, v) art coords are lifted to (u + off.x, v + off.y)

	func _init(head_verts: PackedVector3Array, origin_offset := Vector3.ZERO) -> void:
		off = origin_offset
		var n := head_verts.size()
		for t in range(0, n, 3):
			var a := head_verts[t]
			var b := head_verts[t + 1]
			var c := head_verts[t + 2]
			var nn := (c - a).cross(b - a)
			if nn.length_squared() < 1e-16:
				continue
			nn = nn.normalized()
			if nn.z <= 0.02:
				continue
			tris.append([a, b, c, nn])
			# Godot front faces wind clockwise from outside, so the 2D projection
			# is clockwise too; flip it to CCW (inside = left of each edge).
			var cell := PackedVector2Array([Vector2(a.x, a.y), Vector2(b.x, b.y), Vector2(c.x, c.y)])
			var cr := (cell[1].x - cell[0].x) * (cell[2].y - cell[0].y) - (cell[1].y - cell[0].y) * (cell[2].x - cell[0].x)
			if cr < 0.0:
				cell = PackedVector2Array([cell[0], cell[2], cell[1]])
				cr = -cr
			# Grow the cell by ~0.1 mm per edge so pieces clipped in neighbouring
			# cells overlap a hair and no anti-aliasing seam shows along creases.
			var per := cell[0].distance_to(cell[1]) + cell[1].distance_to(cell[2]) + cell[2].distance_to(cell[0])
			if per > 1e-9:
				var grow_scale := 1.0 + minf(0.0001 / maxf(cr / per, 1e-5), 0.25)
				var ccen := (cell[0] + cell[1] + cell[2]) / 3.0
				cell = PackedVector2Array([ccen + (cell[0] - ccen) * grow_scale, ccen + (cell[1] - ccen) * grow_scale, ccen + (cell[2] - ccen) * grow_scale])
			cells.append(cell)

	# Ray from the front (z = +1) straight back along -Z.
	# Returns [] if the ray missed, else [cell 2D CCW triangle, hit point, facet normal].
	func _hit_cell(px: float, py: float) -> Array:
		var origin := Vector3(px, py, 1.0)
		var dir := Vector3(0.0, 0.0, -1.0)
		var best := 1e9
		var best_i := -1
		var best_p := Vector3.ZERO
		for i in range(tris.size()):
			var tr: Array = tris[i]
			var a: Vector3 = tr[0]
			var e1: Vector3 = (tr[1] as Vector3) - a
			var e2: Vector3 = (tr[2] as Vector3) - a
			var h := dir.cross(e2)
			var det := e1.dot(h)
			if absf(det) < 1e-12:
				continue
			var inv := 1.0 / det
			var s := origin - a
			var u := inv * s.dot(h)
			if u < -1e-6 or u > 1.0 + 1e-6:
				continue
			var q := s.cross(e1)
			var v := inv * dir.dot(q)
			if v < -1e-6 or u + v > 1.0 + 1e-6:
				continue
			var tt := inv * e2.dot(q)
			if tt > 1e-6 and tt < best:
				best = tt
				best_i = i
				best_p = origin + dir * tt
		if best_i < 0:
			return []
		var hn: Vector3 = tris[best_i][3]
		return [cells[best_i], best_p, hn]

	# Keep 2D (x, y) exact, solve z on the facet plane through hp, push out along hn.
	# (p is already in head-local 2D coordinates.)
	func _lift(p: Vector2, hp: Vector3, hn: Vector3, offset: float) -> Vector3:
		var z := hp.z - ((p.x - hp.x) * hn.x + (p.y - hp.y) * hn.y) / hn.z
		return Vector3(p.x, p.y, z) + hn * offset

	static func _dedupe(poly: PackedVector2Array) -> PackedVector2Array:
		var out := PackedVector2Array()
		for p in poly:
			if out.size() == 0 or out[out.size() - 1].distance_squared_to(p) > 1e-14:
				out.append(p)
		if out.size() > 1 and out[0].distance_squared_to(out[out.size() - 1]) <= 1e-14:
			out.remove_at(out.size() - 1)
		return out

	# Split a convex polygon by the directed line a -> b; returns [inside (left), outside].
	static func _split_by_edge(poly: PackedVector2Array, a: Vector2, b: Vector2) -> Array:
		var inside := PackedVector2Array()
		var outside := PackedVector2Array()
		var n := poly.size()
		var edge := b - a
		for i in range(n):
			var p := poly[i]
			var q := poly[(i + 1) % n]
			var cp := edge.x * (p.y - a.y) - edge.y * (p.x - a.x)
			var cq := edge.x * (q.y - a.y) - edge.y * (q.x - a.x)
			var pin := cp >= -1e-12
			var qin := cq >= -1e-12
			if pin and qin:
				inside.append(q)
			elif pin and not qin:
				var t := cp / (cp - cq)
				var x := p + (q - p) * t
				inside.append(x)
				outside.append(x)
				outside.append(q)
			elif not pin and qin:
				var t := cp / (cp - cq)
				var x := p + (q - p) * t
				outside.append(x)
				inside.append(x)
				inside.append(q)
			else:
				outside.append(q)
		return [_dedupe(inside), _dedupe(outside)]

	static func _poly_area2(poly: PackedVector2Array) -> float:
		var s := 0.0
		var n := poly.size()
		for i in range(n):
			var a := poly[i]
			var b := poly[(i + 1) % n]
			s += a.x * b.y - b.x * a.y
		return absf(s)

	func _emit_poly(out: PackedVector3Array, poly: PackedVector2Array, offset: float, depth: int) -> void:
		if poly.size() < 3 or depth > 32 or _poly_area2(poly) < 2e-9:
			return
		var cen := Vector2.ZERO
		for p in poly:
			cen += p
		cen /= float(poly.size())
		var hr := _hit_cell(cen.x, cen.y)
		if hr.is_empty():
			return
		var cell: PackedVector2Array = hr[0]
		var hp: Vector3 = hr[1]
		var hn: Vector3 = hr[2]
		var remaining := poly
		# The cell is CCW, so the inside of each directed edge is its left side.
		for e in range(3):
			var res := _split_by_edge(remaining, cell[e], cell[(e + 1) % 3])
			var outside: PackedVector2Array = res[1]
			if outside.size() >= 3:
				_emit_poly(out, outside, offset, depth + 1)
			remaining = res[0]
			if remaining.size() < 3:
				return
		# remaining lies entirely inside this cell: lift flat onto the facet plane
		var pts := PackedVector3Array()
		for p in remaining:
			pts.append(_lift(p, hp, hn, offset))
		for i in range(1, pts.size() - 1):
			var q0 := pts[0]
			var q1 := pts[i]
			var q2 := pts[i + 1]
			# Face the viewer: Godot outward normal (c-a) x (b-a) must point along +Z.
			if (q2 - q0).cross(q1 - q0).z < 0.0:
				var tmp := q1
				q1 = q2
				q2 = tmp
			out.append(q0)
			out.append(q1)
			out.append(q2)

	# tris2d: art coordinates (u, v).  They are lifted to head-local 2D once here
	# so polygons and facet cells live in the same space.
	func project(tris2d: PackedVector2Array, offset: float) -> PackedVector3Array:
		var out := PackedVector3Array()
		var o2 := Vector2(off.x, off.y)
		var n := tris2d.size()
		for t in range(0, n - 2, 3):
			_emit_poly(out, PackedVector2Array([tris2d[t] + o2, tris2d[t + 1] + o2, tris2d[t + 2] + o2]), offset, 0)
		return out


# ---------------------------------------------------------------------------
# 2D primitives (triangle soups in face coordinates)
# ---------------------------------------------------------------------------

static func _ribbon(out: PackedVector2Array, pts: PackedVector2Array, widths: PackedFloat32Array) -> void:
	var n := pts.size()
	if n < 2:
		return
	var l := PackedVector2Array()
	var r := PackedVector2Array()
	for i in range(n):
		var t: Vector2
		if i == 0:
			t = pts[1] - pts[0]
		elif i == n - 1:
			t = pts[n - 1] - pts[n - 2]
		else:
			t = pts[i + 1] - pts[i - 1]
		t = t.normalized()
		var nr := Vector2(-t.y, t.x)
		var hw := widths[i] * 0.5
		l.append(pts[i] + nr * hw)
		r.append(pts[i] - nr * hw)
	for i in range(n - 1):
		out.append(l[i]); out.append(r[i]); out.append(l[i + 1])
		out.append(r[i]); out.append(r[i + 1]); out.append(l[i + 1])


static func _arc_pts(cx: float, cy: float, rx: float, ry: float, a0: float, a1: float, n: int) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in range(n + 1):
		var t := float(i) / float(n)
		var a := deg_to_rad(lerpf(a0, a1, t))
		pts.append(Vector2(cx + rx * cos(a), cy + ry * sin(a)))
	return pts


# Brush stroke along an ellipse arc, thin at both ends.
static func _arc_stroke(out: PackedVector2Array, cx: float, cy: float, rx: float, ry: float, a0: float, a1: float, w: float, end_scale: float, n := 10) -> void:
	var pts := _arc_pts(cx, cy, rx, ry, a0, a1, n)
	var ws := PackedFloat32Array()
	for i in range(pts.size()):
		var t := float(i) / float(pts.size() - 1)
		ws.append(w * (end_scale + (1.0 - end_scale) * pow(sin(PI * t), 0.55)))
	_ribbon(out, pts, ws)


static func _disc(out: PackedVector2Array, cx: float, cy: float, rx: float, ry: float, n: int) -> void:
	for i in range(n):
		var a0 := TAU * float(i) / float(n)
		var a1 := TAU * float(i + 1) / float(n)
		out.append(Vector2(cx, cy))
		out.append(Vector2(cx + rx * cos(a0), cy + ry * sin(a0)))
		out.append(Vector2(cx + rx * cos(a1), cy + ry * sin(a1)))


# Horizontal band between two curve functions y = f(x).
static func _band(out: PackedVector2Array, x0: float, x1: float, n: int, y_top: Callable, y_bot: Callable) -> void:
	var prev_t := Vector2.ZERO
	var prev_b := Vector2.ZERO
	for i in range(n + 1):
		var x := lerpf(x0, x1, float(i) / float(n))
		var ptop := Vector2(x, y_top.call(x))
		var pbot := Vector2(x, y_bot.call(x))
		if i > 0:
			out.append(prev_t); out.append(prev_b); out.append(ptop)
			out.append(prev_b); out.append(pbot); out.append(ptop)
		prev_t = ptop
		prev_b = pbot


static func _handlebar(out: PackedVector2Array, lift: float, curl: float, droop: float, n := 12) -> void:
	for sign in [1.0, -1.0]:
		var pts := PackedVector2Array()
		var ws := PackedFloat32Array()
		for i in range(n + 1):
			var s := float(i) / float(n)
			var x := 0.042 * s
			var y := -0.039 + lift - 0.013 * sin(s * PI * 0.62) + curl * pow(s, 4.0) + droop * s * s * 0.5
			pts.append(Vector2(sign * x, y))
			ws.append(0.0045 + 0.0095 * pow(1.0 - s, 1.15))
		_ribbon(out, pts, ws)


# ---------------------------------------------------------------------------
# Expressions
# ---------------------------------------------------------------------------

static func _neutral(ink: PackedVector2Array, _teeth: PackedVector2Array, _accent: PackedVector2Array) -> void:
	for s in [1.0, -1.0]:
		# relaxed closed eyes: low upward arcs
		_arc_stroke(ink, s * 0.052, 0.010, 0.019, 0.015, 160.0, 20.0, 0.0125, 0.62)
		# calm brows: almost level with a slight arch
		_arc_stroke(ink, s * 0.053, 0.050, 0.026, 0.014, 132.0, 48.0, 0.0105, 0.55, 8)
	_handlebar(ink, 0.0, 0.012, 0.0)
	# small closed-mouth smile
	_arc_stroke(ink, 0.0, -0.070, 0.024, 0.013, 202.0, 338.0, 0.0105, 0.55, 10)


static func _happy(ink: PackedVector2Array, teeth: PackedVector2Array, accent: PackedVector2Array) -> void:
	for s in [1.0, -1.0]:
		# smiling closed eyes: tall upward arcs
		_arc_stroke(ink, s * 0.052, 0.008, 0.022, 0.024, 162.0, 18.0, 0.0135, 0.6)
		# raised arched brows
		_arc_stroke(ink, s * 0.052, 0.058, 0.027, 0.024, 140.0, 40.0, 0.0105, 0.55, 8)
	_handlebar(ink, 0.001, 0.013, 0.0)
	# big open laugh
	var w := 0.054
	var y0 := -0.061
	var y_top := func(x: float) -> float:
		var t := x / w
		return y0 - 0.005 * (1.0 - t * t)
	var y_bot := func(x: float) -> float:
		var t := x / w
		return y_top.call(x) - 0.044 * pow(maxf(1.0 - t * t, 0.0), 0.8)
	_band(ink, -w, w, 14, y_top, y_bot)
	# teeth strip under the upper lip
	var wt := 0.040
	var teeth_bot := func(x: float) -> float:
		var t := x / wt
		return y_top.call(x) - 0.0125 * pow(maxf(1.0 - t * t, 0.0), 0.6)
	_band(teeth, -wt, wt, 10, func(x: float) -> float: return y_top.call(x) + 0.001, teeth_bot)
	# tongue hugging the lower lip
	var wg := 0.027
	var tongue_top := func(x: float) -> float:
		var t := x / wg
		return y_bot.call(x) + 0.021 * pow(maxf(1.0 - t * t, 0.0), 0.6)
	_band(accent, -wg, wg, 10, tongue_top, func(x: float) -> float: return y_bot.call(x) + 0.0008)


static func _surprised(ink: PackedVector2Array, _teeth: PackedVector2Array, accent: PackedVector2Array) -> void:
	for s in [1.0, -1.0]:
		# wide round eyes
		_disc(ink, s * 0.050, 0.024, 0.018, 0.021, 16)
		# high raised brows
		_arc_stroke(ink, s * 0.053, 0.062, 0.025, 0.018, 155.0, 25.0, 0.0105, 0.55, 8)
	_handlebar(ink, 0.0, 0.014, 0.0)
	# tall round O mouth
	_disc(ink, 0.0, -0.086, 0.021, 0.027, 18)
	_disc(accent, 0.0, -0.100, 0.011, 0.0065, 10)


static func _worried(ink: PackedVector2Array, _teeth: PackedVector2Array, _accent: PackedVector2Array) -> void:
	for s in [1.0, -1.0]:
		# drooping closed eyes: downward arcs
		_arc_stroke(ink, s * 0.052, 0.030, 0.019, 0.013, 200.0, 340.0, 0.0125, 0.62)
		# brows slanted up toward the centre
		var pts := PackedVector2Array()
		var ws := PackedFloat32Array()
		var n := 8
		for i in range(n + 1):
			var t := float(i) / float(n)
			var x := 0.020 + 0.062 * t
			var y := 0.071 - 0.019 * t + 0.006 * sin(PI * t)
			pts.append(Vector2(s * x, y))
			ws.append(0.0105 * (0.55 + 0.45 * pow(sin(PI * t), 0.55)))
		_ribbon(ink, pts, ws)
	# droopy mustache
	_handlebar(ink, 0.0, 0.002, 0.004)
	# wavy downturned mouth
	var mp := PackedVector2Array()
	var mw := PackedFloat32Array()
	var mn := 14
	for i in range(mn + 1):
		var t := lerpf(-1.0, 1.0, float(i) / float(mn))
		mp.append(Vector2(0.038 * t, -0.082 - 0.008 * t * t + 0.0035 * sin(t * PI * 2.5)))
		mw.append(0.0105 * (0.7 + 0.3 * pow(sin(PI * float(i) / float(mn)), 0.55)))
	_ribbon(ink, mp, mw)


const EXPRESSIONS := ["neutral", "happy", "surprised", "worried"]


static func build(expr: String, surface: Surface, ink_offset := 0.0005, accent_offset := 0.0011) -> Dictionary:
	var ink := PackedVector2Array()
	var teeth := PackedVector2Array()
	var accent := PackedVector2Array()
	match expr:
		"neutral": _neutral(ink, teeth, accent)
		"happy": _happy(ink, teeth, accent)
		"surprised": _surprised(ink, teeth, accent)
		"worried": _worried(ink, teeth, accent)
		_: push_error("Unknown expression: " + expr)
	return {
		"ink": surface.project(ink, ink_offset),
		"teeth": surface.project(teeth, accent_offset),
		"accent": surface.project(accent, accent_offset),
	}
