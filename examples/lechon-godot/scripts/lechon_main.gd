extends Node3D
# Lechon baboy explainer: 27 s, 30 fps, 1080x1920, silent picture.
# Backyard at dusk (dirt ground, bamboo fence, nipa hut), Mang Ben + Helper (GLB rig,
# rotated by named joints), faceted low-poly pig built in code (scripts/pig_mesh.gd).

const PigMesh = preload("res://scripts/pig_mesh.gd")

const FPS := 30.0
const TOTAL_DURATION := 27.0

# ---- shot boundaries (s)
const T_S1 := 4.0
const T_S2 := 9.0
const T_S3 := 13.0
const T_S4 := 20.0
const T_S5 := 24.0

# ---- layout (metres)
const PIG_SCALE := 0.39
const PIG_BODY_M := 0.95                 # pole axis above the pig's soles (model units)
const SPIT_X := 0.30
const SPIT_Y := 0.80
const SPIT_Z := -1.00
const POLE_HALF := 1.10
const CRANK_R := 0.13
const STAND_DX := 0.30
const PIT_POS := Vector3(0.30, 0.0, -1.00)
const TABLE_C := Vector3(-0.15, 0.0, 0.04)
const TABLE_TOP := 0.80
const TABLE_W := 2.30
const TABLE_D := 0.62
const PLATTER_POS := Vector3(0.52, 0.806, 0.06)

# ---- shot 4 crank / shot 5 hold
const PHASE16 := 0.50
const CRANK_W := 0.34
const PHASE5 := 0.38

# ---- caption strip (top)
const STRIP_TOP_H := 270.0

const CAPTIONS := [
    {"start": 0.12, "end": 4.0, "lines": ["Start with a whole pig."]},
    {"start": 4.12, "end": 9.0, "lines": ["Season inside and out."]},
    {"start": 9.12, "end": 13.0, "lines": ["Skewer it on", "a bamboo spit."]},
    {"start": 13.12, "end": 20.0, "lines": ["Roast slowly", "over charcoal."]},
    {"start": 20.12, "end": 24.0, "lines": ["The skin should be", "crisp and golden."]},
    {"start": 24.12, "end": 27.0, "lines": ["Chop, serve, and share."]},
]

const JOINT_NAMES := ["pelvis", "abdomen", "chest", "neck", "head",
    "upper_arm_L", "forearm_L", "hand_L", "upper_arm_R", "forearm_R", "hand_R",
    "thigh_L", "shin_L", "foot_L", "thigh_R", "shin_R", "foot_R"]
const FACE_NAMES := ["face_neutral", "face_happy", "face_surprised", "face_worried"]

const GLB_PATH := "res://assets/mang_ben_v1.glb"
const COL_BG := Color(0.012, 0.020, 0.050)
const COL_STRIP := Color(0.012, 0.020, 0.050, 0.94)
const COL_STRIP_LINE := Color(0.45, 0.85, 0.92, 0.32)
const COL_CAPTION := Color("#F2F6FB")

# ---- poses (degrees, local bone space; limbs hang along -Y, character faces +Z)
# rx < 0 swings a hanging limb forward, chest rx > 0 leans forward, head rx > 0 nods down.
const P_REST := {}
const P_HOLD_HIGH := {
    "chest": Vector3(6, 0, 0), "head": Vector3(8, 0, 0),
    "upper_arm_L": Vector3(-38, 0, 4), "upper_arm_R": Vector3(-38, 0, -4),
    "forearm_L": Vector3(-62, 0, 0), "forearm_R": Vector3(-62, 0, 0),
}
const P_HOLD_LOW := {
    "chest": Vector3(14, 0, 0), "head": Vector3(14, 0, 0),
    "upper_arm_L": Vector3(-14, 0, 2), "upper_arm_R": Vector3(-14, 0, -2),
    "forearm_L": Vector3(-30, 0, 0), "forearm_R": Vector3(-30, 0, 0),
}
const P_RUB_A := {
    "chest": Vector3(15, 0, 0), "abdomen": Vector3(5, 0, 0), "head": Vector3(17, 0, 0),
    "upper_arm_L": Vector3(-96, 0, -10), "upper_arm_R": Vector3(-90, 0, 10),
    "forearm_L": Vector3(-6, 0, 0), "forearm_R": Vector3(-12, 0, 0),
}
const P_RUB_B := {
    "chest": Vector3(15, 0, 0), "abdomen": Vector3(5, 0, 0), "head": Vector3(17, 0, 0),
    "upper_arm_L": Vector3(-90, 0, -10), "upper_arm_R": Vector3(-96, 0, 10),
    "forearm_L": Vector3(-12, 0, 0), "forearm_R": Vector3(-6, 0, 0),
}
const P_STUFF := {
    "chest": Vector3(14, -6, 0), "abdomen": Vector3(5, 0, 0), "head": Vector3(18, -10, 0),
    "upper_arm_L": Vector3(-30, 0, -4), "forearm_L": Vector3(-56, 0, 0),
    "upper_arm_R": Vector3(-58, 0, 14), "forearm_R": Vector3(-30, 0, 0),
}
const P_POLE_PUSH := {
    "chest": Vector3(12, 0, 0), "abdomen": Vector3(4, 0, 0), "head": Vector3(8, 0, 0),
    "upper_arm_L": Vector3(-66, 0, -6), "upper_arm_R": Vector3(-66, 0, 6),
    "forearm_L": Vector3(-24, 0, 0), "forearm_R": Vector3(-24, 0, 0),
    "thigh_L": Vector3(-12, 0, 0), "shin_L": Vector3(12, 0, 0), "thigh_R": Vector3(10, 0, 0),
}
const P_POLE_PUSH_DEEP := {
    "chest": Vector3(22, 0, 0), "abdomen": Vector3(8, 0, 0), "head": Vector3(4, 0, 0),
    "upper_arm_L": Vector3(-70, 0, -6), "upper_arm_R": Vector3(-70, 0, 6),
    "forearm_L": Vector3(-20, 0, 0), "forearm_R": Vector3(-20, 0, 0),
    "thigh_L": Vector3(-20, 0, 0), "shin_L": Vector3(20, 0, 0), "thigh_R": Vector3(14, 0, 0),
}
const P_POLE_LIFT := {
    "chest": Vector3(10, 0, 0), "abdomen": Vector3(3, 0, 0), "head": Vector3(8, 0, 0),
    "upper_arm_L": Vector3(-56, 0, -6), "upper_arm_R": Vector3(-56, 0, 6),
    "forearm_L": Vector3(-30, 0, 0), "forearm_R": Vector3(-30, 0, 0),
    "thigh_L": Vector3(-8, 0, 0), "shin_L": Vector3(8, 0, 0), "thigh_R": Vector3(-8, 0, 0), "shin_R": Vector3(8, 0, 0),
}
const P_POLE_SET := {
    "chest": Vector3(18, 0, 0), "abdomen": Vector3(6, 0, 0), "head": Vector3(12, 0, 0),
    "upper_arm_L": Vector3(-50, 0, -6), "upper_arm_R": Vector3(-50, 0, 6),
    "forearm_L": Vector3(-26, 0, 0), "forearm_R": Vector3(-26, 0, 0),
    "thigh_L": Vector3(-14, 0, 0), "shin_L": Vector3(16, 0, 0), "thigh_R": Vector3(-8, 0, 0), "shin_R": Vector3(12, 0, 0),
}
const P_CRANK := {
    "chest": Vector3(12, -6, 0), "abdomen": Vector3(3, 0, 0), "head": Vector3(9, -10, 0),
    "upper_arm_R": Vector3(-16, 0, -4), "forearm_R": Vector3(-6, 0, 0),
    "upper_arm_L": Vector3(6, 0, 28), "forearm_L": Vector3(-95, 0, -22),
    "thigh_L": Vector3(-6, 0, 0), "thigh_R": Vector3(6, 0, 0),
}
const P_FAN := {
    "chest": Vector3(15, 8, 0), "abdomen": Vector3(4, 0, 0), "head": Vector3(14, 6, 0),
    "upper_arm_L": Vector3(-42, 0, 8), "forearm_L": Vector3(-24, 0, 0), "hand_L": Vector3(0, 0, -8),
    "upper_arm_R": Vector3(-6, 0, -6), "forearm_R": Vector3(-16, 0, 0),
    "thigh_L": Vector3(-10, 0, 0), "shin_L": Vector3(10, 0, 0), "thigh_R": Vector3(8, 0, 0),
}
const P_TAP := {
    "chest": Vector3(14, 0, 0), "abdomen": Vector3(5, 0, 0), "head": Vector3(9, 0, 0),
    "upper_arm_L": Vector3(-62, 0, -12), "forearm_L": Vector3(-16, 0, 0),
    "upper_arm_R": Vector3(-62, 0, 12), "forearm_R": Vector3(-16, 0, 0),
}
const P_CHOP_UP := {
    "chest": Vector3(8, -8, 0), "abdomen": Vector3(3, 0, 0), "head": Vector3(10, 0, 0),
    "upper_arm_R": Vector3(-148, 0, -24), "forearm_R": Vector3(-36, 0, 0), "hand_R": Vector3(-12, 0, 0),
    "upper_arm_L": Vector3(-30, 0, 6), "forearm_L": Vector3(-46, 0, 0),
}
const P_CHOP_DOWN := {
    "chest": Vector3(24, -4, 0), "abdomen": Vector3(10, 0, 0), "head": Vector3(20, 0, 0),
    "upper_arm_R": Vector3(-70, 0, -10), "forearm_R": Vector3(-18, 0, 0), "hand_R": Vector3(58, 0, 0),
    "upper_arm_L": Vector3(-44, 0, 8), "forearm_L": Vector3(-40, 0, 0),
    "thigh_L": Vector3(-10, 0, 0), "shin_L": Vector3(10, 0, 0),
}
const P_SERVE_A := {
    "chest": Vector3(14, 0, 8), "abdomen": Vector3(4, 0, 0), "head": Vector3(16, 0, 0),
    "upper_arm_R": Vector3(-52, 0, 16), "forearm_R": Vector3(-34, 0, 0),
    "upper_arm_L": Vector3(-6, 0, 4), "forearm_L": Vector3(-16, 0, 0),
}
const P_SERVE_B := {
    "chest": Vector3(20, 0, 10), "abdomen": Vector3(5, 0, 0), "head": Vector3(20, 0, 0),
    "upper_arm_R": Vector3(-64, 0, 18), "forearm_R": Vector3(-14, 0, 0),
    "upper_arm_L": Vector3(-6, 0, 4), "forearm_L": Vector3(-16, 0, 0),
}
const P_SERVE_INVITE := {
    "chest": Vector3(4, 4, 0), "head": Vector3(4, 6, 0),
    "upper_arm_R": Vector3(-38, 0, 22), "forearm_R": Vector3(-52, 0, 0), "hand_R": Vector3(0, 0, 0),
    "upper_arm_L": Vector3(-4, 0, 4), "forearm_L": Vector3(-12, 0, 0),
}

