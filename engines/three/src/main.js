// evw Three.js renderer page: builds a scene from video.json + scene.json (docs/spec.md)
// and renders frame-exact output for any time t. Only `t` drives state: no wall-clock,
// no animation loops, no randomness.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  clamp,
  srgbHexToRgb,
  sortKeys,
  evalVec,
  evalNum,
  evalColorAt,
  evalStep,
  evalCamera,
  normalizeSubtitles,
  fallbackSubtitles
} from './eval.js';

const params = new URLSearchParams(window.location.search);
const COMPAT = params.get('compat') === '1';
// Internal supersampling factor: 2x for the normal renderer, 1x for --compat.
const SS = COMPAT ? 1 : 2;
const FONT = "Lato, 'Helvetica Neue', Arial, sans-serif";
const LABEL_FADE = 0.2; // seconds

const glCanvas = document.getElementById('gl');
const outCanvas = document.getElementById('out');
const outCtx = outCanvas.getContext('2d');

let renderer = null;
let scene = null;
let camera = null;
let W = 1080;
let H = 1920;
let FPS = 30;
let DURATION = 0;
let FOV = 45;
let entries = new Map(); // id -> entry
let propTracks = new Map(); // `${id}|${prop}` -> sorted keys
let camKeys = [];
let labels = [];
let captions = [];
let stats = { objects: 0, tris: 0, shots: 0 };
let fontReady = false;
let ready = false;
const pageErrors = [];
window.addEventListener('error', (e) => pageErrors.push(String(e.message || e.error || e)));
window.addEventListener('unhandledrejection', (e) => pageErrors.push(String(e.reason || e)));

const rad = (deg) => (Number(deg) * Math.PI) / 180;
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

function vec3(v, d) {
  if (Array.isArray(v) && v.length >= 3) return [num(v[0], d[0]), num(v[1], d[1]), num(v[2], d[2])];
  if (typeof v === 'number') return [v, v, v];
  return [d[0], d[1], d[2]];
}

