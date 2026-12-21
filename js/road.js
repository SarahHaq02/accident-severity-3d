// The living road at the chosen place. It follows the form: road type, weather, time and what is nearby.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { calm, smooth } from "./geo.js";
import { cut, cutter, dot, drawn, flare, puff } from "./assets.js";
import { lights, makeCar, setBeams } from "./cars.js";
import { createCrash } from "./crash.js";
import { crossbuck, roadSign, shelter, shop, speedBump, windowLight } from "./nearby.js";
import { TRACK, TREE, hasSideRoad } from "./scenes.js";
import { createWeather } from "./weather.js";

const LANES = { local: [-0.42, 0.42], highway: [-1.06, -0.42, 0.42, 1.06], interstate: [-1.68, -1.05, -0.42, 0.42, 1.05, 1.68] };
const SPEED = { local: 1.5, highway: 2.6, interstate: 3.6 };
const HALF = { local: 0.85, highway: 1.45, interstate: 2.06 };
const R = 4.3, EDGE = 4.2;                                // size of the round platform, and where cars appear and disappear
const FLEET = [["sedan", "#f4f7fa"], ["suv", "#4a5a6e"], ["pickup", "#6f93c4"], ["hatch", "#dfe6ee"], ["sedan", "#5c6c80"], ["pickup", "#ffffff"], ["hatch", "#3f72b8"], ["suv", "#eef2f6"], ["sedan", "#8fa9c8"], ["hatch", "#77828f"], ["pickup", "#4b5563"], ["suv", "#8a97a6"]];

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = h > 0.1; b.receiveShadow = true; return b; };
const reach = (z, r = R - 0.05) => Math.sqrt(Math.max(0, r * r - z * z));
const glowing = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });

function strip(half) {                                    // a band across the round platform
  const s = new THREE.Shape(), N = 28;
  for (let i = 0; i <= N; i++) { const z = -half + 2 * half * i / N; s[i ? "lineTo" : "moveTo"](reach(z), z); }
  for (let i = N; i >= 0; i--) { const z = -half + 2 * half * i / N; s.lineTo(-reach(z), z); }
  return new THREE.ShapeGeometry(s);
}