# ---- state
var sim_time := 0.0
var cam: Camera3D
var env: Environment
var omni: OmniLight3D
var coal_hot_mat: StandardMaterial3D
var coal_dark_mat: StandardMaterial3D
var ember_mat: ShaderMaterial
var ember_ground_mat: ShaderMaterial

var sh_sky: Shader
var sh_pig: Shader
var sh_pool: Shader
var sh_postfx: Shader
var sh_postfx_b

var rigs := {}
var pig_mat: ShaderMaterial
var pig_tris := 0
var pig_size := Vector3.ZERO
var PIG_HALF := 0.755
var PIG_BODY_Y := 0.356
var pig_table: MeshInstance3D
var pig_spit: MeshInstance3D
var spit_rig: Node3D
var pole_node: Node3D
var bolo: Node3D
var fan: Node3D
var lem_hand: Node3D
var stub_table: Node3D
var stub_spit: Node3D
var platter: Node3D
var chunks: Array = []
var extra_chunks: Array = []

var strip_rect: ColorRect
var strip_line: ColorRect
var dark_rect: ColorRect
var post_fx_mat: ShaderMaterial
var caption_nodes: Array = []
var lato_font: FontFile

var model_report := ""
var table_root: Node3D
var glue_msg := ""

# =====================================================================
#  READY
# =====================================================================
func _ready() -> void:
    var still_t := _parse_still_arg()
    _make_shaders()
    _build_environment()
    _build_world()
    _build_characters()
    _build_pig()
    _build_props()
    _build_ui()
    print(model_report)
    print("PIG tris=%d size=%.3f x %.3f x %.3f scaled_len=%.3fm" % [pig_tris, pig_size.x, pig_size.y, pig_size.z, pig_size.x * PIG_SCALE])
    print("BEN tris=%d  HELPER tris=%d" % [int(rigs["ben"]["tris"]), int(rigs["helper"]["tris"])])
    if still_t >= 0.0:
        sim_time = still_t
        _update_frame(sim_time)
        _print_still_metrics(still_t)
        set_process(false)
    else:
        _update_frame(0.0)

func _parse_still_arg() -> float:
    for a in OS.get_cmdline_user_args():
        if a.begins_with("--still="):
            return float(a.strip_edges().substr(8))
    return -1.0

func _process(delta: float) -> void:
    _update_frame(sim_time)
    sim_time += delta

func _ease(x: float) -> float:
    return smoothstep(0.0, 1.0, clampf(x, 0.0, 1.0))

func _lerp(a: float, b: float, k: float) -> float:
    return a + (b - a) * k

func _win(t: float, t0: float, t1: float) -> float:
    return clampf((t - t0) / maxf(t1 - t0, 0.0001), 0.0, 1.0)

func _pu(t: float, t0: float, t1: float) -> float:
    # 0 before t0, 1 after t1, smooth in between
    return _ease(_win(t, t0, t1))

# =====================================================================
#  SHADERS
# =====================================================================
func _make_shaders() -> void:
    sh_sky = Shader.new()
    sh_sky.code = """
shader_type sky;
void sky() {
    float h = EYEDIR.y;
    vec3 horizon = vec3(0.98, 0.46, 0.18);
    vec3 mid = vec3(0.62, 0.25, 0.42);
    vec3 low = vec3(0.24, 0.16, 0.42);
    vec3 top = vec3(0.045, 0.055, 0.17);
    vec3 c = mix(horizon, mid, smoothstep(0.0, 0.10, h));
    c = mix(c, low, smoothstep(0.06, 0.22, h));
    c = mix(c, top, smoothstep(0.18, 0.55, h));
    float sun = pow(clamp(dot(normalize(EYEDIR), normalize(vec3(0.30, 0.05, -1.0))), 0.0, 1.0), 8.0);
    c += vec3(1.0, 0.50, 0.18) * sun * 0.35;
    if (h < 0.0) {
        c = mix(horizon * 0.5, vec3(0.10, 0.075, 0.09), smoothstep(0.0, -0.18, h));
    }
    COLOR = c;
}
"""
    sh_pig = Shader.new()
    sh_pig.code = """
shader_type spatial;
uniform float roast : hint_range(0.0, 1.0) = 0.0;
uniform float seasoned : hint_range(0.0, 1.0) = 0.0;
uniform float crisp : hint_range(0.0, 1.0) = 0.0;
varying vec3 v_raw;
varying vec3 v_obj;
void vertex() {
    v_raw = vec3(UV.r, UV.g, COLOR.a);
    v_obj = VERTEX;
}
void fragment() {
    vec3 raw = pow(v_raw, vec3(2.2));
    vec3 cooked = pow(COLOR.rgb, vec3(2.2));
    float h = fract(sin(dot(floor(v_obj * 14.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float pepper = step(0.86, h);
    float garlic = 1.0 - step(0.07, h);
    raw = mix(raw, vec3(0.085, 0.055, 0.035), pepper * 0.85 * seasoned);
    raw = mix(raw, vec3(0.86, 0.80, 0.62), garlic * 0.75 * seasoned);
    raw = mix(raw, raw * vec3(1.0, 0.88, 0.78), seasoned * 0.50);
    float r = clamp(roast, 0.0, 1.0);
    vec3 alb = mix(raw, cooked, smoothstep(0.0, 1.0, r));
    alb = mix(alb, alb * vec3(1.0, 0.94, 0.84), crisp * 0.40);
    ALBEDO = alb;
    ROUGHNESS = mix(0.80, 0.42, crisp);
    SPECULAR = mix(0.30, 0.55, crisp);
}
"""
    sh_pool = Shader.new()
    sh_pool.code = """
shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, cull_disabled, shadows_disabled;
uniform vec4 color : source_color = vec4(1.0, 0.45, 0.15, 1.0);
uniform float energy = 1.0;
uniform float strength = 1.0;
void fragment() {
    vec2 p = UV * 2.0 - 1.0;
    float d = length(p);
    float a = smoothstep(1.0, 0.05, d);
    ALBEDO = color.rgb * energy * a;
    ALPHA = clamp(a * a * strength, 0.0, 1.0);
}
"""
    sh_postfx = Shader.new()
    sh_postfx.code = """
shader_type canvas_item;
uniform float u_time = 0.0;
void fragment() {
    vec2 uv = UV - vec2(0.5);
    float vig = smoothstep(0.42, 0.98, length(uv * vec2(1.0, 1.22)));
    float grain = fract(sin(dot(UV * vec2(1080.0, 1920.0) + u_time * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
    float g = (grain - 0.5) * 0.012;
    COLOR = vec4(vec3(0.015, 0.016, 0.045) * vig + vec3(g), vig * 0.50 + abs(g) * 0.5);
}
"""

# =====================================================================
#  ENVIRONMENT / LIGHTS
# =====================================================================
func _build_environment() -> void:
    cam = Camera3D.new()
    cam.fov = 44.0
    cam.near = 0.05
    cam.far = 80.0
    add_child(cam)
    cam.current = true

    env = Environment.new()
    var sky := Sky.new()
    var sky_mat := ShaderMaterial.new()
    sky_mat.shader = sh_sky
    sky.sky_material = sky_mat
    env.background_mode = Environment.BG_SKY
    env.sky = sky
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    env.ambient_light_color = Color("#565A8A")
    env.ambient_light_energy = 0.52
    env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
    env.glow_enabled = true
    env.glow_intensity = 0.32
    env.glow_bloom = 0.04
    env.glow_hdr_threshold = 1.0
    env.glow_strength = 1.0
    env.fog_enabled = true
    env.fog_mode = Environment.FOG_MODE_DEPTH
    env.fog_light_color = Color("#7A4A58")
    env.fog_light_energy = 0.9
    env.fog_depth_begin = 9.0
    env.fog_depth_end = 34.0
    env.fog_depth_curve = 0.9
    env.fog_sky_affect = 0.0
    var we := WorldEnvironment.new()
    we.environment = env
    add_child(we)

    # warm key (low sunset sun from front-left-above), casts shadows
    var key := DirectionalLight3D.new()
    key.basis = Basis.looking_at(Vector3(0.42, -0.58, -0.70).normalized(), Vector3.UP)
    key.light_color = Color("#FFD2A0")
    key.light_energy = 1.05
    key.shadow_enabled = true
    key.shadow_blur = 1.6
    key.shadow_opacity = 0.86
    key.shadow_bias = 0.08
    key.shadow_normal_bias = 2.6
    key.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
    key.directional_shadow_max_distance = 20.0
    add_child(key)

    # cool fill from front-right
    var fill := DirectionalLight3D.new()
    fill.basis = Basis.looking_at(Vector3(-0.62, -0.26, -0.58).normalized(), Vector3.UP)
    fill.light_color = Color("#7E88D8")
    fill.light_energy = 0.34
    fill.shadow_enabled = false
    add_child(fill)

    # cool rim from behind-right-above
    var rim := DirectionalLight3D.new()
    rim.basis = Basis.looking_at(Vector3(-0.36, -0.46, 0.80).normalized(), Vector3.UP)
    rim.light_color = Color("#8FA8FF")
    rim.light_energy = 0.78
    rim.shadow_enabled = false
    add_child(rim)

    # ember light inside the pit
    omni = OmniLight3D.new()
    omni.position = PIT_POS + Vector3(0.05, 0.62, 0.10)
    omni.light_color = Color("#FF7C2E")
    omni.light_energy = 2.6
    omni.omni_range = 4.5
    omni.omni_attenuation = 1.3
    omni.shadow_enabled = false
    add_child(omni)

# =====================================================================
#  MESH HELPERS
# =====================================================================
func _std(col: Color, rough := 0.85, spec := 0.3, emis := Color(0, 0, 0), emis_e := 0.0, metal := 0.0) -> StandardMaterial3D:
    var m := StandardMaterial3D.new()
    m.albedo_color = col
    m.roughness = rough
    m.metallic_specular = spec
    m.metallic = metal
    if emis_e > 0.0:
        m.emission_enabled = true
        m.emission = emis
        m.emission_energy_multiplier = emis_e
    return m