function srgbColor([r, g, b]) {
  // Color.setRGB with SRGBColorSpace converts sRGB -> the linear working space.
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

async function loadFont() {
  if (fontReady) return;
  try {
    const face = new FontFace('Lato', 'url(/font)', { style: 'normal', weight: '400' });
    await face.load();
    document.fonts.add(face);
  } catch (err) {
    console.warn('Lato font failed to load, using fallback: ' + (err && err.message ? err.message : err));
  }
  fontReady = true;
}

function primitiveGeometry(def) {
  const size = Array.isArray(def.size) && def.size.length >= 3 ? def.size.map((v) => num(v, 1)) : [1, 1, 1];
  const seg = clamp(Math.round(num(def.segments, 8)), 5, 12);
  let g;
  switch (def.shape) {
    case 'box':
      g = new THREE.BoxGeometry(size[0], size[1], size[2]);
      break;
    case 'sphere': {
      // diameter 1, `segments` width segments and segments/2 height segments
      g = new THREE.SphereGeometry(0.5, seg, Math.max(2, Math.round(seg / 2)));
      g.scale(size[0], size[1], size[2]);
      break;
    }
    case 'cylinder': {
      // radius 0.5, height 1
      g = new THREE.CylinderGeometry(0.5, 0.5, 1, seg);
      g.scale(size[0], size[1], size[2]);
      break;
    }
    case 'cone': {
      // radius 0.5, height 1
      g = new THREE.ConeGeometry(0.5, 1, seg);
      g.scale(size[0], size[1], size[2]);
      break;
    }
    case 'plane': {
      // 1x1 lying on XZ; size x and z are the plane extents, y is ignored
      g = new THREE.PlaneGeometry(size[0], size[2]);
      g.rotateX(-Math.PI / 2);
      break;
    }
    default:
      throw new Error(`unknown shape "${def.shape}" on object "${def.id}"`);
  }
  return g;
}

function trianglesOf(geometry) {
  const count = geometry.index ? geometry.index.count : geometry.attributes.position.count;
  return Math.round(count / 3);
}

// Godot (StandardMaterial3D, lambert diffuse) returns albedo * light_energy * N·L directly, while
// three's physically-based lights use irradiance with BRDF_Lambert = albedo / PI. Multiplying every
// light energy by PI reproduces Godot's brightness for the same spec `energy`.
const LIGHT_UNIT = Math.PI;

function applyMaterialColor(entry, rgb, emissive) {
  // Godot's rule (engines/godot/NOTES.md): albedo is scaled by (1 - e) and the colour is emitted
  // at energy e, so final = rgb*(1-e)*lighting + rgb*e.
  const e = Math.max(num(emissive, 0), 0);
  const k = 1 - clamp(e, 0, 1);
  for (const m of entry.mats) {
    if (!m) continue;
    if (entry.applyColor && m.color) {
      m.color.setRGB((rgb[0] * k) / 255, (rgb[1] * k) / 255, (rgb[2] * k) / 255, THREE.SRGBColorSpace);
    }
    if (entry.applyEmissive && m.emissive) {
      m.emissive.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      m.emissiveIntensity = e;
    }
  }
}

function addLight(L) {
  const type = String(L?.type || 'directional').toLowerCase();
  const color = srgbColor(srgbHexToRgb(L?.color || '#ffffff'));
  const energy = num(L?.energy, 1) * LIGHT_UNIT;
  if (type === 'directional') {
    // rot [-50, 30, 0] in YXZ: light travels along R * (0,0,-1), same as Godot's DirectionalLight3.
    const e = new THREE.Euler(rad(num(L.rot?.[0], 0)), rad(num(L.rot?.[1], 0)), rad(num(L.rot?.[2], 0)), 'YXZ');
    const towardLight = new THREE.Vector3(0, 0, 1).applyEuler(e).normalize();
    const light = new THREE.DirectionalLight(color, energy);
    light.position.copy(towardLight.multiplyScalar(30));
    light.target.position.set(0, 0, 0);
    light.userData.towardLight = towardLight;
    scene.add(light);
    scene.add(light.target);
    light.castShadow = !COMPAT;
    return light;
  }
  if (type === 'point') {
    const light = new THREE.PointLight(color, energy, 0, 0);
    const p = vec3(L.pos, [0, 0, 0]);
    light.position.set(p[0], p[1], p[2]);
    scene.add(light);
    return null;
  }
  if (type === 'spot') {
    const light = new THREE.SpotLight(color, energy, 0, rad(num(L.angle, 45)), num(L.penumbra, 0.25), 0);
    const p = vec3(L.pos, [0, 0, 0]);
    light.position.set(p[0], p[1], p[2]);
    light.target.position.set(0, 0, 0);
    scene.add(light);
    scene.add(light.target);
    return null;
  }
  if (type === 'ambient') {
    scene.add(new THREE.AmbientLight(color, energy));
    return null;
  }
  if (type === 'hemisphere') {
    scene.add(new THREE.HemisphereLight(color, srgbColor(srgbHexToRgb(L.ground_color || '#000000')), energy));
    return null;
  }
  console.warn(`unknown light type "${L?.type}" — skipped`);
  return null;
}

async function build(video, sceneSpec, subtitlesArg, glbMap) {
  video = video || {};
  sceneSpec = sceneSpec || {};
  glbMap = glbMap || {};
  const fmt = video.format || {};
  W = Math.round(num(fmt.width, 1080));
  H = Math.round(num(fmt.height, 1920));
  FPS = num(fmt.fps, 30);
  DURATION = num(video.duration, 0);

  // Output canvas at internal resolution; overlays are drawn on it in logical W x H coordinates.
  outCanvas.width = W * SS;
  outCanvas.height = H * SS;
  outCanvas.style.width = W + 'px';
  outCanvas.style.height = H + 'px';
  document.documentElement.style.width = W + 'px';
  document.documentElement.style.height = H + 'px';
  document.body.style.width = W + 'px';
  document.body.style.height = H + 'px';

  renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    antialias: !COMPAT,
    alpha: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(1);
  renderer.setSize(W * SS, H * SS, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !COMPAT;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  scene = new THREE.Scene();
  scene.background = srgbColor(srgbHexToRgb(sceneSpec.background || '#0b1020'));

  // --- lights + ambient ---
  const lightDefs = Array.isArray(sceneSpec.lights) ? sceneSpec.lights : [];
  const ambient = sceneSpec.ambient;
  if (ambient) {
    scene.add(new THREE.AmbientLight(srgbColor(srgbHexToRgb(ambient.color || '#ffffff')), num(ambient.energy, 1) * LIGHT_UNIT));
  } else if (!lightDefs.length) {
    scene.add(new THREE.AmbientLight(0xffffff, 0.6 * LIGHT_UNIT));
  }
  const shadowLights = lightDefs.map(addLight).filter(Boolean);

  // --- objects ---
  entries = new Map();
  propTracks = new Map();
  const defs = Array.isArray(sceneSpec.objects) ? sceneSpec.objects : [];
  const loader = new GLTFLoader();
  let tris = 0;

  for (const def of defs) {
    if (!def || !def.id) throw new Error('object without id in scene.objects');
    if (entries.has(def.id)) throw new Error(`duplicate object id "${def.id}"`);
    const shape = String(def.shape || 'box').toLowerCase();
    let node;
    let mats = [];

    if (shape === 'group') {
      node = new THREE.Group();
    } else if (shape === 'glb') {
      const url = glbMap[def.id] || def.src;
      if (!url) throw new Error(`glb object "${def.id}" has no src`);
      const gltf = await loader.loadAsync(url);
      const inner = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!inner) throw new Error(`glb "${def.id}" has no scene`);
      inner.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(inner);
      const bsize = box.getSize(new THREE.Vector3());
      const bcenter = box.getCenter(new THREE.Vector3());
      const want = vec3(def.size, [1, 1, 1]);
      // Uniform scale so the model fits inside `size` bounds; centred on the object's origin.
      const fit = Math.min(
        bsize.x > 1e-6 ? want[0] / bsize.x : Infinity,
        bsize.y > 1e-6 ? want[1] / bsize.y : Infinity,
        bsize.z > 1e-6 ? want[2] / bsize.z : Infinity
      );
      const s = Number.isFinite(fit) && fit > 0 ? fit : 1;
      const fitGroup = new THREE.Group();
      fitGroup.scale.setScalar(s);
      fitGroup.position.set(-bcenter.x * s, -bcenter.y * s, -bcenter.z * s);
      fitGroup.add(inner);
      node = new THREE.Group();
      node.add(fitGroup);
      inner.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = !COMPAT;
        o.receiveShadow = !COMPAT;
        tris += trianglesOf(o.geometry);
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (!m) continue;
          if ('flatShading' in m) {
            m.flatShading = true;
            m.needsUpdate = true;
          }
          if (!mats.includes(m)) mats.push(m);
        }
      });
    } else {
      const geo = primitiveGeometry({ ...def, shape });
      const mat = new THREE.MeshStandardMaterial({
        flatShading: true,
        roughness: 0.9,
        metalness: 0,
        side: shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !COMPAT && def.cast_shadow !== false;
      mesh.receiveShadow = !COMPAT;
      node = mesh;
      mats = [mat];
      tris += trianglesOf(geo);
    }

    // local transform (rotation is Euler degrees, applied YXZ: R = Ry * Rx * Rz)
    node.rotation.order = 'YXZ';
    const initPos = vec3(def.pos, [0, 0, 0]);
    const initRot = vec3(def.rot, [0, 0, 0]);
    const initScale = vec3(def.scale, [1, 1, 1]);
    node.position.set(initPos[0], initPos[1], initPos[2]);
    node.rotation.set(rad(initRot[0]), rad(initRot[1]), rad(initRot[2]));
    node.scale.set(initScale[0], initScale[1], initScale[2]);
    node.visible = def.visible === undefined ? true : !!def.visible;
    node.userData.objectId = def.id;

    let parentNode = scene;
    if (def.parent) {
      const p = entries.get(def.parent);
      if (!p) throw new Error(`object "${def.id}" has parent "${def.parent}" that does not appear earlier`);
      parentNode = p.node;
    }
    parentNode.add(node);

    const initColor = srgbHexToRgb(def.color || '#cccccc');
    const initEmissive = clamp(num(def.emissive, 0), 0, 1);
    const entry = {
      def,
      shape,
      node,
      mats,
      // a glb keeps its own material colours unless the object specifies color / has a colour track
      applyColor: shape !== 'glb' || def.color !== undefined,
      applyEmissive: shape !== 'glb' || def.color !== undefined || def.emissive !== undefined,
      init: {
        pos: initPos,
        rot: initRot,
        scale: initScale,
        color: initColor,
        emissive: initEmissive,
        visible: node.visible
      }
    };
    applyMaterialColor(entry, initColor, initEmissive);
    entries.set(def.id, entry);
  }

  // --- tracks ---
  const PROPS = ['pos', 'rot', 'scale', 'color', 'emissive', 'visible'];
  for (const tr of Array.isArray(sceneSpec.tracks) ? sceneSpec.tracks : []) {
    if (!tr || !tr.target || !tr.prop) continue;
    const prop = String(tr.prop);
    if (!PROPS.includes(prop)) {
      console.warn(`unknown track prop "${prop}" on "${tr.target}" — skipped`);
      continue;
    }
    const entry = entries.get(tr.target);
    if (!entry) {
      console.warn(`track target "${tr.target}" not found — skipped`);
      continue;
    }
    const keys = sortKeys(tr.keys || []);
    if (!keys.length) continue;
    let norm;
    if (prop === 'visible') {
      norm = keys.map((k) => ({ t: num(k.t, 0), v: !!k.v }));
    } else if (prop === 'color') {
      norm = keys.map((k) => ({
        t: num(k.t, 0),
        v: Array.isArray(k.v) ? vec3(k.v, [204, 204, 204]) : srgbHexToRgb(k.v),
        ease: k.ease
      }));
      entry.applyColor = true;
      entry.applyEmissive = entry.applyEmissive || entry.shape !== 'glb';
    } else if (prop === 'emissive') {
      norm = keys.map((k) => ({ t: num(k.t, 0), v: clamp(num(k.v, 0), 0, 1), ease: k.ease }));
      entry.applyEmissive = true;
    } else {
      norm = keys.map((k) => ({ t: num(k.t, 0), v: vec3(k.v, [0, 0, 0]), ease: k.ease }));
    }
    propTracks.set(`${tr.target}|${prop}`, norm);
  }

  // --- camera ---
  const camSpec = sceneSpec.camera || {};
  FOV = num(camSpec.fov, 45) || 45;
  camKeys = sortKeys(camSpec.keys || []).map((k) => ({
    t: num(k.t, 0),
    pos: vec3(k.pos, [0, 3, 11]),
    look: vec3(k.look, [0, 3, 0]),
    ease: k.ease,
    cut: k.cut === true
  }));
  if (!camKeys.length) camKeys = [{ t: 0, pos: [0, 3, 11], look: [0, 3, 0], ease: undefined, cut: false }];

  // --- labels + captions ---
  labels = Array.isArray(sceneSpec.labels) ? sceneSpec.labels : [];
  captions = Array.isArray(subtitlesArg) ? normalizeSubtitles(subtitlesArg) : fallbackSubtitles(video);

  // --- scene bounds -> shadow camera + far plane ---
  scene.updateMatrixWorld(true);
  const bbox = new THREE.Box3();
  for (const e of entries.values()) bbox.expandByObject(e.node);
  if (bbox.isEmpty()) bbox.set(new THREE.Vector3(-5, -5, -5), new THREE.Vector3(5, 5, 5));
  const sphere = bbox.getBoundingSphere(new THREE.Sphere());
  const R = Math.max(6, Math.ceil(sphere.center.length() + sphere.radius));
  for (const light of shadowLights) {
    light.shadow.mapSize.set(2048, 2048);
    const sc = light.shadow.camera;
    sc.left = -R;
    sc.right = R;
    sc.top = R;
    sc.bottom = -R;
    sc.near = 0.5;
    sc.far = 30 + 3 * R;
    sc.updateProjectionMatrix();
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.03;
  }

  camera = new THREE.PerspectiveCamera(FOV, W / H, 0.05, Math.max(400, R * 12 + 100));
  camera.up.set(0, 1, 0);

  stats = { objects: defs.length, tris, shots: Array.isArray(video.shots) ? video.shots.length : 0, fov: FOV, width: W, height: H, fps: FPS, duration: DURATION };
}