// mirror image of the scene on a wet road: sharp in the puddles, smeared on wet tarmac
const WET = {
  name: "WetRoad", uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uWet: { value: 0 }, uTime: { value: 0 } },
  vertexShader: "uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vP; void main(){ vUv = textureMatrix * vec4(position, 1.); vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uWet, uTime; varying vec4 vUv; varying vec2 vP;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    vec2 ripple(vec2 p){ vec2 i = floor(p), o = vec2(h(i), h(i + 7.)) * .6 + .2, d = fract(p) - o; float t = fract(uTime * 1.3 + h(i + 3.)), r = length(d); return d / (r + .001) * sin((r - t * .45) * 60.) * smoothstep(.05, 0., abs(r - t * .45)) * (1. - t); }
    void main(){
      float puddle = smoothstep(.47, .62, n(vP * vec2(.9, 1.7)) * .7 + n(vP * 3.1) * .3), blur = mix(.03, .0025, puddle);
      vec2 uv = vUv.xy / vUv.w + (ripple(vP * 3.4) + ripple(vP * 2.3 + 5.)) * .006 * puddle + (n(vP * 60.) - .5) * .01 * (1. - puddle);
      vec3 c = vec3(0.); float w = 0.;
      for (int i = -4; i <= 4; i++) { float f = float(i) / 4., g = exp(-f * f * 1.6); c += min(texture2D(tDiffuse, uv + vec2(0., f * blur)).rgb, vec3(3.)) * g; w += g; }
      float film = mix(.34, .8, puddle) * uWet; gl_FragColor = vec4(c / w * film, film * .55);
    }` };

export function createRoad(assets, events) {
  const { props, tex, cars: library } = assets;
  const root = new THREE.Group(), top = new THREE.Group(); root.visible = false; top.position.y = 0.5; root.add(top);
  const now = { road: "highway", weather: "clear", dark: 0, day: 1, flags: "", name: "" };

  // ---------- platform: grass or snow on top, a slice of earth at the side ----------
  for (const t of [tex.grass, tex.grass_n, tex.snow, tex.snow_n]) t.repeat.set(4.5, 4.5);
  for (const t of [tex.asphalt, tex.asphalt_n]) t.repeat.set(0.55, 0.55);
  const ground = mat("#ffffff", { map: tex.grass, normalMap: tex.grass_n, roughness: 0.95, envMapIntensity: 0.5 });
  const tar = mat("#ffffff", { map: tex.asphalt, normalMap: tex.asphalt_n, normalScale: new THREE.Vector2(0.7, 0.7), envMapIntensity: 0.7 }), verge = mat("#8b8475", { map: tex.asphalt, normalMap: tex.asphalt_n, roughness: 1, envMapIntensity: 0.4 });
  const earth = drawn(512, (x, s) => {
    [["#3b3a2a", 0, 0.1], ["#4c3a28", 0.1, 0.42], ["#5d4a35", 0.42, 0.72], ["#3f3a36", 0.72, 1]].forEach(([c, a, b]) => { x.fillStyle = c; x.fillRect(0, a * s, s, (b - a) * s + 1); });
    for (let i = 0; i < 2600; i++) { const v = Math.random() * s, r = Math.random() ** 3 * 7 + 0.6; x.fillStyle = `rgba(${Math.random() < 0.5 ? "20,14,8" : "170,145,110"},${Math.random() * 0.35})`; x.beginPath(); x.ellipse(Math.random() * s, v, r * 1.6, r, 0, 0, 7); x.fill(); }
  }, true); earth.wrapS = THREE.RepeatWrapping; earth.repeat.set(7, 1);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.97, 0.62, 96), [mat("#ffffff", { map: earth, roughness: 1, envMapIntensity: 0.4 }), ground, mat("#0a0f18")]);
  base.position.y = 0.19; base.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.03, 0.022, 10, 140).rotateX(Math.PI / 2), glowing("#6aa9ff", 1.3)); rim.position.y = -0.1;
  root.add(base, rim);

  // ---------- grass that moves in the wind ----------
  const wind = { value: 0 }, tuft = new THREE.BufferGeometry(), tp = [], tc = [];
  for (let i = 0; i < 5; i++) { const a = i * 1.3, w = 0.011, h = 0.075 + (i % 3) * 0.022, ox = Math.cos(a * 2) * 0.03, oz = Math.sin(a * 2) * 0.03, cx = Math.cos(a) * w, cz = Math.sin(a) * w; tp.push(ox - cx, 0, oz - cz, ox + cx, 0, oz + cz, ox + cz * 2, h, oz + cx * 2); tc.push(0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 1, 1, 1); }
  tuft.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3)); tuft.setAttribute("color", new THREE.Float32BufferAttribute(tc, 3)); tuft.setAttribute("normal", new THREE.Float32BufferAttribute(tp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const blade = mat("#ffffff", { vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.4 });
  blade.onBeforeCompile = s => { s.uniforms.uWind = wind; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uWind;").replace("#include <begin_vertex>", "vec3 transformed = position; transformed.x += position.y * position.y * 5. * sin(uWind + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 1.3);"); };
  const GRASS = 3400, grass = new THREE.InstancedMesh(tuft, blade, GRASS), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
  grass.receiveShadow = true; grass.frustumCulled = false; top.add(grass);
  function plant() {
    const half = HALF[now.road] + 0.2; let n = 0;
    for (let k = 0; k < GRASS * 4 && n < GRASS; k++) { const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * (R - 0.08), x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(z) < half || bans.some(([a, b, c, d]) => x > a && x < b && z > c && z < d)) continue; const s = 0.7 + Math.random() * 0.9; grass.setMatrixAt(n, M.compose(new THREE.Vector3(x, 0, z), Q.setFromAxisAngle(UP, Math.random() * 6), new THREE.Vector3(s, s, s))); grass.setColorAt(n, tint.setHSL(0.2 + Math.random() * 0.07, 0.42, 0.2 + Math.random() * 0.13)); n++; }
    grass.count = n; grass.instanceMatrix.needsUpdate = grass.instanceColor.needsUpdate = true;
  }

  // ---------- lamps and prop copies ----------
  const lampLight = [-1.9, 1.9].map(x => { const l = new THREE.PointLight("#ffcf95", 0, 9, 1.7); l.position.set(x, 1.55, 0); top.add(l); return l; });
  const fill = new THREE.PointLight("#dce8ff", 40, 30, 1.5); fill.position.set(0, 4, 8); top.add(fill);
  const lampGlow = new THREE.SpriteMaterial({ map: flare, color: new THREE.Color("#ffd9a3").multiplyScalar(6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const snowy = { value: 0 }, warm = { value: 0 }, done = new Map();
  function whiten(m) {                                    // snow settles on surfaces, and house windows light up at night
    const windows = m.name.startsWith("house");
    m.onBeforeCompile = s => {
      s.uniforms.uSnow = snowy; s.uniforms.uWarm = warm;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vTop;").replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvTop = normal.y;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uSnow, uWarm; varying float vTop;")
        .replace("#include <emissivemap_fragment>", `${windows ? "float pane = smoothstep(.02, .12, diffuseColor.b - diffuseColor.r); totalEmissiveRadiance += vec3(1.6, .95, .42) * pane * uWarm;" : ""} diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .87, .93), uSnow * ${/bark|house|lamp|stop/i.test(m.name) ? "smoothstep(.35, .8, vTop)" : "(.45 + .4 * smoothstep(-.2, .7, vTop))"});`);
    };
    m.customProgramCacheKey = () => "snow" + windows + /bark|house|lamp|stop/i.test(m.name); return m;
  }
  function prop(name, x, z, size = 1, turn = 0) {
    const g = props[name].clone(); g.position.set(x, 0, z); g.scale.setScalar(size); g.rotation.y = turn;
    g.traverse(o => { if (o.isMesh) { if (!done.has(o.material.name)) done.set(o.material.name, whiten(o.material)); o.castShadow = o.receiveShadow = true; } }); return g;
  }
  const signs = new Map();
  function sign(text) {                                   // green road sign with the state name
    if (!signs.has(text)) signs.set(text, (() => {
      const c = document.createElement("canvas"); c.width = 640; c.height = 200; const x = c.getContext("2d");
      x.fillStyle = "#0b6b46"; x.beginPath(); x.roundRect(0, 0, 640, 200, 30); x.fill(); x.strokeStyle = "#f1f6f3"; x.lineWidth = 8; x.beginPath(); x.roundRect(13, 13, 614, 174, 22); x.stroke();
      x.fillStyle = "#f1f6f3"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 84px Overpass, system-ui, sans-serif"; x.fillText(text, 320, 108, 550);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
    })());
    const steel = mat("#7d8791", { metalness: 0.7, roughness: 0.4 }), face = mat("#ffffff", { map: signs.get(text), roughness: 0.35, emissive: "#ffffff", emissiveMap: signs.get(text), emissiveIntensity: 0.22 });
    return box(2.7, 0.84, 0.04, [steel, steel, steel, steel, face, steel]);
  }

  // ---------- the street itself ----------
  let street = new THREE.Group(), cars = [], bans = [], bump = null, mirror = null, signal = [], quality = { reflect: true };
  top.add(street);
  const white = mat("#d9dde0", { roughness: 0.7 }), yellow = mat("#d7a21f", { roughness: 0.7 }), steel = mat("#8d969f", { metalness: 0.75, roughness: 0.38 }), dark = mat("#15181c", { roughness: 0.5 }), red = mat("#b5403a", { roughness: 0.75 });

  function build() {
    top.remove(street); street.traverse(o => { if (o.userData.own) o.geometry.dispose(); }); mirror?.dispose();
    street = new THREE.Group(); cars = []; signal = [];
    const half = HALF[now.road], flags = new Set(now.flags.split(",").filter(Boolean)), lanes = LANES[now.road], add = (...o) => street.add(...o);
    const own = m => { m.userData.own = true; return m; }, flat = (g, m, y) => { const o = own(new THREE.Mesh(g.rotateX(-Math.PI / 2), m)); o.position.y = y; o.receiveShadow = true; add(o); return o; };
    const line = (w, d, m, x, z) => { const l = own(box(w, 0.006, d, m, x, 0.02, z)); l.castShadow = false; add(l); };
    const side = hasSideRoad(flags), rail = flags.has("railway"), free = (x, z, r) => !bans.some(([a, b, c, d]) => x > a - r && x < b + r && z > c - r && z < d + r), shopX = rail ? -2.35 : now.road === "interstate" ? 1.95 : 2.1, shopZ = now.road === "local" ? -2.3 : -half - 1.12;
    bans = []; bump = flags.has("bump") ? 1.02 : null; if (side) bans.push([-0.6, 0.6, half, R]); if (rail) bans.push([TRACK - 0.42, TRACK + 0.42, -R, R]); if (flags.has("amenity")) bans.push([shopX - 0.68, shopX + 0.68, shopZ - 0.38, shopZ + 0.5]); if (flags.has("station")) bans.push([-3.1, -2, half + 0.35, half + 0.85]);
    if (side) for (const [w, m, y] of [[0.56, verge, 0.005], [0.46, tar, 0.013]]) { const s = new THREE.Shape(), N = 8; s.moveTo(-w, -half + 0.12); for (let i = 0; i <= N; i++) { const x = -w + 2 * w * i / N; s.lineTo(x, -reach(x)); } s.lineTo(w, -half + 0.12); flat(new THREE.ShapeGeometry(s), m, y); }      // a side road joins from the front
    flat(strip(half + 0.16), verge, 0.006); flat(strip(half), tar, 0.012);
    mirror = own(new Reflector(strip(half), { textureWidth: 640, textureHeight: 640, clipBias: 0.002, shader: WET })); mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.024; mirror.renderOrder = 1;
    Object.assign(mirror.material, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); mirror.camera.layers.set(1); add(mirror);

    for (const z of [-half + 0.1, half - 0.1]) line(reach(z) * 2 - 0.1, 0.035, white, 0, z);
    for (let i = 1; i < lanes.length; i++) {
      const z = (lanes[i - 1] + lanes[i]) / 2;
      if (Math.abs(z) < 0.01) { if (now.road !== "interstate") for (const o of [-0.035, 0.035]) line(reach(0) * 2 - 0.05, 0.022, yellow, 0, o); continue; }
      for (let x = -3.6; x <= 3.6; x += 0.9) if (Math.abs(x) < reach(z) - 0.25) line(0.42, 0.028, white, x, z);
    }
    if (side) { line(0.03, reach(0.2) - half - 0.25, yellow, 0, (reach(0.2) + half + 0.2) / 2); line(0.42, 0.07, white, 0.23, half + 0.14); }
    if (now.road === "interstate") for (const s of [-1, 1]) for (let i = 0; i < 3; i++) if (free(s * (1.85 + i * 0.86), 0, 0.42)) add(prop("barrier", s * (1.85 + i * 0.86), 0, 0.98));
    const posts = [-1.9, rail ? 1.2 : 1.9]; lampLight.forEach((l, i) => { l.position.x = posts[i]; });
    for (const x of posts) for (const s of [-1, 1]) { const z = s * (half + 0.3), l = prop("lamp", x, z, 2.55, s > 0 ? Math.PI : 0), g = new THREE.Sprite(lampGlow); g.position.set(x, 1.6, z - s * 0.52); g.scale.setScalar(0.8); g.userData.lamp = true; add(l, g); }

    // trees, houses, guard rails
    const trees = now.road === "local" ? [["oak", -3.35, -0.0 - 1.75, 0.8], ["pine", 3.15, -1.75, 1.5], ["pine", -0.35, -3.6, 1.7]]
      : [["pine", -3.05, -2.45, 1.7], ["oak", -1.75, -3.35, 0.95], ["pine", -0.35, -3.75, 1.5], ["pine", 1.05, -3.45, 1.85], ["oak", 2.55, -2.95, 0.9]];      // none in front: they would hide the crash
    trees.forEach(([n, x, z, s], i) => { if (Math.abs(z) > half + 0.45 && free(x, z, 0.32 * s)) add(prop(n, x, z, s, i * 1.9)); });
    if (now.road === "local") { if (free(-1.75, -2.55, 0.8)) add(prop("house1", -1.75, -2.55, 0.72)); if (free(1.8, -2.55, 0.6)) add(prop("house3", 1.8, -2.55, 0.78)); add(prop("hydrant", 1.2, half + 0.32, 1.1)); }
    else for (const s of [-1, 1]) {
      const z = s * (half + 0.12), n = reach(z) - 0.2, holes = [...(side && s > 0 ? [[-0.62, 0.62]] : []), ...(rail ? [[TRACK - 0.5, TRACK + 0.5]] : []), [n, n]]; let from = -n;
      for (const [a, b] of holes) { const to = Math.min(a, n); if (to > from) for (const y of [0.17, 0.215]) add(own(box(to - from, 0.028, 0.02, steel, (from + to) / 2, y, z))); from = b; }
      for (let x = -Math.floor(n / 0.5) * 0.5; x <= n; x += 0.5) if (!holes.some(([a, b]) => x > a - 0.02 && x < b + 0.02)) add(own(box(0.03, 0.23, 0.04, steel, x, 0.115, z + s * 0.03)));
    }
    if (now.name) { const z = -half - (now.road === "local" ? 0.42 : 0.62), y = now.road === "local" ? 1.5 : 1.6, s = own(sign(now.name)); s.position.set(0, y, z); s.scale.setScalar(now.road === "local" ? 0.82 : 1); add(s); for (const x of [-0.8, 0.8]) add(own(box(0.05, y, 0.05, steel, x, y / 2, z - 0.05))); }

    // what is nearby
    if (flags.has("crossing")) for (let z = -half + 0.2; z < half - 0.1; z += 0.24) line(0.55, 0.12, white, 1.45, z);
    if (flags.has("traffic_signal")) {
      const z = -half - 0.2, arm = half + 0.05; add(own(box(0.06, 1.75, 0.06, dark, 1.75, 0.87, z)), own(box(0.045, 0.045, arm, dark, 1.75, 1.72, z + arm / 2)));
      for (const k of [0.5, 0.95]) { add(own(box(0.13, 0.4, 0.13, dark, 1.75, 1.5, z + arm * k))); ["#ff2d20", "#ffb21c", "#22d35b"].forEach((c, i) => { const l = own(new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), glowing(c, 0.08))); l.position.set(1.69, 1.62 - i * 0.12, z + arm * k); l.userData.lit = new THREE.Color(c); l.userData.order = i; const f = l.clone(); f.material = l.material; f.position.set(1.75, 1.62 - i * 0.12, z + arm * k + 0.06); signal.push(l); add(l, f); }); }
    }
    if (flags.has("stop")) add(...roadSign("stop", 0.74, half + 0.3, 0.9, 0.62));
    if (flags.has("give_way")) add(...roadSign("give_way", -0.74, half + 0.3, 0.9, 0.6));
    ["no_exit", "roundabout", "traffic_calming", "bump"].forEach((f, i) => { if (flags.has(f)) add(...roadSign(f, -1.3 + i * 0.62, -half - 0.3, 1, 0.56)); });
    if (bump !== null) add(speedBump(bump, half));
    if (flags.has("traffic_calming")) for (let i = 0; i < 6; i++) line(0.06, half * 2 - 0.24, i % 2 ? white : red, -2.7 + i * 0.17, 0);
    if (flags.has("station")) add(...shelter(-2.45, half + 0.6)); if (flags.has("amenity")) add(...shop(shopX, shopZ));
    if (flags.has("railway")) {
      for (const x of [TRACK - 0.15, TRACK + 0.15]) add(own(box(0.035, 0.03, reach(2.2) * 2 - 0.1, mat("#b9c1cb", { metalness: 0.9, roughness: 0.25 }), x, 0.045, 0)));
      for (let z = -3.4; z <= 3.4; z += 0.28) if (Math.abs(z) > half) add(own(box(0.52, 0.03, 0.11, mat("#4a3b2e", { roughness: 1 }), TRACK, 0.015, z)));
      for (const [x, z] of [[TRACK + 0.62, half + 0.3], [TRACK - 0.62, -half - 0.3]]) add(...crossbuck(x, z).parts);
    }

    join();
    // traffic keeps right: cars on the near side go to the right
    lanes.forEach((z, i) => { const v = SPEED[now.road] * (0.88 + ((i * 37) % 10) / 40), n = now.road === "local" ? 1 : 2; for (let k = 0; k < n; k++) {
      const [type, color] = FLEET[(i * 2 + k * 5) % FLEET.length], car = makeCar(library, type, color); Object.assign(car.userData, { dir: z > 0 ? 1 : -1, v, lane: z });
      car.position.set(-EDGE + ((k * 5 + i * 1.9) % 10), 0, z); car.rotation.y = z > 0 ? 0 : Math.PI; street.add(car); cars.push(car);
    } });
    top.add(street); plant(); light();
    root.traverse(o => o.layers.enable(1)); grass.layers.disable(1); mirror.layers.disable(1);     // layer 1 is what a wet road reflects
  }

  function join() {                                       // rails, posts and road lines become one object per material: much faster to draw
    const sets = new Map();
    for (const o of street.children) if (o.geometry?.type === "BoxGeometry" && !Array.isArray(o.material)) { const k = o.material.uuid + o.castShadow; sets.set(k, [...(sets.get(k) || []), o]); }
    for (const list of sets.values()) {
      if (list.length < 2) continue;
      const m = new THREE.Mesh(mergeGeometries(list.map(o => { o.updateMatrix(); return o.geometry.applyMatrix4(o.matrix); })), list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = m.userData.own = true;
      list.forEach(o => { o.geometry.dispose(); street.remove(o); }); street.add(m);
    }
  }

  // ---------- the accident ----------
  const tree = prop("pine", TREE, -2, 1); tree.scale.set(2, 3, 2); tree.visible = false;      // in a storm this tree can fall across the road
  const crash = createCrash(top, library, tree, events), bells = () => street.children.filter(o => o.userData.bell !== undefined);
  const weather = createWeather(() => events.thunder()); top.add(weather.root);

  function light() {
    const wet = ["rain", "storm"].includes(now.weather), snow = now.weather === "snow", on = now.dark > 0.3;
    lampLight.forEach(l => { l.intensity = on ? 16 : 0; }); fill.intensity = 14 + 26 * now.dark; warm.value = on ? 1 : 0; windowLight(on); tree.visible = now.weather === "storm"; tree.position.z = -HALF[now.road] - 0.5; tree.scale.y = (Math.min(HALF[now.road] + 0.25, -HALF[now.road] + 3) + HALF[now.road] + 0.75) / 1.1; snowy.value = snow ? 1 : 0;
    street.children.forEach(o => { if (o.userData.lamp) o.visible = on; }); setBeams(on ? (now.weather === "fog" ? 0.5 : wet ? 0.3 : 0.17) : 0, wet);
    ground.map = snow ? tex.snow : tex.grass; ground.normalMap = snow ? tex.snow_n : tex.grass_n; ground.color.set(snow ? "#eef3f8" : wet ? "#8f9a80" : "#c3cda6"); grass.visible = !snow;
    tar.color.set(snow ? "#b9c2cc" : wet ? "#6f757c" : "#ffffff"); tar.roughness = wet ? 0.34 : 0.92; verge.color.set(snow ? "#dfe5ec" : wet ? "#6b665b" : "#a59d8c");
    if (mirror) { mirror.visible = wet && quality.reflect; mirror.material.uniforms.uWet.value = wet ? 1 : 0; }
    weather.set(now.weather, 1 - now.dark);
  }

  let jam = 1;
  const blocked = c => cars.some(o => { const gap = (o.position.x - c.position.x) * c.userData.dir; return o !== c && o.visible && o.userData.lane === c.userData.lane && gap > 0 && gap < (c.userData.long + o.userData.long) / 2 + 0.35; });      // too close to the car in front
  function frame(real, t) {
    if (!root.visible) return;
    root.updateWorldMatrix(true, true); cutter.value.copy(top.matrixWorld).invert();
    const dt = real; wind.value = calm ? 0 : t * (now.weather === "storm" ? 5 : 1.9); if (mirror) mirror.material.uniforms.uTime.value = t;
    jam += ((crash.hit ? 0 : 1) - jam) * Math.min(1, real * 2.4); const ringing = crash.train && !calm;
    for (const c of cars) {
      const d = c.userData; if (d.wait > 0) { d.wait -= real; c.visible = false; continue; }
      const edge = reach(d.lane, EDGE), end = edge + d.long / 2 + 0.05, leaves = crash.clears(d.lane); let x = c.position.x;
      const v = (leaves ? Math.max(5.4, d.v) : d.v * (d.lane > 0 && Math.abs(x - crash.focus()) < 1.95 ? Math.max(jam, 0.6) : jam)) * (calm || blocked(c) ? 0 : 1); x += d.dir * v * real;     // lanes needed for the accident empty first, and nobody stops in front of it
      if (Math.abs(x) > end || (leaves && calm)) x = leaves ? d.dir * (end + 0.01) : -d.dir * end;
      c.position.x = x; c.visible = Math.abs(x) < end;
      d.wheels.forEach(w => { w.rotation.z -= v * real / d.radius; }); d.shell.position.y = calm ? 0 : Math.sin(t * 13 + d.lane * 9) * 0.0025 * Math.min(1, v) + (bump === null ? 0 : 0.035 * Math.exp(-(((Math.abs(x - bump) - 0.32) / 0.12) ** 2)));
      lights(c, now.dark, !leaves && crash.on && jam < 0.9 && jam > 0.04, off => Math.abs(x + d.dir * off) < edge);
    }
    for (const l of bells()) l.material.color.set(ringing && Math.floor(t * 2.4) % 2 === l.userData.bell ? "#ff2a18" : "#2a0606").multiplyScalar(ringing ? 4 : 1);
    signal.forEach(l => { const phase = crash.on ? 0 : Math.floor(t / 3) % 3 === 0 ? 0 : Math.floor(t / 3) % 3 === 1 ? 2 : 1; l.material.color.copy(l.userData.lit).multiplyScalar(l.userData.order === phase ? 4 : 0.07); });

    crash.frame(real, t, now);
    weather.frame(dt, t);
  }

  function clear() {
    const emptied = cars.filter(c => crash.clears(c.userData.lane)); crash.clear();
    const queue = {}; emptied.forEach(c => { const d = c.userData; if (!c.visible) { c.position.x = -d.dir * (EDGE + 0.6); d.wait = queue[d.lane] || 0; queue[d.lane] = d.wait + 4.6 / d.v; } });      // traffic comes back, one car after the other
  }
  clear();

  return {
    root, frame, base, stopped: () => crash.on,
    set(c) {
      const rebuild = ["road", "flags", "name"].some(k => k in c && c[k] !== now[k]) || !cars.length;
      Object.assign(now, c); if (rebuild) build(); else light();
    },
    prepare: () => crash.prepare({ ...now, half: HALF[now.road] }, LANES[now.road]),
    accident: () => crash.start(),                        // resolves at the moment of the first hit
    rehearse: () => { tree.visible = true; crash.rehearse(); },
    normalSpeed: () => crash.normal(), help: () => crash.help(), reset: clear,
    simpler() { quality.reflect = false; light(); },
  };
}
