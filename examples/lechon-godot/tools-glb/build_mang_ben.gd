extends SceneTree
# Builds Mang Ben, exports models/characters/mang_ben_v1.glb with GLTFDocument,
# re-loads the GLB to verify it, and writes mang_ben_v1.json next to it.
#
# Run (from anywhere):
#   Make a Godot project folder containing this file, mang_ben.gd, char_mesh.gd, char_face.gd and
#   proc_mesh.gd under scripts/, then:
#   godot --headless --path <that folder> --script res://scripts/build_mang_ben.gd
# Optional user args after "--":
#   --out=/abs/path/mang_ben_v1.glb   --manifest=/abs/path/mang_ben_v1.json

const MB = preload("res://scripts/mang_ben.gd")
const ProcMesh = preload("res://scripts/proc_mesh.gd")


func _parse_args() -> Dictionary:
	var out := {}
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--"):
			var kv := a.substr(2).split("=", true, 1)
			out[kv[0]] = kv[1] if kv.size() > 1 else "1"
	return out


func _set_owner(node: Node, owner_node: Node) -> void:
	for c in node.get_children():
		c.owner = owner_node
		_set_owner(c, owner_node)


func _global_xf(node: Node) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var n: Node = node
	while n != null and n is Node3D:
		xf = (n as Node3D).transform * xf
		n = n.get_parent()
	return xf


func _collect(node: Node, out: Array) -> void:
	for c in node.get_children():
		if c is MeshInstance3D:
			out.append(c)
		_collect(c, out)