function evalTrack(id, prop, t) {
  const keys = propTracks.get(`${id}|${prop}`);
  if (!keys) return undefined;
  if (prop === 'visible') return evalStep(keys, t);
  if (prop === 'color') return evalColorAt(keys, t);
  if (prop === 'emissive') return evalNum(keys, t);
  return evalVec(keys, t);
}

function drawLabel(ctx, text, cx, cy, alpha, fontPx) {
  if (!text) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `400 ${fontPx}px ${FONT}`;
  const tw = ctx.measureText(text).width;
  const padX = fontPx * 0.55;
  const padY = fontPx * 0.34;
  const w = tw + padX * 2;
  const h = fontPx + padY * 2;
  const r = h * 0.32;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - h / 2, w, h, r);
  ctx.fillStyle = 'rgba(8, 13, 26, 0.78)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, fontPx * 0.035);
  ctx.strokeStyle = 'rgba(242, 246, 251, 0.22)';
  ctx.stroke();
  ctx.fillStyle = '#F2F6FB';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + fontPx * 0.05);
  ctx.restore();
}

const tmpVec = new THREE.Vector3();

function drawOverlay(t) {
  const ctx = outCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(glCanvas, 0, 0, outCanvas.width, outCanvas.height);
  ctx.setTransform(SS, 0, 0, SS, 0, 0);

  const stripHf = (270 * H) / 1920;

  // --- labels (above the 3D picture, below the caption strip) ---
  const labelPx = Math.round(stripHf * 0.19);
  for (const l of labels) {
    if (!l || l.text === undefined) continue;
    const t0 = num(l.t0, 0);
    const t1 = num(l.t1, 0);
    if (!(t >= t0 && t < t1)) continue;
    const aIn = clamp((t - t0) / LABEL_FADE, 0, 1);
    const aOut = clamp((t1 - t) / LABEL_FADE, 0, 1);
    const alpha = Math.min(aIn, aOut);
    if (alpha <= 0) continue;
    let x;
    let y;
    if (Array.isArray(l.screen) && l.screen.length >= 2) {
      x = num(l.screen[0], 0.5) * W;
      y = num(l.screen[1], 0.5) * H;
    } else if (l.anchor) {
      const e = entries.get(l.anchor);
      if (!e) continue;
      e.node.getWorldPosition(tmpVec);
      const off = vec3(l.offset, [0, 0, 0]);
      tmpVec.x += off[0];
      tmpVec.y += off[1];
      tmpVec.z += off[2];
      tmpVec.project(camera);
      if (tmpVec.z > 1) continue; // behind the camera
      x = (tmpVec.x * 0.5 + 0.5) * W;
      y = (-tmpVec.y * 0.5 + 0.5) * H;
    } else {
      continue;
    }
    drawLabel(ctx, String(l.text), x, y, alpha, labelPx);
  }

  // --- caption strip at the top ---
  const stripH = Math.round(stripHf);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(5, 9, 18, 0.88)';
  ctx.fillRect(0, 0, W, stripH);
  ctx.fillStyle = 'rgba(242, 246, 251, 0.10)';
  ctx.fillRect(0, stripH - 2, W, 2);

  let cap = null;
  for (const c of captions) {
    if (t >= c.start && t < c.end) cap = c;
  }
  if (cap && cap.lines.length) {
    const lines = cap.lines.slice(0, 2);
    const base = stripHf * 0.215;
    const maxW = W - Math.round(W * 0.075);
    ctx.font = `400 ${base}px ${FONT}`;
    let widest = 0;
    for (const ln of lines) widest = Math.max(widest, ctx.measureText(ln).width);
    const fs = widest > maxW ? base * (maxW / widest) : base;
    if (fs !== base) ctx.font = `400 ${fs}px ${FONT}`;
    const lh = fs * 1.2;
    const blockH = lines.length * lh;
    const y0 = (stripH - blockH) / 2 + lh / 2;
    ctx.fillStyle = '#F2F6FB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], W / 2, y0 + i * lh + fs * 0.04);
  }
  ctx.globalAlpha = 1;
}

