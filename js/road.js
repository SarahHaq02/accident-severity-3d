// The living road at the chosen place. It follows the form: road type, weather, time and what is nearby.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { calm, smooth } from "./geo.js";
import { core, cut, cutter, dot, drawn, flare, puff } from "./assets.js";
import { lights, makeCar, nearLamps, setBeams } from "./cars.js";
import { createCrash } from "./crash.js";
import { createJam } from "./jam.js";
import { crossbuck, roadSign, shelter, shop, speedBump, windowLight } from "./nearby.js";
import { TRACK, TREE, hasSideRoad } from "./scenes.js";
import { createWeather } from "./weather.js";
import { makeScenery } from "./scenery.js";
import { makeBlock } from "./block.js";

const LANES = { local: [-0.42, 0.42], highway: [-1.06, -0.42, 0.42, 1.06], interstate: [-1.68, -1.05, -0.42, 0.42, 1.05, 1.68] };
const SPEED = { local: 1.5, highway: 2.6, interstate: 3.6 };
const HALF = { local: 0.85, highway: 1.45, interstate: 2.06 };
const R = 4.3, EDGE = 4.2, GAP = 0.3, FAR = 30;          // size of the round platform, where cars appear and disappear, the space a driver leaves in a queue, and where the road ends in the street view
// how the land looks: the colour the grass picture is multiplied with, how dry it is (0 green to 1 sand), and how many grass tufts grow
const LAND = { green: ["#c3cda6", 0, 1], forest: ["#a7b791", 0, 0.9], dry: ["#dccfa6", 0.62, 0.7], desert: ["#f0dcbc", 0.93, 0.16] };
const TOWERS = [[-2.3, -2.75, 0.8, 2.2], [-1.0, -3.2, 0.85, 3.1], [0.45, -3.35, 0.75, 2.6], [1.75, -3.05, 0.85, 2.9], [2.85, -2.15, 0.65, 1.7]];      // x, z, width, height
const CACTI = [[-2.95, -2.45, 1.25], [-1.35, -3.55, 1.45], [1.25, -3.45, 1.05], [3.05, -2.35, 1.35], [-3.3, 2.35, 0.85]];
const ROCKS = [[-2.2, -3.3, 0.2], [0.35, -3.9, 0.16], [2.25, -2.95, 0.24], [3.6, -1.75, 0.14], [-3.65, -1.6, 0.18], [2.85, 2.6, 0.17], [-2.4, 3.2, 0.13], [0.9, 3.85, 0.12]];
const FLEET = [["sedan", "#f4f7fa"], ["suv", "#4a5a6e"], ["taxi", "#ffffff"], ["pickup", "#6f93c4"], ["hatch", "#dfe6ee"], ["compact", "#9a2b2b"], ["sedan", "#5c6c80"], ["pickup", "#ffffff"], ["taxi", "#ffffff"], ["hatch", "#3f72b8"], ["suv", "#eef2f6"], ["compact", "#c9ced6"], ["sedan", "#8fa9c8"], ["hatch", "#77828f"], ["pickup", "#4b5563"], ["suv", "#8a97a6"]];      // a taxi keeps its yellow

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
// noise for the worn road, in GLSL
const NOISE = "float rh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }";
const lanesNow = { value: new Float32Array(6) }, laneCount = { value: 4 }, halfNow = { value: 1.45 }, wornOn = { value: 1 };      // wornOn goes to 0 on a computer that is still too slow (simpler)
function wornTar(m) {                                     // darker wheel tracks in every lane, a few oil stains where engines drip, and thin sealed cracks in some stretches
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uLanes: lanesNow, uLaneN: laneCount, uHalf: halfNow, uWorn: wornOn });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vRoad;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = position.xz;");      // the road's own units: x along it, z across (turned over: z here is minus the road's z)
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uLanes[6]; uniform int uLaneN; uniform float uHalf, uWorn; varying vec2 vRoad; float roadOil, roadCrack;\n${NOISE}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec2 rp = vRoad; float track = 0., oil = 0., joint = 0., crack = 0., fz = fwidth(rp.y), fx = fwidth(rp.x);
        if (uWorn > .5) {
        for (int i = 0; i < 6; i++) {
          if (i >= uLaneN) break; float d = rp.y + uLanes[i], k = float(i) * 3.1 + step(0., d) * 11.; track += exp(-pow((abs(d) - .17) / .065, 2.)); oil += exp(-pow(d / .07, 2.));
          float e = abs(abs(d) - .27 - (rn(vec2(rp.x * 1.7, k)) - .5) * .08 - (rn(vec2(rp.x * 11., k)) - .5) * .014);      // a crack that wanders beside the lane paint, in some stretches
          joint = max(joint, (1. - smoothstep(.003, .003 + fz, e)) * step(.62, rn(vec2(rp.x * .5, k))));
        }
        float onRoad = step(abs(rp.y), uHalf);
        track *= onRoad * (.7 + .3 * rn(rp * vec2(1.3, 7.)));
        oil *= onRoad * smoothstep(.7, .84, rn(vec2(rp.x * 2.4, rp.y * 3.1 + 4.)));
        float tq = rp.x * .5 + (rn(vec2(rp.x * .2, rp.y * 1.8)) - .5) * .06 + (rn(rp * vec2(3., 14.)) - .5) * .005, td = abs(fract(tq + .5) - .5), tw = fwidth(tq);      // cracks across the road, about every 9 m, not all of them and not all the way
        float across = (1. - smoothstep(.0015, .0015 + tw, td)) * step(.4, fract(sin(floor(tq + .5) * 12.9898 + 78.233) * 43758.5453)) * step(.35, rn(vec2(floor(tq + .5) * 3., rp.y * 2.)));
        crack = max(joint * (1. - smoothstep(.006, .02, fz)), across * (1. - smoothstep(.006, .02, fx))) * onRoad;      // each about 3 cm wide; they fade out far away, where they would turn into noise
        }
        roadOil = oil; roadCrack = crack;
        diffuseColor.rgb *= 1. - .34 * track - .62 * crack - .5 * oil;`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= 1. - .45 * roadOil - .25 * roadCrack;");      // tar sealant and oil are a little glossy
  };
  m.customProgramCacheKey = () => "worn-tar"; return m;
}
function wornPaint(m) {                                   // lane paint worn away in patches by the tyres
  m.onBeforeCompile = s => {
    s.uniforms.uWorn = wornOn;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPaint;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPaint = (modelMatrix * vec4(position, 1.)).xz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vPaint; uniform float uWorn;\n${NOISE}`)
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat wear = rn(vPaint * vec2(9., 23.)) * .6 + rn(vPaint * 41.) * .4; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .075, .08), smoothstep(.48, .72, wear) * .8 * uWorn);");
  };
  m.customProgramCacheKey = () => "worn-paint"; return m;
}
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = h > 0.1; b.receiveShadow = true; return b; };
const reach = (z, r = R - 0.05) => Math.sqrt(Math.max(0, r * r - z * z));
// the guard rail's W-beam: the steel sheet's shape as (height, depth) in metres, depth from the post side towards the road; raised .03 m and turned into road units (1 unit is about 4.6 m)
const W_BEAM = [[0.44, 0], [0.455, 0.028], [0.5, 0.075], [0.525, 0.078], [0.565, 0.03], [0.59, 0.012], [0.615, 0.012], [0.64, 0.03], [0.68, 0.078], [0.705, 0.075], [0.75, 0.028], [0.765, 0]].map(([h, d]) => [(h + 0.03) / 4.6, d / 4.6]);
const POST = 2 / 4.6, BEAM_MID = (W_BEAM[0][0] + W_BEAM.at(-1)[0]) / 2;      // a post every 2 m; the height of the middle of the beam
const glowing = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
const seeded = text => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };      // the same place gets the same trees every time