func _box(parent: Node, size: Vector3, pos: Vector3, mat: Material, rot_deg := Vector3.ZERO) -> MeshInstance3D:
    var bm := BoxMesh.new()
    bm.size = size
    var mi := MeshInstance3D.new()
    mi.mesh = bm
    mi.material_override = mat
    mi.position = pos
    mi.rotation_degrees = rot_deg
    parent.add_child(mi)
    return mi

func _add_cyl(parent: Node, a: Vector3, b: Vector3, r: float, mat: Material, sides := 6) -> MeshInstance3D:
    var d := b - a
    var ln := d.length()
    var cm := CylinderMesh.new()
    cm.top_radius = r
    cm.bottom_radius = r
    cm.height = ln
    cm.radial_segments = sides
    cm.rings = 0
    var mi := MeshInstance3D.new()
    mi.mesh = cm
    mi.material_override = mat
    var dir := d / ln
    var nd := Node3D.new()
    nd.position = a
    var up := Vector3.UP
    if dir.dot(up) > 0.9999:
        pass
    elif dir.dot(up) < -0.9999:
        nd.rotation_degrees = Vector3(180, 0, 0)
    else:
        var axis := up.cross(dir).normalized()
        nd.basis = Basis(axis, up.angle_to(dir))
    parent.add_child(nd)
    mi.position = Vector3(0, ln * 0.5, 0)
    nd.add_child(mi)
    return mi

func _plane(parent: Node, sx: float, sz: float, pos: Vector3, mat: Material, yaw_deg := 0.0) -> MeshInstance3D:
    var pm := PlaneMesh.new()
    pm.size = Vector2(sx, sz)
    var mi := MeshInstance3D.new()
    mi.mesh = pm
    mi.material_override = mat
    mi.position = pos
    mi.rotation_degrees = Vector3(0, yaw_deg, 0)
    mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    parent.add_child(mi)
    return mi

func _disc_mesh(radius: float, sides: int, col: Color) -> ArrayMesh:
    var verts := PackedVector3Array()
    var norms := PackedVector3Array()
    var cols := PackedColorArray()
    for i in range(sides):
        var a0 := float(i) / float(sides) * TAU
        var a1 := float(i + 1) / float(sides) * TAU
        verts.append(Vector3.ZERO)
        verts.append(Vector3(cos(a0) * radius, 0, sin(a0) * radius))
        verts.append(Vector3(cos(a1) * radius, 0, sin(a1) * radius))
        for k in range(3):
            norms.append(Vector3.UP)
            cols.append(col)
    var arr := []
    arr.resize(Mesh.ARRAY_MAX)
    arr[Mesh.ARRAY_VERTEX] = verts
    arr[Mesh.ARRAY_NORMAL] = norms
    arr[Mesh.ARRAY_COLOR] = cols
    var m := ArrayMesh.new()
    m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
    return m

# =====================================================================
#  WORLD (ground, fence, hut, pit, stands, table, leaves)
# =====================================================================
var mat_ground: StandardMaterial3D
var mat_wood: StandardMaterial3D
var mat_wood_dark: StandardMaterial3D
var mat_bamboo: StandardMaterial3D
var mat_bamboo_dark: StandardMaterial3D
var mat_leaf_a: StandardMaterial3D
var mat_leaf_b: StandardMaterial3D
var mat_leaf_rib: StandardMaterial3D

func _build_world() -> void:
    mat_ground = _std(Color("#6b5240"), 1.0, 0.15)
    mat_wood = _std(Color("#8a5d3b"), 0.85, 0.25)
    mat_wood_dark = _std(Color("#5e3d26"), 0.9, 0.2)
    mat_bamboo = _std(Color("#c8b169"), 0.75, 0.35)
    mat_bamboo_dark = _std(Color("#a4894a"), 0.8, 0.3)
    mat_leaf_a = _std(Color("#3c8a3e"), 0.7, 0.35)
    mat_leaf_b = _std(Color("#4ca048"), 0.7, 0.35)
    mat_leaf_rib = _std(Color("#74bd5c"), 0.7, 0.3)
    mat_leaf_a.cull_mode = BaseMaterial3D.CULL_DISABLED
    mat_leaf_b.cull_mode = BaseMaterial3D.CULL_DISABLED
    mat_leaf_rib.cull_mode = BaseMaterial3D.CULL_DISABLED

    # dirt ground
    var gm := PlaneMesh.new()
    gm.size = Vector2(60, 60)
    var gmi := MeshInstance3D.new()
    gmi.mesh = gm
    gmi.material_override = mat_ground
    gmi.position = Vector3(0, 0, -6)
    gmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    add_child(gmi)

    # ---- bamboo fence at z = -2.45, x from -4.4 to 1.5
    var fence_cols := [_std(Color("#93a35c"), 0.8, 0.3), _std(Color("#7f9150"), 0.8, 0.3), _std(Color("#b3a068"), 0.8, 0.3)]
    var i := 0
    var fx := -4.4
    while fx <= 1.55:
        var h := 1.56 + 0.10 * sin(fx * 2.9) + 0.06 * sin(fx * 7.3 + 1.0)
        var m: Material = fence_cols[i % 3]
        _add_cyl(self, Vector3(fx, 0.0, -2.45), Vector3(fx, h, -2.48 + 0.02 * sin(fx * 5.0)), 0.046, m, 6)
        fx += 0.155
        i += 1
    _add_cyl(self, Vector3(-4.4, 0.48, -2.39), Vector3(1.6, 0.48, -2.39), 0.036, mat_bamboo_dark, 6)
    _add_cyl(self, Vector3(-4.4, 1.16, -2.39), Vector3(1.6, 1.16, -2.39), 0.036, mat_bamboo_dark, 6)

    # ---- nipa hut silhouette (right-back) with a warm lit window
    var hut := Node3D.new()
    hut.position = Vector3(3.35, 0, -4.3)
    add_child(hut)
    var mat_hut := _std(Color("#5c4630"), 0.95, 0.15)
    var mat_thatch := _std(Color("#3a2a1e"), 0.95, 0.12)
    var mat_dark := _std(Color("#241a13"), 0.95, 0.1)
    var mat_window := _std(Color("#ffb45c"), 0.6, 0.2, Color("#ffae55"), 2.2)
    for sx in [-0.85, 0.85]:
        for sz in [-0.6, 0.6]:
            _box(hut, Vector3(0.11, 0.42, 0.11), Vector3(sx, 0.21, sz), mat_dark)
    _box(hut, Vector3(1.9, 1.22, 1.3), Vector3(0, 0.42 + 0.61, 0), mat_hut)
    _box(hut, Vector3(0.44, 0.5, 0.04), Vector3(-0.22, 1.16, 0.67), mat_window)
    _box(hut, Vector3(0.42, 0.92, 0.04), Vector3(0.48, 0.88, 0.67), mat_dark)
    var pr := PrismMesh.new()
    pr.size = Vector3(2.85, 1.35, 1.95)
    pr.left_to_right = 0.5
    var pmi := MeshInstance3D.new()
    pmi.mesh = pr
    pmi.material_override = mat_thatch
    pmi.position = Vector3(0, 1.64 + 0.675, 0.0)
    hut.add_child(pmi)
    _box(hut, Vector3(0.14, 0.1, 2.0), Vector3(0, 2.98, 0), mat_dark)

    # ---- banana plant (left-back)
    var plant := Node3D.new()
    plant.position = Vector3(-2.15, 0, -2.0)
    add_child(plant)
    var mat_trunk := _std(Color("#6a5a3e"), 0.9, 0.15)
    var mat_pleaf := _std(Color("#4a8438"), 0.85, 0.2)
    mat_pleaf.cull_mode = BaseMaterial3D.CULL_DISABLED
    _add_cyl(plant, Vector3(0, 0, 0), Vector3(0.08, 1.35, 0.0), 0.085, mat_trunk, 6)
    for k in range(6):
        var ang := float(k) * 61.0 + 10.0
        var pm2 := PlaneMesh.new()
        pm2.size = Vector2(0.34, 1.05)
        var lmi := MeshInstance3D.new()
        lmi.mesh = pm2
        lmi.material_override = mat_pleaf
        var pivot := Node3D.new()
        pivot.position = Vector3(0.08, 1.35, 0.0)
        pivot.rotation_degrees = Vector3(0, ang, 0)
        plant.add_child(pivot)
        lmi.position = Vector3(0, 0.18, -0.55)
        lmi.rotation_degrees = Vector3(-68 + 8.0 * sin(float(k) * 1.9), 0, 0)
        pivot.add_child(lmi)

    # ---- charcoal pit
    var mat_brick := _std(Color("#7c4a38"), 0.9, 0.2)
    var mat_brick_d := _std(Color("#5e372b"), 0.92, 0.2)
    _box(self, Vector3(0.86, 0.28, 0.62), PIT_POS + Vector3(0, 0.14, 0), mat_brick)
    _box(self, Vector3(0.94, 0.06, 0.70), PIT_POS + Vector3(0, 0.30, 0), mat_brick_d)
    # brick studs on the front face
    for r in range(2):
        for c in range(5):
            var bx := -0.32 + float(c) * 0.16 + (0.08 if r == 1 else 0.0)
            var bm := _box(self, Vector3(0.128, 0.082, 0.03), PIT_POS + Vector3(bx, 0.085 + float(r) * 0.105, 0.322), mat_brick if (r + c) % 2 == 0 else mat_brick_d)
            bm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    # side studs (both x faces)
    for side in [-1.0, 1.0]:
        for r in range(2):
            for c in range(3):
                var bz := -0.20 + float(c) * 0.20 + (0.10 if r == 1 else 0.0)
                var sm := _box(self, Vector3(0.03, 0.082, 0.16), PIT_POS + Vector3(0.441 * side, 0.085 + float(r) * 0.105, bz), mat_brick_d if (r + c) % 2 == 0 else mat_brick)
                sm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    # embers
    coal_hot_mat = _std(Color("#2a1c16"), 0.9, 0.2, Color("#ff5a18"), 2.8)
    coal_dark_mat = _std(Color("#1e1614"), 0.9, 0.2, Color("#b8360e"), 1.0)
    var coals := [
        Vector3(-0.26, 0, -0.10), Vector3(-0.12, 0, 0.09), Vector3(0.02, 0, -0.13), Vector3(0.16, 0, 0.05),
        Vector3(0.28, 0, -0.06), Vector3(-0.05, 0, -0.02), Vector3(0.10, 0, 0.15), Vector3(-0.20, 0, 0.14),
        Vector3(0.24, 0, 0.13), Vector3(0.0, 0, 0.0), Vector3(-0.30, 0, 0.03),
    ]
    for ci in range(coals.size()):
        var cp: Vector3 = PIT_POS + Vector3(coals[ci].x, 0.362, coals[ci].z)
        var cb := BoxMesh.new()
        cb.size = Vector3(0.115, 0.062, 0.10)
        var cmi := MeshInstance3D.new()
        cmi.mesh = cb
        cmi.material_override = coal_hot_mat if ci % 2 == 0 else coal_dark_mat
        cmi.position = cp
        cmi.rotation_degrees = Vector3(0, float(ci) * 37.0, float(ci) * 11.0)
        cmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
        add_child(cmi)
    # ember light discs (additive)
    ember_mat = ShaderMaterial.new()
    ember_mat.shader = sh_pool
    ember_mat.set_shader_parameter("color", Color(1.0, 0.42, 0.12))
    ember_mat.set_shader_parameter("energy", 1.9)
    ember_mat.set_shader_parameter("strength", 0.95)
    ember_mat.render_priority = 1
    _plane(self, 0.84, 0.60, PIT_POS + Vector3(0, 0.341, 0), ember_mat)
    ember_ground_mat = ShaderMaterial.new()
    ember_ground_mat.shader = sh_pool
    ember_ground_mat.set_shader_parameter("color", Color(1.0, 0.45, 0.16))
    ember_ground_mat.set_shader_parameter("energy", 0.55)
    ember_ground_mat.set_shader_parameter("strength", 0.55)
    _plane(self, 2.6, 1.9, Vector3(PIT_POS.x, 0.012, PIT_POS.z + 0.15), ember_ground_mat)

    # ---- two bamboo spit stands
    for dx in [-STAND_DX, STAND_DX]:
        var sx: float = SPIT_X + dx
        _add_cyl(self, Vector3(sx - 0.17, 0.0, SPIT_Z), Vector3(sx, 0.735, SPIT_Z), 0.034, mat_bamboo, 6)
        _add_cyl(self, Vector3(sx + 0.17, 0.0, SPIT_Z), Vector3(sx, 0.735, SPIT_Z), 0.034, mat_bamboo, 6)
        _add_cyl(self, Vector3(sx, 0.742, SPIT_Z - 0.22), Vector3(sx, 0.742, SPIT_Z + 0.22), 0.036, mat_bamboo_dark, 6)
        _add_cyl(self, Vector3(sx, 0.036, SPIT_Z - 0.20), Vector3(sx, 0.036, SPIT_Z + 0.20), 0.034, mat_bamboo_dark, 6)

    # ---- wooden table (hidden in the pit close shots 4-5)
    table_root = Node3D.new()
    add_child(table_root)
    _box(table_root, Vector3(TABLE_W, 0.07, TABLE_D), TABLE_C + Vector3(0, TABLE_TOP - 0.035, 0), mat_wood)
    for lx in [-0.5, 0.5]:
        for lz in [-0.5, 0.5]:
            var lp := TABLE_C + Vector3(lx * (TABLE_W - 0.24), 0.0, lz * (TABLE_D - 0.16))
            _add_cyl(table_root, lp, lp + Vector3(0, TABLE_TOP - 0.07, 0), 0.042, mat_wood_dark, 6)
    _box(table_root, Vector3(TABLE_W - 0.3, 0.06, 0.05), TABLE_C + Vector3(0, TABLE_TOP - 0.12, TABLE_D * 0.5 - 0.10), mat_wood_dark)
    _box(table_root, Vector3(TABLE_W - 0.3, 0.06, 0.05), TABLE_C + Vector3(0, TABLE_TOP - 0.12, -TABLE_D * 0.5 + 0.10), mat_wood_dark)

    # ---- flat green banana-leaf quads on the table (+ midribs)
    var leaves := [
        [Vector3(-0.56, 0.0, 0.05), 0.86, 0.44, 6.0, mat_leaf_a],
        [Vector3(-0.10, 0.0, 0.09), 0.66, 0.42, -9.0, mat_leaf_b],
        [Vector3(0.24, 0.0, 0.02), 0.52, 0.38, 12.0, mat_leaf_a],
    ]
    for lf in leaves:
        var lp: Vector3 = lf[0]
        var sx: float = lf[1]
        var sz: float = lf[2]
        var yaw: float = lf[3]
        var lm: Material = lf[4]
        var base := Vector3(lp.x, TABLE_TOP + 0.004, lp.z)
        _plane(table_root, sx, sz, base, lm, yaw)
        _plane(table_root, sx * 0.96, 0.018, base + Vector3(0, 0.002, 0), mat_leaf_rib, yaw)

    # ---- firewood pile (front right) and a basket of charcoal / kindling (back left)
    var mat_bark := _std(Color("#6e4a30"), 0.95, 0.15)
    var wood_pts := [Vector3(1.68, 0.07, -0.42), Vector3(1.80, 0.07, -0.36), Vector3(1.62, 0.07, -0.30), Vector3(1.74, 0.20, -0.38), Vector3(1.68, 0.20, -0.30), Vector3(1.71, 0.32, -0.34)]
    for wp in wood_pts:
        var wd := Vector3(0.95, 0.05, 0.22).normalized()
        var wl := 0.5
        var q0: Vector3 = wp - wd * wl * 0.5
        _add_cyl(self, q0, q0 + wd * wl, 0.072, mat_bark, 6)
    var mat_basket := _std(Color("#5e4a30"), 0.9, 0.2)
    _add_cyl(self, Vector3(-1.42, 0.0, -0.62), Vector3(-1.42, 0.42, -0.62), 0.21, mat_basket, 8)
    _add_cyl(self, Vector3(-1.42, 0.42, -0.62), Vector3(-1.42, 0.46, -0.62), 0.235, mat_wood_dark, 8)