function applyTime(t) {
  if (!Number.isFinite(t)) throw new Error(`setTime: invalid time ${t}`);
  // --- objects ---
  for (const [id, entry] of entries) {
    const node = entry.node;
    const pos = evalTrack(id, 'pos', t);
    if (pos) node.position.set(pos[0], pos[1], pos[2]);
    const rot = evalTrack(id, 'rot', t);
    if (rot) node.rotation.set(rad(rot[0]), rad(rot[1]), rad(rot[2]));
    const scl = evalTrack(id, 'scale', t);
    if (scl) node.scale.set(scl[0], scl[1], scl[2]);
    const vis = evalTrack(id, 'visible', t);
    if (vis !== undefined) node.visible = !!vis;
    const col = evalTrack(id, 'color', t);
    const emi = evalTrack(id, 'emissive', t);
    if (col || emi !== undefined) {
      applyMaterialColor(entry, col || entry.init.color, emi !== undefined ? emi : entry.init.emissive);
    }
  }
  // --- camera ---
  const c = evalCamera(camKeys, t);
  camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(c.look[0], c.look[1], c.look[2]);
  camera.fov = FOV;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  // --- draw 3D then 2D overlay ---
  renderer.render(scene, camera);
  drawOverlay(t);
}

// ----- public page API -----

window.loadSpec = async (video, sceneSpec, subtitlesArg, glbMap) => {
  await loadFont();
  await build(video, sceneSpec, subtitlesArg, glbMap);
  applyTime(0);
  ready = true;
  return { stats: { ...stats } };
};

window.setTime = async (t) => {
  if (!ready) throw new Error('loadSpec() must be awaited before setTime()');
  applyTime(Number(t));
  return true;
};

window.getStats = () => ({ ...stats });

window.getRendererInfo = () => {
  const gl = renderer ? renderer.getContext() : null;
  if (!gl) return { renderer: 'unknown', vendor: 'unknown', version: '', compat: COMPAT, scale: SS };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    version: gl.getParameter(gl.VERSION),
    compat: COMPAT,
    scale: SS,
    shadows: !COMPAT && renderer.shadowMap.enabled
  };
};

window.getPageErrors = () => pageErrors.slice();