// many copies of the same few objects become one object per material: a few draw calls instead of hundreds
function plain(g) { for (const [k, a] of Object.entries(g.attributes)) if (a.isInterleavedBufferAttribute) { const n = a.count * a.itemSize, out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize); g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize, a.normalized)); } return g; }
function part(g, start, count) { const s = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize, a.normalized)); return s; }
function bake(group) {
  group.updateMatrixWorld(true); const sets = new Map();
  group.traverse(o => {
    if (!o.isMesh) return;
    const many = Array.isArray(o.material), g = plain(many ? o.geometry.toNonIndexed() : o.geometry.clone()); g.applyMatrix4(o.matrixWorld); g.morphAttributes = {}; g.clearGroups();
    for (const [m, piece] of many ? o.geometry.groups.map(r => [o.material[r.materialIndex], part(g, r.start, r.count)]) : [[o.material, g]]) {
      const k = m.uuid + Object.keys(piece.attributes).sort() + !!piece.index; if (!sets.has(k)) sets.set(k, [m, []]); sets.get(k)[1].push(piece);
    }
    if (o.userData.own) o.geometry.dispose();
  });
  return [...sets.values()].map(([m, list]) => { const g = mergeGeometries(list); list.forEach(x => x.dispose()); if (!g) return null; const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.userData.own = true; return mesh; }).filter(Boolean);
}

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
      float puddle = smoothstep(.47, .62, n(vP * vec2(.9, 1.7)) * .7 + n(vP * 3.1) * .3), blur = mix(.09, .0025, puddle);      // rough wet tarmac smears each light into a long streak; a puddle stays a sharp mirror
      vec2 uv = vUv.xy / vUv.w + (ripple(vP * 3.4) + ripple(vP * 2.3 + 5.)) * .006 * puddle + (n(vP * 60.) - .5) * .01 * (1. - puddle);
      vec3 c = vec3(0.), hot = vec3(0.); float w = 0., j = h(gl_FragCoord.xy) - .5;
      for (int i = -3; i <= 9; i++) {      // mostly from above, so each light runs down the road towards you
        float f = (float(i) + j) / 9., g = exp(-f * f * 2.2); vec3 s = min(texture2D(tDiffuse, uv + vec2(j * blur * .04, f * blur)).rgb, vec3(3.));
        c += s * g; w += g; hot = max(hot, max(s - .7, 0.) * (f < 0. ? 1. + f * 3. : 1. - f * .7));      // a lamp is brighter than anything else, so it keeps its strength along the whole streak instead of being averaged away
      }
      float film = mix(.34, .8, puddle) * uWet; gl_FragColor = vec4((c / w + hot * .8 * (1. - puddle * .7)) * film, film * .55);
    }` };

export function createRoad(assets, events) {
  const { props, tex, cars: library } = assets;
  const root = new THREE.Group(), top = new THREE.Group(); root.visible = false; top.position.y = 0.5; root.add(top);
  const now = { road: "highway", weather: "clear", dark: 0, day: 1, flags: "", name: "" };

  // ---------- platform: grass or snow on top, a slice of earth at the side ----------
  for (const t of [tex.grass, tex.grass_n, tex.snow, tex.snow_n]) t.repeat.set(4.5, 4.5);
  for (const t of [tex.asphalt, tex.asphalt_n]) t.repeat.set(0.55, 0.55);
  const ground = mat("#ffffff", { map: tex.grass, normalMap: tex.grass_n, roughness: 0.95, envMapIntensity: 0.5 }), dry = { value: 0 };
  ground.onBeforeCompile = s => { s.uniforms.uDry = dry; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uDry;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(.3, .59, .11)) * vec3(1.32, 1.07, .72), uDry);"); };      // green grass turns to dry grass or sand
  const tar = wornTar(mat("#ffffff", { map: tex.asphalt, normalMap: tex.asphalt_n, normalScale: new THREE.Vector2(0.7, 0.7), envMapIntensity: 0.7 })), verge = mat("#8b8475", { map: tex.asphalt, normalMap: tex.asphalt_n, roughness: 1, envMapIntensity: 0.4 });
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
  function plant() {                                     // on the platform; in the street view smaller (seen from eye height) and around the place where you stand, also past the platform
    const half = HALF[now.road] + 0.2, want = GRASS * LAND[land().kind][2], around = now.street && spot; let n = 0;
    for (let k = 0; k < GRASS * 4 && n < want; k++) { const a = Math.random() * 6.2832, r = around ? 0.3 + 4.6 * Math.random() ** 0.8 : Math.sqrt(Math.random()) * (R - 0.08), x = Math.cos(a) * r + (around ? spot.x : 0), z = Math.sin(a) * r + (around ? spot.z : 0); if (Math.abs(z) < half || bans.some(([a, b, c, d]) => x > a && x < b && z > c && z < d)) continue; const s = around ? 0.3 + Math.random() * 0.35 : 0.7 + Math.random() * 0.9; grass.setMatrixAt(n, M.compose(new THREE.Vector3(x, 0, z), Q.setFromAxisAngle(UP, Math.random() * 6), new THREE.Vector3(s, s, s))); n++; }
    grass.count = n; grass.instanceMatrix.needsUpdate = true; paintGrass();
  }
  const land = () => now.land || { kind: "green", city: false, snow: 0, rest: 0 };
  function paintGrass() {                                 // green, dark green, straw or sand coloured; paler in the months the plants rest
    const { kind, rest = 0 } = land(), d = Math.max(LAND[kind][1], rest * 0.55), r = () => Math.random();
    for (let i = 0; i < grass.count; i++) grass.setColorAt(i, tint.setHSL(0.21 - d * 0.1 + r() * 0.05, 0.4 - d * 0.1, (kind === "forest" ? 0.19 : 0.215) + d * 0.06 + r() * 0.07));
    grass.instanceColor.needsUpdate = true; painted = kind + rest.toFixed(1);
  }
  let painted = "";

  // ---------- lamps and prop copies ----------
  const lampLight = [-1.9, 1.9].map(x => { const l = new THREE.PointLight("#ffcf95", 0, 9, 1.7); l.position.set(x, 1.55, 0); top.add(l); return l; });
  const fill = new THREE.PointLight("#dce8ff", 40, 30, 1.5); fill.position.set(0, 4, 8); top.add(fill);
  const lampGlow = new THREE.SpriteMaterial({ map: flare, color: new THREE.Color("#ffd9a3").multiplyScalar(6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const nearGlow = new THREE.SpriteMaterial({ map: core, color: new THREE.Color("#ffd9a3").multiplyScalar(5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });      // the long road's lamps, seen from close by: a bright lamp, no big round glow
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
  const scenery = makeScenery(whiten), block = makeBlock(whiten), sample = new THREE.Group(); sample.visible = false; top.add(sample);      // sample: one small house of each kind (block.js), shown only during the warm-up so its materials are ready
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
  let street = new THREE.Group(), cars = [], bans = [], bump = null, mirror = null, signal = [], quality = { reflect: true }, edge = EDGE, spot = null, wide = [];      // edge: where cars appear and disappear; spot: where you stand in the street view
  top.add(street);
  const paintOn = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };      // road paint lies flat on the tarmac and always wins over it
  const white = wornPaint(mat("#d9dde0", { roughness: 0.7, ...paintOn })), yellow = wornPaint(mat("#d7a21f", { roughness: 0.7, ...paintOn })), steel = mat("#8d969f", { metalness: 0.75, roughness: 0.38 }), dark = mat("#15181c", { roughness: 0.5 }), red = mat("#b5403a", { roughness: 0.75, ...paintOn });
  const kerb = mat("#9a9b98", { roughness: 0.9 }), heap = mat("#aeb8c3", { roughness: 1 }); let banks = [], tracks = [];
  // the guard rail: galvanised steel with faint dirt that runs down from the folds, on steel posts with a dark spacer block; an orange reflector on every fourth post
  const grime = drawn(128, (x, s) => {
    const img = x.createImageData(s, s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const v = 1 - j / s, u = i / s, streak = 0.5 + 0.5 * Math.sin(u * 37 + Math.sin(u * 11) * 3) * Math.sin(u * 13 + 1.3), low = Math.max(0, 0.4 - v) * 1.4, fold = 0.5 + 0.5 * Math.cos(v * Math.PI * 4);
      const a = 0.93 - 0.2 * low - 0.07 * fold * streak - 0.05 * Math.random(), k = (j * s + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = a * 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  }, true);
  grime.wrapS = THREE.RepeatWrapping;
  const galv = mat("#c9ced3", { map: grime, metalness: 0.88, roughness: 0.34, side: THREE.DoubleSide }), postSteel = mat("#b9bfc5", { metalness: 0.6, roughness: 0.5 });
  const spacer = mat("#5d6268", { metalness: 0.4, roughness: 0.6 }), amber = mat("#ff8f2a", { emissive: "#ff6a00", emissiveIntensity: 0.45, roughness: 0.4 });
  function beam(x0, x1, z, s) {                       // one length of W-beam from x0 to x1; its back is at z and it bulges towards the road (s: the side of the road it stands on)
    const pos = [], nor = [], uv = [], index = [], n = W_BEAM.length;
    W_BEAM.forEach(([y, d], k) => {
      const [y0, d0] = W_BEAM[Math.max(0, k - 1)], [y1, d1] = W_BEAM[Math.min(n - 1, k + 1)], ty = y1 - y0, tz = -s * (d1 - d0), l = Math.hypot(ty, tz) || 1;
      let ny = -tz / l, nz = ty / l; if (nz * -s < 0) { ny = -ny; nz = -nz; }      // the normal of the face that looks at the road
      for (const x of [x0, x1]) { pos.push(x, y, z - s * d); nor.push(0, ny, nz); uv.push(x / 2, k / (n - 1)); }
    });
    for (let k = 0; k < n - 1; k++) { const a = 2 * k, b = a + 1, c = a + 2, e = a + 3; if ((x1 - x0) * s > 0) index.push(a, c, b, b, c, e); else index.push(a, b, c, b, e, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
    const m = new THREE.Mesh(g, galv); m.castShadow = m.receiveShadow = true; m.userData.own = true; return m;
  }
  function post(x, z, s, k) {                         // a post, the block between it and the beam, and on every fourth post a reflector on top
    const top = W_BEAM.at(-1)[0] - 0.004, out = [box(0.022, top, 0.033, postSteel, x, top / 2, z + s * 0.0495), box(0.022, 0.078, 0.033, spacer, x, BEAM_MID, z + s * 0.0165)];
    if (k % 4 === 0) out.push(box(0.016, 0.012, 0.03, amber, x, top + 0.006, z + s * 0.0495));
    out.forEach(o => { o.userData.own = true; }); return out;
  }
  // snow on the road: grey slush over each lane, except in the two tracks the wheels keep clear; there the wet road shows and the lamps shine in it
  const slushes = new Map(), slushPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  function slush(lane) {                                  // one picture per lane width; the tracks wander a little and the slush is uneven along the lane (both repeat without a seam)
    if (slushes.has(lane)) return slushes.get(lane);
    const wob = [0, 1, 2].map(() => Math.random() * 6.28), map = drawn(256, (x, s) => {
      const img = x.createImageData(s, s), tau = Math.PI * 2, path = v => (v - 0.5) * lane;      // across the lane, in road units from its middle
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
        const u = i / s, z = path(1 - j / s), sway = 0.012 * Math.sin(u * tau * 2 + wob[0]), track = Math.max(Math.exp(-(((z - 0.165 - sway) / 0.045) ** 2)), Math.exp(-(((z + 0.165 - sway) / 0.045) ** 2)));
        const lumpy = 0.8 + 0.2 * Math.sin(u * tau * 5 + z * 40 + wob[1]) * Math.sin(u * tau * 3 + wob[2]), a = 0.8 * lumpy * (1 - 0.94 * track) * Math.min(1, (lane / 2 - Math.abs(z)) * 30);
        const k = (j * s + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = a * 255; img.data[k + 3] = 255;
      }
      x.putImageData(img, 0, 0);
    });
    map.wrapS = THREE.RepeatWrapping; map.repeat.set(40, 1);
    const m = new THREE.MeshLambertMaterial({ color: "#dfe6ee", alphaMap: map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    slushes.set(lane, m); return m;      // matte, so the cheaper Lambert light is enough: it covers the whole road, so it is drawn on many pixels
  }

  function build() {
    top.remove(street); street.traverse(o => { if (o.userData.own) o.geometry.dispose(); o.userData.drop?.(); }); mirror?.dispose();
    street = new THREE.Group(); cars = []; signal = []; banks = []; tracks = [];
    const half = HALF[now.road], flags = new Set(now.flags.split(",").filter(Boolean)), lanes = LANES[now.road], add = (...o) => street.add(...o);
    lanesNow.value.fill(0); lanesNow.value.set(lanes); laneCount.value = lanes.length; halfNow.value = half;      // for the worn tarmac
    const own = m => { m.userData.own = true; return m; }, flat = (g, m, y) => { const o = own(new THREE.Mesh(g.rotateX(-Math.PI / 2), m)); o.position.y = y; o.receiveShadow = true; add(o); return o; };
    const line = (w, d, m, x, z) => { const l = own(box(w, 0.0004, d, m, x, 0.0142, z)); l.castShadow = false; add(l); };      // paint: as good as flat, so seen from eye height it is not a raised slab
    const side = hasSideRoad(flags), rail = flags.has("railway"), free = (x, z, r) => !bans.some(([a, b, c, d]) => x > a - r && x < b + r && z > c - r && z < d + r), shopX = rail ? -2.35 : now.road === "interstate" ? 1.95 : 2.1, shopZ = now.road === "local" ? -2.3 : -half - 1.12;
    bans = []; bump = flags.has("bump") ? 1.02 : null; const long = now.street ? FAR : R; if (side) bans.push([-0.6, 0.6, half, long]); if (rail) bans.push([TRACK - 0.42, TRACK + 0.42, -long, long]); if (flags.has("amenity")) bans.push([shopX - 0.68, shopX + 0.68, shopZ - 0.38, shopZ + 0.5]); if (flags.has("station")) bans.push([-3.1, -2, half + 0.35, half + 0.85]); const town = now.street && land().city; if (town) bans.push([-long, long, -(half + 1.05) - block.DEEP - 0.5, -(half + 0.4)], [-long, long, half + 1.8, half + 1.9 + block.DEEP + 0.5]);      // a city street in the street view: houses along both sides (block.js), a pavement in front of the far ones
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
    const { kind, city } = land(), behind = z => Math.abs(z) > half + 0.45; scenery.reseed();
    let trees = now.road === "local" ? [["oak", -3.35, -0.0 - 1.75, 0.8], ["pine", 3.15, -1.75, 1.5], ["pine", -0.35, -3.6, 1.7]]
      : [["pine", -3.05, -2.45, 1.7], ["oak", -1.75, -3.35, 0.95], ["pine", -0.35, -3.75, 1.5], ["pine", 1.05, -3.45, 1.85], ["oak", 2.55, -2.95, 0.9]];      // none in front: they would hide the crash
    if (kind === "forest") trees = trees.concat([["pine", -2.3, -3.45, 1.45], ["pine", 2.05, -3.6, 1.7], ["pine", 3.5, -2.1, 1.35], ["pine", -3.65, -1.95, 1.3], ["pine", 0.45, -3.0, 1.15]]);
    if (kind === "dry") trees = trees.filter(([n]) => n === "oak");
    if (kind === "desert") trees = [];
    if (city) trees = trees.filter(([, , z]) => z > -3);  // towers stand in the back row instead
    trees.forEach(([n, x, z, s], i) => { if (behind(z) && free(x, z, 0.32 * s)) add(prop(n, x, z, s, i * 1.9)); });
    if (kind === "desert") for (const [x, z, h] of CACTI) if (behind(z) && free(x, z, 0.3) && !(city && z < -3)) add(scenery.cactus(x, z, h));
    if (kind === "desert" || kind === "dry") ROCKS.forEach(([x, z, r], i) => { if (behind(z) && free(x, z, r) && (kind === "desert" || i % 2)) add(scenery.rock(x, z, r)); });
    if (city) for (const [x, z, w, h] of TOWERS) if (z < -(half + 0.9) && Math.hypot(Math.abs(x) + w / 2, Math.abs(z) + w / 2) < 4.15 && free(x, z, w / 2)) add(...scenery.tower(x, z, w, h * (now.road === "local" ? 0.8 : 1)));
    if (now.road === "local") { if (free(-1.75, -2.55, 0.8)) add(prop("house1", -1.75, -2.55, 0.72)); if (free(1.8, -2.55, 0.6)) add(prop("house3", 1.8, -2.55, 0.78)); add(prop("hydrant", 1.2, half + 0.32, 1.1)); }
    else for (const s of [-1, 1]) {
      const z = s * (half + 0.12), n = reach(z) - 0.2, holes = [...(side && s > 0 ? [[-0.62, 0.62]] : []), ...(rail ? [[TRACK - 0.5, TRACK + 0.5]] : []), [n, n]]; let from = -n;
      for (const [a, b] of holes) { const to = Math.min(a, n); if (to > from) add(beam(from, to, z, s)); from = b; }
      for (let k = Math.ceil(-n / POST); k * POST <= n; k++) { const x = k * POST; if (!holes.some(([a, b]) => x > a - 0.02 && x < b + 0.02)) add(...post(x, z, s, k)); }
    }
    wide = now.street ? widen({ half, lanes, side, rail, add, own, flat, line, kind, city }) : [];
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
    if (flags.has("station")) add(...shelter(-2.45, half + 0.6)); if (flags.has("amenity") && !town) add(...shop(shopX, shopZ));
    if (flags.has("railway")) {
      for (const x of [TRACK - 0.15, TRACK + 0.15]) add(own(box(0.035, 0.03, reach(2.2) * 2 - 0.1, mat("#b9c1cb", { metalness: 0.9, roughness: 0.25 }), x, 0.045, 0)));
      for (let z = -3.4; z <= 3.4; z += 0.28) if (Math.abs(z) > half) add(own(box(0.52, 0.03, 0.11, mat("#4a3b2e", { roughness: 1 }), TRACK, 0.015, z)));
      for (const [x, z] of [[TRACK + 0.62, half + 0.3], [TRACK - 0.62, -half - 0.3]]) add(...crossbuck(x, z).parts);
    }

    join();
    // traffic keeps right: cars on the near side go to the right
    // extra cars wait out of sight and join the queue when an accident blocks the road
    // the long road of the street view has more cars on it
    lanes.forEach((z, i) => { const v = SPEED[now.road] * (0.88 + ((i * 37) % 10) / 40), n = now.street ? { local: 4, highway: 4, interstate: 3 }[now.road] : now.road === "local" ? 1 : 2, extra = { local: 3, highway: 2, interstate: 1 }[now.road]; for (let k = 0; k < n + extra; k++) {
      const [type, color] = FLEET[(i * 2 + k * 5) % FLEET.length], car = makeCar(library, type, color), dir = z > 0 ? 1 : -1; Object.assign(car.userData, { dir, v, lane: z, extra: k >= n, held: k >= n });
      car.position.set(k < n ? (now.street ? -edge + 2 * edge * (k + ((i * 0.37) % 1)) / n : -EDGE + ((k * 5 + i * 1.9) % 10)) : -dir * (edge + 2), 0, z); car.rotation.y = z > 0 ? 0 : Math.PI; car.visible = k < n; street.add(car); cars.push(car);
    } });
    top.add(street); plant(); light();
    root.traverse(o => o.layers.enable(1)); grass.layers.disable(1); mirror.layers.disable(1); wide.forEach(o => { if (!o.userData.mirror) o.layers.disable(1); });     // layer 1 is what a wet road reflects; the far land is not needed in it
  }

  // ---------- the street view: the road goes on to the horizon, with land, lamps, trees or towers beside it ----------
  function widen({ half, lanes, side, rail, add, own, flat, line, kind, city }) {
    const far = new THREE.Group(), r = seeded(`${now.name}|${kind}|${now.road}`), out = [], keep = o => { o.castShadow = o.receiveShadow = false; out.push(o); return o; };      // the sun's shadows reach only over the platform
    const soil = keep(own(new THREE.Mesh(new THREE.RingGeometry(R - 0.004, 340, 96, 3).rotateX(-Math.PI / 2), ground))), p = soil.geometry.attributes.position, uv = soil.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / (2 * R) + 0.5, p.getX(i) / (2 * R) + 0.5);      // the same grass pattern as on the platform, without a seam
    soil.position.y = -0.001; add(soil);
    const piece = (w, s) => { const sh = new THREE.Shape(), N = 14; for (let i = 0; i <= N; i++) { const z = -w + 2 * w * i / N; sh[i ? "lineTo" : "moveTo"](s * (reach(z) - 0.03), z); } sh.lineTo(s * FAR, w); sh.lineTo(s * FAR, -w); return new THREE.ShapeGeometry(sh); };
    for (const s of [-1, 1]) { keep(flat(piece(half + 0.16, s), verge, 0.006)); keep(flat(piece(half, s), tar, 0.012)); }
    if (side) { for (const [w, m, y] of [[0.56, verge, 0.005], [0.46, tar, 0.013]]) { const sh = new THREE.Shape(); sh.moveTo(-w, -FAR); sh.lineTo(w, -FAR); for (let i = 0; i <= 8; i++) { const x = w - 2 * w * i / 8; sh.lineTo(x, -(reach(x) - 0.03)); } keep(flat(new THREE.ShapeGeometry(sh), m, y)); } line(0.03, FAR - reach(0.2), yellow, 0, (FAR + reach(0.2)) / 2); }      // the side road goes on behind you
    const lines = street.children.length, rails = mat("#b9c1cb", { metalness: 0.9, roughness: 0.25 }), wood = mat("#4a3b2e", { roughness: 1 });
    for (const s of [-1, 1]) {
      for (const z of [-half + 0.1, half - 0.1]) { const a = reach(z) - 0.06; line(FAR - a, 0.035, white, s * (FAR + a) / 2, z); }
      for (let i = 1; i < lanes.length; i++) {
        const z = (lanes[i - 1] + lanes[i]) / 2;
        if (Math.abs(z) < 0.01) { if (now.road !== "interstate") for (const o of [-0.035, 0.035]) { const a = reach(0) - 0.03; line(FAR - a, 0.022, yellow, s * (FAR + a) / 2, o); } continue; }
        for (let x = 3.6; x <= FAR; x += 0.9) if (x >= reach(z) - 0.25) line(0.42, 0.028, white, s * x, z);
      }
      if (now.road !== "local") for (const k of [-1, 1]) { const z = k * (half + 0.12), n = reach(z) - 0.2; add(beam(s * n, s * FAR, z, k)); for (let i = Math.floor(n / POST) + 1; i * POST <= FAR; i++) add(...post(s * i * POST, z, k, i)); }      // the same rail as on the platform, so no seam shows
      if (now.road === "interstate") for (let x = 4.43; x < FAR; x += 0.86) far.add(prop("barrier", s * x, 0, 0.98));
      if (rail) { const a = reach(TRACK) - 0.05; for (const x of [TRACK - 0.15, TRACK + 0.15]) add(own(box(0.035, 0.03, FAR - a, rails, x, 0.045, s * (FAR + a) / 2))); for (let z = 3.4 + 0.28; z <= FAR; z += 0.28) add(own(box(0.52, 0.03, 0.11, wood, TRACK, 0.015, s * z))); }
      for (let x = 5.9; x < FAR - 2; x += 3.9) for (const k of [-1, 1]) { const z = k * (half + 0.3), g = new THREE.Sprite(nearGlow); far.add(prop("lamp", s * x, z, 2.55, k > 0 ? Math.PI : 0)); g.position.set(s * x, 1.6, z - k * 0.52); g.scale.setScalar(0.6); g.userData.lamp = true; add(g); }
    }
    street.children.slice(lines).forEach(o => { o.castShadow = false; });
    // a kerb along a local road, and ploughed snow along the edges of every road when snow lies (shown by light())
    if (now.road === "local") for (const k of [-1, 1]) add(keep(own(box(FAR * 2, 0.03, 0.035, kerb, 0, 0.015, k * (half + 0.175)))));
    for (const k of [-1, 1]) { const b = keep(own(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, FAR * 2, 12, 1, true, 0, Math.PI).rotateZ(Math.PI / 2), heap))); b.scale.set(1, 0.045, 0.085); b.position.set(0, 0.008, k * (half + 0.11)); b.receiveShadow = true; banks.push(b); add(b); }
    const lane = lanes.length > 1 ? Math.abs(lanes[1] - lanes[0]) : 0.8;
    for (const z of lanes) { const t = keep(own(new THREE.Mesh(slushPlane, slush(lane)))); t.scale.set(FAR * 2, 1, lane); t.position.set(0, 0.0136, z); tracks.push(t); add(t); }      // slush with two wheel tracks in every lane

    // beside the road: what grows or stands at this kind of place; more on the far side, which is in front of you
    const taken = [], room = (x, z, size) => Math.hypot(x, z) > R + 0.3 + size && !(side && z > 0 && Math.abs(x) < 1 + size) && !(rail && Math.abs(x - TRACK) < 0.9 + size) && !taken.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + size) && !bans.some(([a, b, c, d]) => x > a - size && x < b + size && z > c - size && z < d + size);
    const scatter = (n, near, size, make) => { for (let k = 0, got = 0; k < n * 8 && got < n; k++) { const s = r() < 0.64 ? -1 : 1, x = (r() * 2 - 1) * (FAR - 2), z = s * (half + near + 22 * r() ** 1.6), a = size(); if (!room(x, z, a)) continue; taken.push([x, z, a]); make(x, z, a, s); got++; } };
    const tree = (name, x, z, size) => far.add(prop(name, x, z, size, r() * 6.28));
    if (city) {                                           // a city street: houses with shops along both sides (block.js), trees on the far pavement, and the towers behind the houses
      for (const [s, z, walk, fine] of [[-1, -(half + 1.05), 0.65, 17], [1, half + 1.9, 0.5, 12]]) for (const o of block.row({ from: -FAR, to: FAR, z, side: s, walk, fine, r, holes: [...(rail ? [[-s * TRACK - 0.75, -s * TRACK + 0.75]] : []), ...(side && s > 0 ? [[-0.95, 0.95]] : [])] })) add(keep(o));
      for (let x = 3.9; x < FAR - 1; x += 3.9) for (const k of [-1, 1]) if (!(rail && Math.abs(k * x - TRACK) < 1.2)) tree("oak", k * x, -(half + 0.72), 0.78 + r() * 0.12);      // halfway between the lamps
      scatter(now.road === "local" ? 34 : 46, block.DEEP + 2.4, () => 0.45 + r() * 0.7, (x, z, w) => { const h = 1.6 + (1.4 + r() * 2.2 + Math.min(1, Math.abs(z) / 14) * 4.5) * (now.road === "local" ? 0.6 : 1); far.add(...scenery.tower(x, z, w * 1.7, h)); });
    }
    if (kind === "desert") { scatter(40, 1.2, () => 0.3, (x, z) => far.add(scenery.cactus(x, z, 0.8 + r() * 0.8))); scatter(60, 1, () => 0.12 + r() * 0.25, (x, z, a) => far.add(scenery.rock(x, z, a))); }
    else if (kind === "dry") { scatter(city ? 0 : 32, 1.3, () => 0.32, (x, z) => tree("oak", x, z, 0.8 + r() * 0.35)); scatter(36, 1, () => 0.12 + r() * 0.22, (x, z, a) => far.add(scenery.rock(x, z, a))); }
    else { const pines = kind === "forest" ? 0.92 : 0.5; scatter(city ? 0 : kind === "forest" ? 130 : 72, 1.1, () => 0.32, (x, z) => (r() < pines ? tree("pine", x, z, 1.3 + r() * 0.9) : tree("oak", x, z, 0.8 + r() * 0.4))); }
    if (now.road === "local" && !city) scatter(14, 1.5, () => 0.75, (x, z, a, s) => far.add(prop(r() < 0.5 ? "house1" : "house3", x, z, 0.72 + r() * 0.08, s > 0 ? Math.PI : 0)));
    for (const m of bake(far)) { m.castShadow = false; add(keep(m)); }
    return out;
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
  const crash = createCrash(top, library, tree, events), jam = createJam(top), bells = () => street.children.filter(o => o.userData.bell !== undefined);
  const weather = createWeather(() => events.thunder()); top.add(weather.root);

  function light() {
    const wet = ["rain", "storm"].includes(now.weather), { kind, snow: cover = 0, rest = 0 } = land(), snow = now.weather === "snow" || (cover > 0.5 && !wet), on = now.dark > 0.3;      // snow lies on the ground in a snowy month even when it is not snowing, but not in rain: a rain storm over white ground looks wrong
    lampLight.forEach(l => { l.intensity = on ? 16 : 0; }); fill.userData.base = fill.intensity = 14 + 26 * now.dark; warm.value = on ? 1 : 0; windowLight(on); tree.visible = now.weather === "storm"; tree.position.z = -HALF[now.road] - 0.5; tree.scale.y = (Math.min(HALF[now.road] + 0.25, -HALF[now.road] + 3) + HALF[now.road] + 0.75) / 1.1; snowy.value = snow ? 1 : 0;
    street.children.forEach(o => { if (o.userData.lamp) o.visible = on; }); setBeams(on ? (now.weather === "fog" ? 0.5 : wet ? 0.3 : now.weather === "snow" ? 0.21 : 0.17) : 0, wet);
    ground.map = snow ? tex.snow : tex.grass; ground.normalMap = snow ? tex.snow_n : tex.grass_n; ground.color.set(snow ? "#eef3f8" : LAND[kind][0]); if (wet && !snow) ground.color.multiply(tint.set("#a7aa98")); dry.value = snow ? 0 : Math.max(LAND[kind][1], rest * 0.55); grass.visible = !snow; scenery.night(on, !!now.street); block.night(on); block.weather(wet, snow);
    if (painted !== kind + rest.toFixed(1)) paintGrass();
    tar.color.set(snow ? (now.street ? "#7d858e" : "#b9c2cc") : wet ? "#6f757c" : "#ffffff"); tar.roughness = wet ? 0.34 : snow ? (now.street ? 0.38 : 0.62) : 0.92; verge.color.set(snow ? "#dfe5ec" : wet ? "#6b665b" : "#a59d8c");
    if (mirror) { mirror.visible = wet && quality.reflect; mirror.material.uniforms.uWet.value = wet ? 1 : 0; }
    banks.forEach(b => { b.visible = snow; }); tracks.forEach(t => { t.visible = snow; });
    weather.set(now.weather, 1 - now.dark);
  }

  // traffic: before the accident everyone drives on; after it, drivers stop behind the wreck (and behind the ambulance) and a queue builds up
  let since = 0, passed = 0;
  const end = d => reach(d.lane, edge) + d.long / 2 + 0.05, at = c => c.position.x * c.userData.dir;      // where a car leaves the platform, and how far it has come in its own direction
  const onRoad = o => !o.userData.held && !(o.userData.wait > 0) && Math.abs(o.position.x) <= end(o.userData) + 1e-6;
  const ahead = c => { let room = Infinity; const d = c.userData; for (const o of cars) if (o !== c && o.userData.lane === d.lane && onRoad(o)) { const gap = at(o) - at(c); if (gap > 0) room = Math.min(room, gap - (d.long + o.userData.long) / 2 - GAP); } return room; };      // free road up to the car in front
  const roomIn = c => { const d = c.userData, from = -end(d) + d.long + GAP; return !cars.some(o => o !== c && o.userData.lane === d.lane && onRoad(o) && at(o) - o.userData.long / 2 < from); };      // space to come onto the platform
  function frame(real, t) {
    if (!root.visible) return;
    root.updateWorldMatrix(true, true);
    if (now.street) cutter.value.makeScale(0, 0, 0); else cutter.value.copy(top.matrixWorld).invert();      // the round platform hides cars at its edge; the long road of the street view has no edge there
    const dt = real; wind.value = calm ? 0 : t * (now.weather === "storm" ? 5 : 1.9); if (mirror) mirror.material.uniforms.uTime.value = t;
    since = crash.hit ? since + real : 0; const blocked = since > 0 && !calm, wreck = blocked && crash.wreck(), medic = blocked && crash.medic(), ringing = crash.train && !calm;
    for (const c of cars) {
      const d = c.userData; if (d.wait > 0) { d.wait -= real; c.visible = false; continue; }
      const lim = reach(d.lane, edge), out = end(d), leaves = crash.clears(d.lane) && !(since > 1.6 && (medic?.lane !== d.lane || medic.ready));      // the lanes of the accident empty first; drivers come back once the wreck lies still and the ambulance is there
      if (d.held) { if (!blocked || leaves) { c.visible = false; continue; } d.held = false; c.position.x = -d.dir * (out + 0.01); }
      let p = at(c), v = now.street ? d.v : Math.max(5.4, d.v);      // on the platform, cars leaving the accident lanes hurry; seen from the roadside they drive on normally
      if (!leaves) {
        let room = ahead(c);
        if (wreck) { const entry = d.dir > 0 ? wreck[0] : -wreck[1], back = medic && medic.lane === d.lane ? medic.x * d.dir - medic.long / 2 : Infinity, stop = Math.min(entry, back) - GAP, front = p + d.long / 2; if (front < stop + 0.05) room = Math.min(room, stop - front); }
        v = calm ? 0 : Math.min(d.v, Math.max(0, room) * 2.4);
      }
      p += v * real;
      if (Math.abs(p) > out || (leaves && calm)) {
        if (leaves) p = out + 0.01;                                          // waits beyond the edge
        else if (d.extra && !blocked) { d.held = true; p = -out - 2; }        // the queue is over: the extra cars go back out of sight
        else if (roomIn(c)) p = -out;                                        // comes back on at the start of its lane
        else { p = -out - 0.01; d.wait = 0.35; }                              // the queue reaches the edge: try again a moment later
      }
      const x = p * d.dir, was = c.position.x; c.position.x = x; c.visible = Math.abs(x) < out;
      if (spot && c.visible && v > 0.3) { const lead = Math.min(1.2, v * 0.45); if ((was - spot.x) * d.dir < -lead && (x - spot.x) * d.dir >= -lead && t - passed > 0.22) { passed = t; events.passby?.(x, d.lane, v); } }      // the sound of a car that is about to pass you
      d.wheels.forEach(w => { w.rotation.z -= v * real / d.radius; }); d.shell.position.y = calm ? 0 : Math.sin(t * 13 + d.lane * 9) * 0.0025 * Math.min(1, v) + (bump === null ? 0 : 0.035 * Math.exp(-(((Math.abs(x - bump) - 0.32) / 0.12) ** 2)));
      lights(c, now.dark, !leaves && blocked && v < d.v * 0.92, off => Math.abs(x + d.dir * off) < lim);
    }
    for (const l of bells()) l.material.color.set(ringing && Math.floor(t * 2.4) % 2 === l.userData.bell ? "#ff2a18" : "#2a0606").multiplyScalar(ringing ? 4 : 1);
    signal.forEach(l => { const phase = crash.on ? 0 : Math.floor(t / 3) % 3 === 0 ? 0 : Math.floor(t / 3) % 3 === 1 ? 2 : 1; l.material.color.copy(l.userData.lit).multiplyScalar(l.userData.order === phase ? 4 : 0.07); });

    crash.frame(real, t, now); jam.frame(real);
    weather.frame(dt, t); fill.intensity = (fill.userData.base ?? fill.intensity) + 200 * weather.glow;      // lightning lights up everything for a moment
  }

  function clear() {
    const emptied = cars.filter(c => crash.clears(c.userData.lane) && !c.userData.held); crash.clear(); jam.hide(); sample.visible = false;
    const queue = {}; emptied.forEach(c => { const d = c.userData; if (!c.visible) { if (d.extra) { d.held = true; return; } c.position.x = -d.dir * (edge + 0.6); d.wait = queue[d.lane] || 0; queue[d.lane] = d.wait + 4.6 / d.v; } });      // traffic comes back, one car after the other
  }
  clear();

  return {
    root, frame, base, stopped: () => crash.on,
    set(c) {
      const rebuild = ["road", "flags", "name"].some(k => k in c && c[k] !== now[k]) || ("land" in c && (c.land?.kind !== now.land?.kind || c.land?.city !== now.land?.city)) || !cars.length;
      Object.assign(now, c); if (rebuild) build(); else light();
      if (now.weather) crash.ahead({ ...now, half: HALF[now.road] });      // the accident for these conditions is searched for already now
    },
    prepare: () => crash.prepare({ ...now, half: HALF[now.road] }, LANES[now.road]),
    accident: lead => crash.start(lead),                  // resolves at the moment of the first hit; lead: seconds the cars drive towards it first
    street(on) {                                          // the street view: a long road to the horizon, with more traffic
      if (on === !!now.street) return; now.street = on; edge = on ? FAR : EDGE; crash.street(on, FAR); spot = null; weather.root.position.set(0, 0, 0); weather.close(on); nearLamps(on); lampGlow.map = on ? core : flare; lampGlow.color.set("#ffd9a3").multiplyScalar(on ? 3 : 6); build();
    },
    stand(info) {                                         // where you stand: at the roadside about 9 m from the crash (2 road units; a car is about 4.6 m long), with the guard rail or the kerb in front of you
      const half = HALF[now.road], flags = new Set(now.flags.split(",").filter(Boolean)), local = now.road === "local", z = half + (local ? 0.5 : 0.6), rail = flags.has("railway"), side = hasSideRoad(flags);
      const posts = [-1.9, rail ? 1.2 : 1.9, ...[1, 2, 3, 4, 5, 6].flatMap(i => [5.9 + 3.9 * (i - 1), -(5.9 + 3.9 * (i - 1))])], dz = z - info.z, dx = Math.sqrt(Math.max(0.36, 4 - dz * dz));      // lamp posts on the platform and along the long road
      const bad = x => posts.some(p => Math.abs(x - p) < 0.45) || (side && Math.abs(x) < 1.15) || (rail && Math.abs(x - TRACK) < 1.9) || (flags.has("station") && x > -3.3 && x < -1.5) || (local && Math.abs(x - 1.2) < 0.32) || (flags.has("stop") && Math.abs(x - 0.74) < 0.3) || (flags.has("give_way") && Math.abs(x + 0.74) < 0.3);
      const pick = [1, -1, 1.2, -1.2, 0.8, -0.8, 1.45, -1.45, 0.6, -0.6, 1.8, -1.8].map(k => info.x + dx * k).find(x => !bad(x)) ?? info.x + dx;
      const mid = (Math.round(pick / POST - 0.5) + 0.5) * POST, x = local || bad(mid) ? pick : mid;      // halfway between two guard rail posts, so no post stands right in front of you
      spot = { x, z, near: half + 0.24, back: now.street && land().city ? half + 1.48 : undefined }; weather.root.position.set(x, 0, z); plant(); return spot;      // near: you can walk up to the guard rail, not onto the road; back: on a city street, not into the houses behind you
    },
    witness(lead, info) {                                 // the accident lanes stay empty for the cars that are coming, except drivers far enough ahead to be gone in time
      const w = crash.wreck(), th = lead + info.first;
      for (const c of cars) {
        const d = c.userData; if (d.held || !crash.clears(d.lane)) continue;
        const p = at(c), gone = (d.dir > 0 ? w[1] : -w[0]) + 1.4;
        if (!(d.wait > 0) && p > -end(d) + 0.5 && p + d.v * (th - 1.8) > gone) continue;
        c.position.x = d.dir * (end(d) + 0.01); c.visible = false; d.wait = 0;      // waits beyond the end of the road
      }
    },
    watch: () => crash.watch(), trip: () => crash.trip(), helpAt: () => crash.medic(),
    rehearse: () => { tree.visible = true; crash.rehearse(); if (!sample.children.length) sample.add(...block.sample()); sample.visible = true; }, bend: pause => crash.bend(pause),
    normalSpeed: () => crash.normal(), help: () => crash.help(), reset: clear,
    showJam(a, b) {                                       // a line for each model over the queue: longer for a higher severity, on one scale
      const w = crash.wreck(); if (!w || !crash.hit) return;
      const z = HALF[now.road] / 2, side = reach(z, EDGE), left = w[0] - 0.15 + side, right = side - w[1] - 0.15, dir = left >= right ? 1 : -1;      // the side of the wreck with more free road
      jam.show(a, b, { dir, z: dir * z, start: dir > 0 ? w[0] - 0.15 : w[1] + 0.15, unit: Math.min(0.9, (Math.max(left, right) - 0.3) / 4) });
    },
    simpler() { quality.reflect = false; wornOn.value = 0; scenery.simpler(); block.simpler(); light(); },
  };
}