# =====================================================================
#  CHARACTERS (Mang Ben GLB loaded twice: Mang Ben 1.0, Helper 0.92 + shirt tint)
# =====================================================================
func _load_character(scale_f: float, shirt_col: Color, is_ben: bool) -> Dictionary:
    var doc := GLTFDocument.new()
    var state := GLTFState.new()
    var err := doc.append_from_file(GLB_PATH, state)
    if err != OK:
        push_error("GLB load failed (%d): %s" % [err, GLB_PATH])
    var model := doc.generate_scene(state) as Node3D
    var root := Node3D.new()
    root.name = "ben_root" if is_ben else "helper_root"
    add_child(root)
    root.add_child(model)
    model.scale = Vector3.ONE * scale_f

    var found := {}
    var st: Array = [model]
    var mesh_count := 0
    while st.size() > 0:
        var n: Node = st.pop_back()
        for c in n.get_children():
            st.append(c)
        found[String(n.name)] = n
        if n is MeshInstance3D:
            mesh_count += 1
    var joints := {}
    var rest := {}
    for jn in JOINT_NAMES:
        if found.has(jn):
            joints[jn] = found[jn]
            rest[jn] = (found[jn] as Node3D).quaternion
    var faces := {}
    for fn in FACE_NAMES:
        if found.has(fn) and found[fn] is MeshInstance3D:
            faces[fn] = found[fn]
    # shirt tint / trim via materials
    var seen := {}
    var tri_total := 0
    for k in found.keys():
        var n2 = found[k]
        if n2 is MeshInstance3D:
            var mi := n2 as MeshInstance3D
            if mi.mesh != null:
                for si in range(mi.mesh.get_surface_count()):
                    var arr = mi.mesh.surface_get_arrays(si)
                    var idx = arr[Mesh.ARRAY_INDEX]
                    if idx != null and (idx as PackedInt32Array).size() > 0:
                        tri_total += int((idx as PackedInt32Array).size() / 3)
                    else:
                        tri_total += int((arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3)
                    var sm = mi.mesh.surface_get_material(si)
                    if sm is StandardMaterial3D and String((sm as StandardMaterial3D).resource_name) == "tank_top":
                        var tm := sm as StandardMaterial3D
                        if not seen.has(tm) and tm.resource_name == "tank_top":
                            pass
                        if is_ben:
                            tm.albedo_color = Color(tm.albedo_color.r * 0.94, tm.albedo_color.g * 0.94, tm.albedo_color.b * 0.94, tm.albedo_color.a)
                        else:
                            var nm := tm.duplicate() as StandardMaterial3D
                            nm.resource_name = "tank_top_helper"
                            nm.albedo_color = shirt_col
                            nm.roughness = 0.95
                            mi.mesh.surface_set_material(si, nm)
    model_report += "GLB %s: nodes=%d meshes=%d triangles=%d joints=%d/17 faces=%d scale=%.2f\n" % [
        "ben" if is_ben else "helper", found.size(), mesh_count, tri_total, joints.size(), faces.size(), scale_f]
    var rig := {"root": root, "model": model, "joints": joints, "rest": rest, "faces": faces, "tris": tri_total, "scale": scale_f}
    _set_face(rig, "face_neutral")
    return rig

func _build_characters() -> void:
    rigs["ben"] = _load_character(1.0, Color("#F3F0E7"), true)
    rigs["helper"] = _load_character(0.92, Color("#2f868c"), false)

func _set_face(rig: Dictionary, face: String) -> void:
    var faces: Dictionary = rig["faces"]
    for k in faces.keys():
        (faces[k] as Node3D).visible = (k == face)

func _apply_pose(rig: Dictionary, pose: Dictionary) -> void:
    var joints: Dictionary = rig["joints"]
    var rest: Dictionary = rig["rest"]
    for jn in joints.keys():
        var n: Node3D = joints[jn]
        var e: Vector3 = pose.get(jn, Vector3.ZERO)
        var q: Quaternion = rest[jn]
        if e.x != 0.0 or e.y != 0.0 or e.z != 0.0:
            q = q * Quaternion.from_euler(Vector3(deg_to_rad(e.x), deg_to_rad(e.y), deg_to_rad(e.z)))
        n.quaternion = q

func _pose_lerp(a: Dictionary, b: Dictionary, k: float) -> Dictionary:
    var out := {}
    for key in a.keys():
        var va: Vector3 = a[key]
        var vb: Vector3 = b.get(key, Vector3.ZERO)
        out[key] = va.lerp(vb, k)
    for key in b.keys():
        if not a.has(key):
            var vb2: Vector3 = b[key]
            out[key] = Vector3.ZERO.lerp(vb2, k)
    return out

func _pose_add(pose: Dictionary, bone: String, extra: Vector3) -> Dictionary:
    var out := pose.duplicate()
    var cur: Vector3 = out.get(bone, Vector3.ZERO)
    out[bone] = cur + extra
    return out

# Place a rig so its hands (mid point of hand_L/hand_R, or one hand) land on target (world).
# Root height is clamped near the ground; glue_msg records the residual for still metrics.
func _set_rig_glue(rig: Dictionary, yaw_deg: float, pose: Dictionary, face: String, target: Vector3, hand := "mid") -> Vector3:
    var root: Node3D = rig["root"]
    root.rotation_degrees = Vector3(0, yaw_deg, 0)
    root.position = Vector3.ZERO
    _apply_pose(rig, pose)
    _set_face(rig, face)
    var joints: Dictionary = rig["joints"]
    var hp: Vector3
    if hand == "mid":
        hp = ((joints["hand_L"] as Node3D).global_position + (joints["hand_R"] as Node3D).global_position) * 0.5
    else:
        hp = (joints[hand] as Node3D).global_position
    var want := target - hp
    want.y = clampf(want.y, -0.05, 0.01)
    root.position = want
    var err := want - (target - hp)
    glue_msg += " [%s yaw%.0f %s root=(%.2f,%.2f,%.2f) err=%.3f]" % [String(rig["root"].name), yaw_deg, hand, want.x, want.y, want.z, err.length()]
    return want

func _set_rig(rig: Dictionary, pos: Vector3, yaw_deg: float, pose: Dictionary, face: String) -> void:
    var root: Node3D = rig["root"]
    root.position = pos
    root.rotation_degrees = Vector3(0, yaw_deg, 0)
    _apply_pose(rig, pose)
    _set_face(rig, face)

func _nod(t: float, t0: float, dur := 0.55) -> float:
    var s := _win(t, t0, t0 + dur)
    if s <= 0.0 or s >= 1.0:
        return 0.0
    return sin(s * PI)

# =====================================================================
#  PIG + SPIT
# =====================================================================
func _build_pig() -> void:
    var built: Dictionary = PigMesh.build()
    pig_tris = int(built["tris"])
    pig_size = built["size"]
    PIG_HALF = pig_size.x * PIG_SCALE * 0.5
    PIG_BODY_Y = PIG_BODY_M * PIG_SCALE
    var mesh: ArrayMesh = built["mesh"]
    pig_mat = ShaderMaterial.new()
    pig_mat.shader = sh_pig
    pig_mat.set_shader_parameter("roast", 0.0)
    pig_mat.set_shader_parameter("seasoned", 0.0)
    pig_mat.set_shader_parameter("crisp", 0.0)

    spit_rig = Node3D.new()
    add_child(spit_rig)
    pig_spit = MeshInstance3D.new()
    pig_spit.mesh = mesh
    pig_spit.material_override = pig_mat
    pig_spit.scale = Vector3.ONE * PIG_SCALE
    pig_spit.position = Vector3(0, -PIG_BODY_Y, 0)
    spit_rig.add_child(pig_spit)

    pig_table = MeshInstance3D.new()
    pig_table.mesh = mesh
    pig_table.material_override = pig_mat
    pig_table.scale = Vector3.ONE * PIG_SCALE
    add_child(pig_table)
    pig_table.position = Vector3(TABLE_C.x, TABLE_TOP, TABLE_C.z)

    # bamboo spit pole with node rings and a crank handle at the left end
    pole_node = Node3D.new()
    spit_rig.add_child(pole_node)
    _add_cyl(pole_node, Vector3(-POLE_HALF, 0, 0), Vector3(POLE_HALF, 0, 0), 0.030, mat_bamboo, 8)
    for px in [-0.62, -0.18, 0.30, 0.74]:
        _add_cyl(pole_node, Vector3(px - 0.014, 0, 0), Vector3(px + 0.014, 0, 0), 0.036, mat_bamboo_dark, 8)
    _add_cyl(pole_node, Vector3(-POLE_HALF, 0, 0), Vector3(-POLE_HALF, CRANK_R, 0), 0.023, mat_bamboo_dark, 6)
    _add_cyl(pole_node, Vector3(-POLE_HALF - 0.03, CRANK_R, 0), Vector3(-POLE_HALF + 0.17, CRANK_R, 0), 0.022, mat_bamboo, 6)

func crank_grip_world(rig_pos: Vector3, phi: float) -> Vector3:
    return rig_pos + Vector3(-POLE_HALF + 0.07, CRANK_R * cos(phi), CRANK_R * sin(phi))

# =====================================================================
#  PROPS (bolo, fan, lemongrass, platter, chunks)
# =====================================================================
func _make_lemongrass(parent: Node, origin: Vector3, dir: Vector3, stalk_len: float, r: float, spread: float) -> Node3D:
    var node := Node3D.new()
    parent.add_child(node)
    var mat := _std(Color("#c9d062"), 0.7, 0.3)
    var mat2 := _std(Color("#e3e07e"), 0.7, 0.3)
    var offs := [Vector3(0, 0, 0), Vector3(0.9, 0.5, 0.8), Vector3(-0.8, 0.6, -0.7), Vector3(0.5, -0.5, -0.9)]
    var d0 := dir.normalized()
    for i in range(offs.size()):
        var o: Vector3 = offs[i]
        var a: Vector3 = origin + Vector3(o.z, o.x, o.y) * spread * 0.5
        var d: Vector3 = (d0 + Vector3(o.y, o.x, o.z) * 0.16).normalized()
        _add_cyl(node, a, a + d * stalk_len, r, mat if i % 2 == 0 else mat2, 6)
    return node

func _fan_mesh(radius: float, sides: int) -> ArrayMesh:
    var verts := PackedVector3Array()
    var norms := PackedVector3Array()
    var cols := PackedColorArray()
    var c_a := Color("#d6b26a")
    var c_b := Color("#b8924c")
    for i in range(sides):
        var a0 := float(i) / float(sides) * TAU
        var a1 := float(i + 1) / float(sides) * TAU
        var col := c_a if i % 2 == 0 else c_b
        verts.append(Vector3(0, 0, 0))
        verts.append(Vector3(cos(a0) * radius, sin(a0) * radius, 0))
        verts.append(Vector3(cos(a1) * radius, sin(a1) * radius, 0))
        for k in range(3):
            norms.append(Vector3(0, 0, 1))
            cols.append(col)
    var arr := []
    arr.resize(Mesh.ARRAY_MAX)
    arr[Mesh.ARRAY_VERTEX] = verts
    arr[Mesh.ARRAY_NORMAL] = norms
    arr[Mesh.ARRAY_COLOR] = cols
    var m := ArrayMesh.new()
    m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
    return m

func _build_props() -> void:
    # ---- bolo (Mang Ben's right hand)
    var hand_r: Node3D = (rigs["ben"]["joints"] as Dictionary)["hand_R"]
    bolo = Node3D.new()
    hand_r.add_child(bolo)
    var mat_steel := _std(Color("#ccd2dc"), 0.3, 0.6, Color(0, 0, 0), 0.0, 0.65)
    _add_cyl(bolo, Vector3(0, 0.06, 0.055), Vector3(0, -0.10, 0.055), 0.020, mat_wood_dark, 6)
    var blade := _box(bolo, Vector3(0.014, 0.40, 0.085), Vector3(0, -0.29, 0.07), mat_steel)
    blade.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
    _box(bolo, Vector3(0.022, 0.03, 0.10), Vector3(0, -0.10, 0.065), mat_bamboo_dark)

    # ---- hand fan (Helper's left hand, shot 4)
    var h_hand_l: Node3D = (rigs["helper"]["joints"] as Dictionary)["hand_L"]
    fan = Node3D.new()
    h_hand_l.add_child(fan)
    _add_cyl(fan, Vector3(0, 0.05, 0.055), Vector3(0, -0.12, 0.055), 0.013, mat_wood_dark, 6)
    var fmat := StandardMaterial3D.new()
    fmat.vertex_color_use_as_albedo = true
    fmat.vertex_color_is_srgb = true
    fmat.roughness = 0.8
    fmat.metallic_specular = 0.2
    fmat.cull_mode = BaseMaterial3D.CULL_DISABLED
    var fmi := MeshInstance3D.new()
    fmi.mesh = _fan_mesh(0.175, 10)
    fmi.material_override = fmat
    fmi.position = Vector3(0, -0.28, 0.058)
    fan.add_child(fmi)

    # ---- lemongrass in Mang Ben's right hand (shot 2 stuffing)
    lem_hand = _make_lemongrass(hand_r, Vector3(0, 0.06, 0.075), Vector3(0, -1, 0.12), 0.46, 0.011, 0.035)

    # ---- lemongrass stub poking out of the pig's rear (model units; inherited scale)
    stub_table = _make_lemongrass(pig_table, Vector3(-1.72, 0.70, 0.30), Vector3(-1.0, -0.12, 0.38), 0.66, 0.026, 0.06)
    stub_spit = _make_lemongrass(pig_spit, Vector3(-1.72, 0.70, 0.30), Vector3(-1.0, -0.12, 0.38), 0.66, 0.026, 0.06)

    # ---- banana-leaf platter on the table (shot 6)
    platter = Node3D.new()
    platter.position = PLATTER_POS
    add_child(platter)
    var pmat := _std(Color("#4f9e45"), 0.65, 0.35)
    pmat.cull_mode = BaseMaterial3D.CULL_DISABLED
    var cm := CylinderMesh.new()
    cm.top_radius = 0.25
    cm.bottom_radius = 0.24
    cm.height = 0.016
    cm.radial_segments = 10
    var pmi := MeshInstance3D.new()
    pmi.mesh = cm
    pmi.material_override = pmat
    pmi.position = Vector3(0, 0.008, 0)
    platter.add_child(pmi)
    var rib := _plane(platter, 0.46, 0.02, Vector3(0, 0.018, 0), mat_leaf_rib, 20.0)
    rib.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

    # ---- three chopped pieces that arc from the pig to the platter
    var mat_chunk := _std(Color("#b9641f"), 0.5, 0.5)
    var mat_chunk2 := _std(Color("#cf8a3e"), 0.55, 0.45)
    var sizes := [Vector3(0.14, 0.09, 0.12), Vector3(0.12, 0.10, 0.11), Vector3(0.13, 0.08, 0.13)]
    for i in range(3):
        var cmesh := BoxMesh.new()
        cmesh.size = sizes[i]
        var cmi := MeshInstance3D.new()
        cmi.mesh = cmesh
        cmi.material_override = mat_chunk if i != 1 else mat_chunk2
        cmi.rotation_degrees = Vector3(12 + i * 9, 25 + i * 40, 6 + i * 7)
        add_child(cmi)
        chunks.append(cmi)

# =====================================================================
#  UI (top caption strip, Lato, word-by-word fade, post fx, global fade)
# =====================================================================
func _build_ui() -> void:
    var cl := CanvasLayer.new()
    add_child(cl)

    var fx_rect := ColorRect.new()
    fx_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
    fx_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
    post_fx_mat = ShaderMaterial.new()
    post_fx_mat.shader = sh_postfx
    fx_rect.material = post_fx_mat
    cl.add_child(fx_rect)

    strip_rect = ColorRect.new()
    strip_rect.position = Vector2(0.0, 0.0)
    strip_rect.size = Vector2(1080.0, STRIP_TOP_H)
    strip_rect.color = COL_STRIP
    strip_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
    cl.add_child(strip_rect)
    strip_line = ColorRect.new()
    strip_line.position = Vector2(0.0, STRIP_TOP_H - 3.0)
    strip_line.size = Vector2(1080.0, 3.0)
    strip_line.color = COL_STRIP_LINE
    strip_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
    cl.add_child(strip_line)

    lato_font = FontFile.new()
    var err := lato_font.load_dynamic_font("res://fonts/Lato-Regular.ttf")
    if err != OK:
        push_error("Failed to load Lato-Regular.ttf: %s" % err)

    for cap_i in range(CAPTIONS.size()):
        var cap: Dictionary = CAPTIONS[cap_i]
        var vbox := VBoxContainer.new()
        vbox.position = Vector2(0.0, 0.0)
        vbox.size = Vector2(1080.0, STRIP_TOP_H)
        vbox.alignment = BoxContainer.ALIGNMENT_CENTER
        vbox.add_theme_constant_override("separation", 6)
        vbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
        vbox.visible = false
        cl.add_child(vbox)
        var words := []
        var wi := 0
        var fs := 54
        for ln in cap["lines"]:
            if String(ln).length() > 24:
                fs = 50
        for ln in cap["lines"]:
            var hbox := HBoxContainer.new()
            hbox.alignment = BoxContainer.ALIGNMENT_CENTER
            hbox.add_theme_constant_override("separation", 15)
            hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
            vbox.add_child(hbox)
            for w in String(ln).split(" "):
                var lbl := Label.new()
                lbl.text = w
                lbl.add_theme_font_override("font", lato_font)
                lbl.add_theme_font_size_override("font_size", fs)
                lbl.add_theme_color_override("font_color", COL_CAPTION)
                lbl.modulate.a = 0.0
                hbox.add_child(lbl)
                words.append({"label": lbl, "t0": float(wi) * 0.085})
                wi += 1
        caption_nodes.append({"vbox": vbox, "words": words, "start": float(cap["start"]), "end": float(cap["end"])})

    dark_rect = ColorRect.new()
    dark_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
    dark_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
    dark_rect.color = Color(COL_BG.r, COL_BG.g, COL_BG.b, 0.0)
    cl.add_child(dark_rect)

# =====================================================================
#  PER-FRAME UPDATE (pure function of t)
# =====================================================================
func _update_frame(t: float) -> void:
    _update_camera(t)
    _update_world(t)
    _update_ui(t)

func _update_camera(t: float) -> void:
    var target := Vector3(0.0, 1.03, 0.0)
    var dist := 6.1
    var az := -3.0
    var cam_y := 1.5
    if t < T_S1:
        # shot 1: wide, Lift
        var s := _ease(t / T_S1)
        target = Vector3(0.0, 1.04, 0.0)
        dist = _lerp(6.2, 5.9, s)
        az = _lerp(-4.0, -1.5, s)
        cam_y = 1.5
    elif t < T_S2:
        # shot 2: medium wide, Season
        var s := _ease((t - T_S1) / (T_S2 - T_S1))
        target = Vector3(_lerp(-0.11, -0.09, s), 1.27, 0.0)
        dist = _lerp(5.08, 4.92, s)
        az = _lerp(-13.0, -8.0, s)
        cam_y = 1.46
    elif t < T_S3:
        # shot 3: medium, Skewer (pans with the carry)
        var s := _ease((t - 10.9) / 1.55)
        target = Vector3(_lerp(-0.10, 0.34, s), _lerp(1.15, 1.02, s), _lerp(-0.02, -0.50, s))
        dist = _lerp(7.1, 7.7, s)
        az = _lerp(-6.0, -3.5, s)
        cam_y = _lerp(1.58, 1.52, s)
    elif t < T_S4:
        # shot 4: wide key shot, Roast
        var s := _ease((t - T_S3) / (T_S4 - T_S3))
        target = Vector3(_lerp(0.10, 0.14, s), 1.00, -0.92)
        dist = _lerp(6.15, 5.95, s)
        az = _lerp(-5.0, -3.0, s)
        cam_y = 1.42
    elif t < T_S5:
        # shot 5: close-up three-quarter, Crisp
        var s := _ease((t - T_S4) / (T_S5 - T_S4))
        target = Vector3(0.30, 1.29, -1.05)
        dist = _lerp(2.80, 2.60, s)
        az = _lerp(-15.0, -11.0, s)
        cam_y = 1.53
    else:
        # shot 6: wide, Serve
        var s := _ease((t - T_S5) / (TOTAL_DURATION - T_S5))
        target = Vector3(-0.12, 1.02, -0.05)
        dist = _lerp(6.2, 5.9, s)
        az = _lerp(-5.0, -2.5, s)
        cam_y = 1.52
    var a := deg_to_rad(az)
    cam.position = Vector3(target.x + sin(a) * dist, cam_y, target.z + cos(a) * dist)
    cam.look_at(target, Vector3.UP)

func _update_world(t: float) -> void:
    glue_msg = ""
    # ---- pig colour arc: pale raw -> seasoned -> golden (roast) -> crisp
    var roast := 0.0
    var seasoned := 0.0
    var crisp := 0.0
    if t < T_S1:
        pass
    elif t < T_S2:
        seasoned = 0.95 * _pu(t, 4.4, 8.6)
    elif t < T_S3:
        seasoned = 1.0
    elif t < T_S4:
        seasoned = 1.0
        roast = 0.15 + 0.85 * _ease(_win(t, 13.0, 18.0))
        crisp = 0.55 * _pu(t, 16.8, 20.0)
    else:
        seasoned = 1.0
        roast = 1.0
        crisp = 1.0
    pig_mat.set_shader_parameter("roast", roast)
    pig_mat.set_shader_parameter("seasoned", seasoned)
    pig_mat.set_shader_parameter("crisp", crisp)

    # ---- embers / firelight flicker
    var fl := 0.5 + 0.5 * sin(t * 11.0 + 0.6 * sin(t * 5.3))
    var fire_boost := 0.0
    if t >= T_S3 and t < T_S5:
        fire_boost = 0.45
    omni.light_energy = 2.25 + 0.5 * fl + fire_boost
    coal_hot_mat.emission_energy_multiplier = 2.2 + 1.1 * fl
    coal_dark_mat.emission_energy_multiplier = 0.7 + 0.5 * (1.0 - fl)
    ember_mat.set_shader_parameter("energy", 1.6 + 0.7 * fl)
    ember_ground_mat.set_shader_parameter("energy", 0.50 + 0.2 * fl + fire_boost * 0.3)

    # ---- default visibility
    pig_table.visible = t < T_S2 or t >= T_S5
    table_root.visible = t < T_S3 or t >= T_S5
    spit_rig.visible = t >= T_S2 and t < T_S5
    platter.visible = t >= T_S5
    bolo.visible = t >= T_S5
    fan.visible = false
    lem_hand.visible = false
    stub_table.visible = false
    stub_spit.visible = false
    for c in chunks:
        c.visible = false

    if t < T_S1:
        _shot_lift(t)
    elif t < T_S2:
        _shot_season(t)
    elif t < T_S3:
        _shot_skewer(t)
    elif t < T_S4:
        _shot_roast(t)
    elif t < T_S5:
        _shot_crisp(t)
    else:
        _shot_serve(t)

# ---- Shot 1: Lift (0-4 s)
const PIG_TABLE_X := 0.10
const PIG_TABLE_Z := -0.08

func _shot_lift(t: float) -> void:
    var hx := 1.05
    var walk := 0.0
    var w := _win(t, 0.55, 2.9)
    if t < 0.55:
        hx = 1.05
    elif t < 2.9:
        hx = _lerp(1.05, 0.68, _ease(w))
        walk = sin(w * PI)
    elif t < 3.6:
        hx = 0.68
    else:
        hx = _lerp(0.68, 0.77, _ease(_win(t, 3.6, T_S1)))
    var hold := P_HOLD_HIGH
    if t >= 2.9 and t < 3.6:
        hold = _pose_lerp(P_HOLD_HIGH, P_HOLD_LOW, _pu(t, 2.9, 3.45))
    elif t >= 3.6:
        hold = _pose_lerp(P_HOLD_LOW, P_REST, _pu(t, 3.6, 3.96))
    if walk > 0.0:
        var ph := (t - 0.55) * 7.2
        hold = _pose_add(hold, "thigh_L", Vector3(-15.0 * sin(ph) * walk, 0, 0))
        hold = _pose_add(hold, "thigh_R", Vector3(15.0 * sin(ph) * walk, 0, 0))
        hold = _pose_add(hold, "shin_L", Vector3(maxf(0.0, 20.0 * sin(ph + 0.7)) * walk, 0, 0))
        hold = _pose_add(hold, "shin_R", Vector3(maxf(0.0, 20.0 * sin(ph + 0.7 + PI)) * walk, 0, 0))
        hold = _pose_add(hold, "chest", Vector3(0, 0, 2.0 * sin(ph) * walk))
    var bob := 0.014 * absf(sin((t - 0.55) * 7.2)) * walk
    _set_rig(rigs["helper"], Vector3(hx, bob, 0.18), -90.0, hold, "face_neutral")

    # pig carried at the helper's front, lowered onto the table
    var cy := 1.34
    var pcx := hx - 0.58
    var pcz := -0.08
    if t >= 2.9:
        var k := _pu(t, 2.9, 3.5)
        cy = _lerp(1.34, TABLE_TOP + PIG_BODY_Y, k)
        pcx = _lerp(hx - 0.58, 0.22, k)
        pcz = _lerp(-0.08, PIG_TABLE_Z, k)
    pig_table.position = Vector3(pcx, cy - PIG_BODY_Y, pcz)
    pig_table.rotation_degrees = Vector3.ZERO

    # MANG BEN waits by the table and nods
    var nod := _nod(t, 0.85, 0.6) + _nod(t, 2.2, 0.6)
    var ben_pose := _pose_add(P_REST, "head", Vector3(5.0 + 18.0 * nod, 16.0 + 6.0 * _pu(t, 2.9, 3.4), 0))
    ben_pose = _pose_add(ben_pose, "upper_arm_L", Vector3(2.0 * sin(t * 1.4), 0, 3))
    ben_pose = _pose_add(ben_pose, "upper_arm_R", Vector3(2.0 * sin(t * 1.4 + 1.0), 0, -3))
    var bface := "face_neutral"
    if (t >= 0.8 and t < 1.6) or (t >= 2.15 and t < 3.0) or t >= 3.3:
        bface = "face_happy"
    _set_rig(rigs["ben"], Vector3(-1.02, 0, -0.36), 10.0, ben_pose, bface)

# ---- Shot 2: Season (4-9 s)
func _shot_season(t: float) -> void:
    var pcx := 0.28
    pig_table.position = Vector3(pcx, TABLE_TOP + PIG_BODY_Y, PIG_TABLE_Z)
    var ph := (t - 4.1) * 3.1
    var rub_on := 1.0 - _pu(t, 6.6, 7.2)
    # rub: both hands stroke along the pig's back / upper flank from its rear-left
    var rub_x := pcx - 0.48 + 0.11 * sin(ph)
    var rub_y := 1.33 + 0.02 * sin(ph * 2.0)
    var rub_z := PIG_TABLE_Z - 0.02 - 0.03 * absf(sin(ph))
    var rub_k := 0.5 + 0.5 * sin(ph)
    var rub := _pose_lerp(P_RUB_A, P_RUB_B, rub_k)
    rub = _pose_add(rub, "upper_arm_L", Vector3(0, 0, -4.0 * sin(ph)))
    rub = _pose_add(rub, "upper_arm_R", Vector3(0, 0, 4.0 * sin(ph)))
    rub = _pose_add(rub, "head", Vector3(15.0, 10.0 * sin((t - 4.1) * 1.5), 0))
    # stuff: right hand pushes lemongrass into the pig's rear
    var stf := _pu(t, 6.6, 7.3)
    var pushw := _win(t, 7.35, 8.65)
    var wig := 0.0
    if pushw > 0.0 and pushw < 1.0:
        wig = sin(pushw * PI * 3.0)
    var st := Vector3(-0.62 + 0.10 * pushw + 0.025 * wig, 1.14 + 0.015 * sin(pushw * PI * 6.0), -0.12)
    var pose := _pose_lerp(rub, P_STUFF, stf)
    var tg := Vector3(rub_x, rub_y, rub_z).lerp(st, stf)
    var yaw := _lerp(62.0, 58.0, stf)
    var bface := "face_happy" if t >= 8.3 else "face_neutral"
    var nod2 := _nod(t, 8.28, 0.55)
    pose = _pose_add(pose, "head", Vector3(14.0 * nod2, 0, 0))
    var r_a := _set_rig_glue(rigs["ben"], yaw, pose, bface, tg, "mid")
    var r_b := _set_rig_glue(rigs["ben"], yaw, pose, bface, tg, "hand_R")
    (rigs["ben"]["root"] as Node3D).position = r_a.lerp(r_b, stf)
    pig_table.rotation_degrees = Vector3(1.5 * sin(ph) * rub_on, 0, 0)
    lem_hand.visible = t >= 6.75 and t < 8.72
    stub_table.visible = t >= 8.45
    _set_rig(rigs["helper"], Vector3(2.8, 0, 1.0), -35.0, P_REST, "face_neutral")

# ---- Shot 3: Skewer (9-13 s)
func _shot_skewer(t: float) -> void:
    var pin := _pu(t, 9.15, 10.95)
    var pole_off := _lerp(-1.15, -0.20, pin)
    var r0 := Vector3(PIG_TABLE_X, TABLE_TOP + PIG_BODY_Y, PIG_TABLE_Z)
    var r1 := Vector3(SPIT_X, SPIT_Y, SPIT_Z)
    var rig_pos := r0
    if t >= 11.15:
        var carry_k := _pu(t, 11.15, 12.4)
        rig_pos = r0.lerp(r1, carry_k)
        rig_pos.y += 0.26 * sin(carry_k * PI)
    spit_rig.position = rig_pos
    spit_rig.rotation = Vector3.ZERO
    pole_node.position = Vector3(pole_off, 0, 0)
    stub_spit.visible = true
    pig_table.visible = false

    # ---- MANG BEN (pushes the pole in, then lifts the left grip)
    if t < 11.15:
        var hx := _lerp(-0.90, -0.74, pin)
        var push_pose := _pose_lerp(P_POLE_PUSH, P_POLE_PUSH_DEEP, pin)
        var tg := Vector3(hx, TABLE_TOP + PIG_BODY_Y - 0.005, PIG_TABLE_Z)
        _set_rig_glue(rigs["ben"], 55.0, push_pose, "face_neutral", tg, "mid")
    elif t < 12.4:
        var hold_pose := _pose_lerp(P_POLE_PUSH_DEEP, P_POLE_LIFT, _pu(t, 11.15, 11.55))
        hold_pose = _pose_lerp(hold_pose, P_POLE_SET, _pu(t, 12.0, 12.4))
        var ph := (t - 11.15) * 8.0
        hold_pose = _pose_add(hold_pose, "thigh_L", Vector3(-10.0 * sin(ph), 0, 0))
        hold_pose = _pose_add(hold_pose, "thigh_R", Vector3(10.0 * sin(ph), 0, 0))
        _set_rig_glue(rigs["ben"], 55.0, hold_pose, "face_neutral", rig_pos + Vector3(-0.86, -0.02, 0.0), "mid")
    else:
        var rel := _pu(t, 12.4, 12.95)
        var hold_root := _set_rig_glue(rigs["ben"], 55.0, P_POLE_SET, "face_neutral", r1 + Vector3(-0.86, -0.02, 0.0), "mid")
        var rest_pos := Vector3(SPIT_X - 1.22, 0, SPIT_Z - 0.10)
        var rp := hold_root.lerp(rest_pos, rel)
        rp.y = _lerp(hold_root.y, 0.0, rel)
        var rest_pose := _pose_lerp(P_POLE_SET, P_REST, rel)
        var n3 := _nod(t, 12.5, 0.5)
        rest_pose = _pose_add(rest_pose, "head", Vector3(5.0 + 18.0 * n3, 0, 0))
        var bf := "face_happy" if t >= 12.5 else "face_neutral"
        _set_rig(rigs["ben"], rp, 55.0 - 6.0 * rel, rest_pose, bf)

    # ---- HELPER (steps in, takes the right grip)
    if t < 10.55:
        _set_rig(rigs["helper"], Vector3(1.15, 0, 0.02), -58.0, P_REST, "face_neutral")
    elif t < 11.15:
        var gk := _pu(t, 10.55, 11.12)
        var gp := _pose_lerp(P_REST, P_POLE_LIFT, gk)
        var tg2 := Vector3(PIG_TABLE_X + 0.86, TABLE_TOP + PIG_BODY_Y - 0.02, PIG_TABLE_Z)
        _set_rig_glue(rigs["helper"], -58.0, gp, "face_neutral", tg2, "mid")
    elif t < 12.4:
        var hold_pose2 := _pose_lerp(P_POLE_LIFT, P_POLE_SET, _pu(t, 12.0, 12.4))
        var ph2 := (t - 11.15) * 8.0 + 1.2
        hold_pose2 = _pose_add(hold_pose2, "thigh_L", Vector3(-9.0 * sin(ph2), 0, 0))
        hold_pose2 = _pose_add(hold_pose2, "thigh_R", Vector3(9.0 * sin(ph2), 0, 0))
        _set_rig_glue(rigs["helper"], -58.0, hold_pose2, "face_neutral", rig_pos + Vector3(0.86, -0.02, 0.0), "mid")
    else:
        var rel2 := _pu(t, 12.4, 12.95)
        var hold_root2 := _set_rig_glue(rigs["helper"], -58.0, P_POLE_SET, "face_neutral", r1 + Vector3(0.86, -0.02, 0.0), "mid")
        var rest_pos2 := Vector3(SPIT_X + 1.24, 0, SPIT_Z - 0.10)
        var rp2 := hold_root2.lerp(rest_pos2, rel2)
        rp2.y = _lerp(hold_root2.y, 0.0, rel2)
        var rest_pose2 := _pose_lerp(P_POLE_SET, P_REST, rel2)
        var nh := _nod(t, 12.6, 0.55)
        rest_pose2 = _pose_add(rest_pose2, "head", Vector3(6.0 * nh, 0, 0))
        var hf2 := "face_happy" if nh > 0.25 else "face_neutral"
        _set_rig(rigs["helper"], rp2, -58.0 + 4.0 * rel2, rest_pose2, hf2)

# ---- Shot 4: Roast (13-20 s) - the key shot
func _shot_roast(t: float) -> void:
    var phi := PHASE16 + CRANK_W * (t - 16.0)
    var rp := Vector3(SPIT_X, SPIT_Y, SPIT_Z)
    spit_rig.position = rp
    spit_rig.rotation = Vector3(phi, 0, 0)
    pole_node.position = Vector3.ZERO
    stub_spit.visible = true
    pig_table.visible = false

    # MANG BEN turns the crank slowly: right hand follows the grip circle
    var grip := crank_grip_world(rp, phi)
    var cp := P_CRANK
    var d_s := sin(phi) - sin(PHASE16)
    var d_c := cos(phi) - cos(PHASE16)
    cp = _pose_add(cp, "upper_arm_R", Vector3(-12.4 * d_c, 0, -12.4 * d_s))
    cp = _pose_add(cp, "forearm_R", Vector3(-3.0 * d_s, 0, 0))
    var look := _nod(t, 17.1, 0.6) + _nod(t, 18.5, 0.6)
    cp = _pose_add(cp, "head", Vector3(14.0 * look, 0, 0))
    var bf := "face_happy" if look > 0.3 else "face_neutral"
    _set_rig_glue(rigs["ben"], 84.0, cp, bf, grip + Vector3(0.0, 0.03, 0.0), "hand_R")

    # HELPER fans the coals with a woven fan (left hand, camera side)
    var fph := (t - 16.0) * 9.5
    var fan_pose := P_FAN
    fan_pose = _pose_add(fan_pose, "upper_arm_L", Vector3(-10.0 + 18.0 * sin(fph), 0, 0))
    fan_pose = _pose_add(fan_pose, "forearm_L", Vector3(-8.0 * sin(fph + 0.5), 0, 0))
    fan_pose = _pose_add(fan_pose, "hand_L", Vector3(16.0 * sin(fph + 0.9), 0, 0))
    fan_pose = _pose_add(fan_pose, "chest", Vector3(0, 3.0 * sin(fph), 0))
    _set_rig(rigs["helper"], Vector3(1.36, 0, -1.58), -64.0, fan_pose, "face_neutral")
    fan.visible = true

# ---- Shot 5: Crisp (20-24 s) close-up
func _shot_crisp(t: float) -> void:
    var rp := Vector3(SPIT_X, SPIT_Y, SPIT_Z)
    var phi := PHASE5 + 0.10 * _ease(_win(t, T_S4, T_S5))
    spit_rig.position = rp
    spit_rig.rotation = Vector3(phi, 0, 0)
    pole_node.position = Vector3.ZERO
    stub_spit.visible = true
    pig_table.visible = false

    var r_top := 0.70 * PIG_SCALE
    var back := rp + Vector3(0.0, r_top * cos(phi), r_top * sin(phi))
    var tap1 := _nod(t, 21.20, 0.30) + _nod(t, 21.58, 0.30)
    var tap2 := _nod(t, 22.10, 0.30) + _nod(t, 22.48, 0.30)
    var nod5 := _nod(t, 22.95, 0.50) + _nod(t, 23.55, 0.50)
    var tp := P_TAP
    tp = _pose_add(tp, "upper_arm_R", Vector3(5.0 * tap2, 0, 0))
    tp = _pose_add(tp, "forearm_R", Vector3(-9.0 * tap2, 0, 0))
    tp = _pose_add(tp, "hand_R", Vector3(-14.0 * tap2, 0, 0))
    tp = _pose_add(tp, "upper_arm_L", Vector3(5.0 * tap1, 0, 0))
    tp = _pose_add(tp, "forearm_L", Vector3(-9.0 * tap1, 0, 0))
    tp = _pose_add(tp, "hand_L", Vector3(-14.0 * tap1, 0, 0))
    tp = _pose_add(tp, "head", Vector3(14.0 * nod5, 0, 0))
    var bf := "face_happy" if t >= 22.90 else "face_neutral"
    _set_rig_glue(rigs["ben"], 8.0, tp, bf, back + Vector3(0.0, 0.075, 0.035), "mid")
    _set_rig(rigs["helper"], Vector3(3.4, 0, 1.6), -20.0, P_REST, "face_neutral")

# ---- Shot 6: Serve (24-27 s)
func _shot_serve(t: float) -> void:
    var impacts := [24.38, 24.88, 25.38]
    var land := [24.72, 25.22, 25.72]
    var shr := [0.105, 0.105, 0.095]
    var sc := 1.0
    for i in range(3):
        sc -= shr[i] * _pu(t, impacts[i], impacts[i] + 0.10)
    var rear_x := -0.44 - PIG_HALF
    pig_table.scale = Vector3(PIG_SCALE * sc, PIG_SCALE, PIG_SCALE)
    pig_table.position = Vector3(rear_x + PIG_HALF * sc, TABLE_TOP, 0.02)
    pig_table.rotation_degrees = Vector3.ZERO
    stub_table.visible = false
    platter.visible = true
    bolo.visible = true
    spit_rig.visible = false

    # chunks arc from the cut end of the pig to the banana-leaf platter
    var rest := [Vector3(0.49, 0.868, 0.02), Vector3(0.57, 0.872, 0.11), Vector3(0.45, 0.880, 0.12)]
    var start := Vector3(0.27, 1.06, 0.06)
    for i in range(3):
        var c: MeshInstance3D = chunks[i]
        var t0: float = impacts[i] + 0.02
        if t < t0:
            c.visible = false
        else:
            c.visible = true
            var kk := _ease(_win(t, t0, land[i]))
            var p: Vector3 = start.lerp(rest[i], kk)
            p.y += 0.17 * sin(kk * PI)
            c.position = p
            c.rotation_degrees = Vector3(110.0 * kk, 25.0 + 60.0 * kk, 10.0)

    # MANG BEN: three chops, then rests the bolo and smiles
    var r := 0.0
    var s := 0.0
    for i in range(3):
        var tu0: float = impacts[i] - 0.34
        var tu1: float = impacts[i] - 0.08
        if t >= tu0 and t < tu1:
            r = maxf(r, _ease(_win(t, tu0, tu1)))
            s = maxf(s, 1.0 - _ease(_win(t, tu0, tu0 + 0.12)))
        elif t >= tu1 and t < impacts[i] + 0.32:
            s = maxf(s, _ease(_win(t, tu1, impacts[i])))
            r = maxf(r, 1.0 - _ease(_win(t, tu1, impacts[i])))
    var cpose := P_REST
    if r > 0.0 or s > 0.0:
        cpose = _pose_lerp(_pose_lerp(P_REST, P_CHOP_UP, r), P_CHOP_DOWN, s)
    cpose = _pose_lerp(cpose, P_REST, _pu(t, 25.72, 26.05))
    var nb := _nod(t, 25.85, 0.55) + _nod(t, 26.35, 0.45)
    cpose = _pose_add(cpose, "head", Vector3(4.0 + 15.0 * nb, 8.0 * _pu(t, 25.8, 26.3), 0))
    var bf := "face_happy" if t >= 25.75 else "face_neutral"
    _set_rig(rigs["ben"], Vector3(0.02, 0, -0.50), 6.0, cpose, bf)

    # HELPER: lays the pieces on the platter, then presents it
    var dip := 0.0
    for lt in land:
        dip = maxf(dip, _nod(t, float(lt) - 0.14, 0.36))
    var hpose := P_SERVE_A
    if t < 25.95:
        hpose = _pose_lerp(P_SERVE_A, P_SERVE_B, dip)
        hpose = _pose_add(hpose, "chest", Vector3(4.0 * sin(t * 3.0), 0, 0))
    else:
        hpose = _pose_lerp(P_SERVE_B, P_SERVE_INVITE, _pu(t, 25.95, 26.4))
        hpose = _pose_add(hpose, "upper_arm_R", Vector3(3.0 * sin((t - 26.0) * 5.0), 0, 0))
    var hf := "face_happy" if t >= 25.5 else "face_neutral"
    _set_rig(rigs["helper"], Vector3(0.62, 0, -0.42), -8.0, hpose, hf)

# =====================================================================
#  UI UPDATE
# =====================================================================
func _update_ui(t: float) -> void:
    post_fx_mat.set_shader_parameter("u_time", t)
    var dark := 0.0
    if t < 0.35:
        dark = 1.0 - smoothstep(0.0, 0.35, t)
    if t > 26.70:
        dark = maxf(dark, smoothstep(26.70, 27.0, t))
    dark_rect.color = Color(COL_BG.r, COL_BG.g, COL_BG.b, clampf(dark, 0.0, 1.0))
    for c in caption_nodes:
        var vbox: VBoxContainer = c["vbox"]
        var cs: float = float(c["start"])
        var ce: float = float(c["end"])
        var on := t >= cs and t < ce
        vbox.visible = on
        if on:
            for w in c["words"]:
                var lbl: Label = w["label"]
                var a := clampf((t - cs - float(w["t0"])) / 0.24, 0.0, 1.0)
                lbl.modulate.a = a

# =====================================================================
#  STILL METRICS
# =====================================================================
func _rig_px(key: String) -> Rect2:
    var rig: Dictionary = rigs[key]
    var mn := Vector2(1e9, 1e9)
    var mx := Vector2(-1e9, -1e9)
    for jn in JOINT_NAMES:
        var mi := (rig["joints"] as Dictionary)[jn] as MeshInstance3D
        if mi == null or not mi.is_visible_in_tree():
            continue
        var xf := mi.global_transform
        for s in range(mi.mesh.get_surface_count()):
            var arr := mi.mesh.surface_get_arrays(s)
            var vv: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
            for v in vv:
                var wp := xf * v
                if cam.is_position_behind(wp):
                    continue
                var sp := cam.unproject_position(wp)
                mn = mn.min(sp)
                mx = mx.max(sp)
    return Rect2(mn, mx - mn)

func _print_still_metrics(t: float) -> void:
    print("METRICS t=%.2f cam=(%.2f,%.2f,%.2f) strip=[0,%.0f]" % [t, cam.position.x, cam.position.y, cam.position.z, STRIP_TOP_H])
    if glue_msg != "":
        print("  glue:" + glue_msg)
    for key in ["ben", "helper"]:
        var rig: Dictionary = rigs[key]
        var root: Node3D = rig["root"]
        var rc := _rig_px(key)
        var hl: Vector3 = ((rig["joints"] as Dictionary)["hand_L"] as Node3D).global_position
        var hr: Vector3 = ((rig["joints"] as Dictionary)["hand_R"] as Node3D).global_position
        var hp := cam.unproject_position(((rig["joints"] as Dictionary)["head"] as Node3D).global_position)
        print("  %s root=(%.2f,%.2f,%.2f) px_x=[%.0f,%.0f] px_y=[%.0f,%.0f] handL=(%.2f,%.2f,%.2f) handR=(%.2f,%.2f,%.2f) head_px=(%.0f,%.0f)" % [
            key, root.position.x, root.position.y, root.position.z, rc.position.x, rc.end.x, rc.position.y, rc.end.y,
            hl.x, hl.y, hl.z, hr.x, hr.y, hr.z, hp.x, hp.y])
    var pmi: MeshInstance3D = pig_table if pig_table.visible else pig_spit
    var pmn := Vector2(1e9, 1e9)
    var pmx := Vector2(-1e9, -1e9)
    var xf2 := pmi.global_transform
    var arr2 := pmi.mesh.surface_get_arrays(0)
    var pv: PackedVector3Array = arr2[Mesh.ARRAY_VERTEX]
    for v in pv:
        var wp2 := xf2 * v
        if cam.is_position_behind(wp2):
            continue
        var sp2 := cam.unproject_position(wp2)
        pmn = pmn.min(sp2)
        pmx = pmx.max(sp2)
    var gc := crank_grip_world(spit_rig.position, spit_rig.rotation.x)
    print("  pig px_x=[%.0f,%.0f] px_y=[%.0f,%.0f] pos=(%.2f,%.2f,%.2f) scale_x=%.2f grip=(%.2f,%.2f,%.2f) spit_rot=%.2f" % [
        pmn.x, pmx.x, pmn.y, pmx.y, pmi.global_position.x, pmi.global_position.y, pmi.global_position.z, pmi.scale.x, gc.x, gc.y, gc.z, rad_to_deg(spit_rig.rotation.x)])