func _init() -> void:
	var args := _parse_args()
	var proj_dir := ProjectSettings.globalize_path("res://").simplify_path()
	var chars_dir := proj_dir.path_join("../../models/characters").simplify_path()
	var out_glb: String = args.get("out", chars_dir.path_join("mang_ben_v1.glb"))
	var out_manifest: String = args.get("manifest", chars_dir.path_join("mang_ben_v1.json"))
	DirAccess.make_dir_recursive_absolute(out_glb.get_base_dir())

	# ---- 1. build the node tree
	var res: Dictionary = MB.build()
	var root: Node3D = res["root"]
	var meta: Dictionary = res["meta"]
	_set_owner(root, root)

	# ---- 2. measure: triangles per node, bounds
	var mis: Array = []
	_collect(root, mis)
	var per_node := {}
	var parts_list: Array = []
	var face_list: Array = []
	var detail_list: Array = []
	var total := 0
	var aabb := AABB()
	var first := true
	for mi in mis:
		var nm: String = (mi as MeshInstance3D).name
		var tris := ProcMesh.count_triangles((mi as MeshInstance3D).mesh)
		per_node[nm] = tris
		total += tris
		var kind: String = meta[nm]["kind"]
		if kind == "part":
			parts_list.append(nm)
		elif kind == "face":
			face_list.append(nm)
		else:
			detail_list.append(nm)
		var xf := _global_xf(mi)
		var box: AABB = xf * (mi as MeshInstance3D).mesh.get_aabb()
		if first:
			aabb = box
			first = false
		else:
			aabb = aabb.merge(box)
		var r: Array = []
		for s in range((mi as MeshInstance3D).mesh.get_surface_count()):
			r.append((mi as MeshInstance3D).mesh.surface_get_material(s).resource_name)
		print("  %-14s parent=%-12s tris=%4d  surfaces=%s" % [nm, meta[nm]["parent"], tris, str(r)])

	# ---- 3. export GLB
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_scene(root, state)
	if err != OK:
		push_error("append_from_scene failed: %d" % err)
		quit(1)
		return
	err = doc.write_to_filesystem(state, out_glb)
	if err != OK:
		push_error("write_to_filesystem failed: %d" % err)
		quit(1)
		return
	var glb_size := FileAccess.get_file_as_bytes(out_glb).size()
	print("EXPORTED %s (%d bytes)" % [out_glb, glb_size])
	print("BUILD triangles total=%d  parts=%d  face_nodes=%d  details=%d" % [total, parts_list.size(), face_list.size(), detail_list.size()])
	print("BUILD height=%.4f m  (y %.4f .. %.4f)  width=%.4f  depth=%.4f" % [aabb.size.y, aabb.position.y, aabb.end.y, aabb.size.x, aabb.size.z])

	# ---- 4. verify: re-load the GLB with GLTFDocument and inspect it
	var doc2 := GLTFDocument.new()
	var state2 := GLTFState.new()
	var err2 := doc2.append_from_file(out_glb, state2)
	if err2 != OK:
		push_error("re-load append_from_file failed: %d" % err2)
		quit(1)
		return
	var scene2: Node = doc2.generate_scene(state2)
	var mis2: Array = []
	_collect(scene2, mis2)
	var reload_tris := 0
	var names2 := []
	for mi in mis2:
		reload_tris += ProcMesh.count_triangles((mi as MeshInstance3D).mesh)
		names2.append(String((mi as MeshInstance3D).name))
	print("RELOAD nodes_with_mesh=%d triangles=%d" % [mis2.size(), reload_tris])
	print("RELOAD names=%s" % str(names2))
	var forearm_r := scene2.find_child("forearm_R", true, false)
	var hand_r_under := forearm_r.find_child("hand_R", true, false) if forearm_r != null else null
	var subtree_ok := (forearm_r != null) and (hand_r_under != null)
	print("RELOAD forearm_R=%s hand_R_child_of_forearm_R=%s" % [str(forearm_r != null), str(hand_r_under != null)])
	scene2.free()

	# ---- 5. manifest
	var pivots := {}
	for mi in mis:
		var g := _global_xf(mi).origin
		pivots[mi.name] = [snappedf(g.x, 0.0001), snappedf(g.y, 0.0001), snappedf(g.z, 0.0001)]
	var manifest := {
		"name": "Mang Ben",
		"id": "mang_ben",
		"version": "v1",
		"file": out_glb.get_file(),
		"units": "meters",
		"height": 1.8,
		"measured_height": snappedf(aabb.size.y, 0.0001),
		"bounds_min": [snappedf(aabb.position.x, 0.0001), snappedf(aabb.position.y, 0.0001), snappedf(aabb.position.z, 0.0001)],
		"bounds_max": [snappedf(aabb.end.x, 0.0001), snappedf(aabb.end.y, 0.0001), snappedf(aabb.end.z, 0.0001)],
		"axes": {"up": "+Y", "front": "+Z", "character_right": "-X"},
		"nodes": {
			"parts": parts_list,
			"details": detail_list,
			"face_nodes": face_list,
			"all": parts_list + detail_list + face_list,
		},
		"parents": _parents_map(meta),
		"pivots_world": pivots,
		"triangles": per_node,
		"triangles_total": total,
		"detachable_subtree": {"root": "forearm_R", "nodes": ["forearm_R", "hand_R"], "parent": "upper_arm_R"},
		"face_expressions": face_list,
		"face_mark_offset_mm": 0.5,
		"face_accent_offset_mm": 1.0,
		"palette": MB.PALETTE,
		"source_script": proj_dir.path_join("scripts/mang_ben.gd"),
		"source_files": ["scripts/mang_ben.gd", "scripts/char_mesh.gd", "scripts/char_face.gd", "scripts/proc_mesh.gd"],
		"builder_script": proj_dir.path_join("scripts/build_mang_ben.gd"),
		"godot_version": _godot_version(),
		"date": Time.get_date_string_from_system(),
	}
	var f := FileAccess.open(out_manifest, FileAccess.WRITE)
	if f == null:
		push_error("cannot write manifest: " + out_manifest)
		quit(1)
		return
	f.store_string(JSON.stringify(manifest, "  ") + "\n")
	f.close()
	print("MANIFEST %s" % out_manifest)

	root.free()
	var ok := (reload_tris == total) and subtree_ok
	print("VERIFY %s" % ("OK" if ok else "MISMATCH"))
	quit(0 if ok else 1)


func _parents_map(meta: Dictionary) -> Dictionary:
	var out := {}
	for k in meta:
		out[k] = meta[k]["parent"]
	return out


func _godot_version() -> String:
	var vi := Engine.get_version_info()
	return "%d.%d.%s.%s.%s" % [vi["major"], vi["minor"], vi["status"], vi["build"], String(vi["hash"]).substr(0, 9)]
