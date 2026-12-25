// Real vehicle models with shiny paint, turning wheels and working lights. Every car drives towards +x.
// The models (src/make_vehicles.py): "Generic passenger car pack" and "Generic civil service vehicles pack" by Comrade1280, CC BY 4.0.
import * as THREE from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { core, cut, flare, pool, underCar } from "./assets.js";

// where the lamps are on each model: [headlight height, tail light height, distance from the middle]
const LAMPS = { hatch: [0.159, 0.194, 0.13], sedan: [0.153, 0.161, 0.156], suv: [0.154, 0.197, 0.163], pickup: [0.169, 0.233, 0.165], compact: [0.16, 0.172, 0.128], taxi: [0.121, 0.156, 0.144], police: [0.124, 0.16, 0.148], ambulance: [0.174, 0.2, 0.154] };
const LIVERY = new Set(["taxi", "police", "ambulance"]);      // these keep the colours of their own paint
const spark = (color, power) => new THREE.SpriteMaterial({ map: flare, color: new THREE.Color(color).multiplyScalar(power), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const HEAD = spark("#fff1d0", 3.4), TAIL = spark("#ff1c14", 2), BRAKE = spark("#ff1c14", 7), AMBER = spark("#ff8a12", 4.5), RED = spark("#ff1712", 6), BLUE = spark("#2a62ff", 7);
const flat = (map, color, blending) => new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending, polygonOffset: true, polygonOffsetFactor: -2 });
const SHADE = cut(flat(underCar, "#000000", THREE.NormalBlending)), POOL = cut(flat(pool, "#ffe2ae", THREE.AdditiveBlending));
const PLATE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const BEAM = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uOn: { value: 0 } },
  vertexShader: "varying float vK; varying vec3 vN, vV; void main(){ vK = position.x / 1.7; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
  fragmentShader: "uniform float uOn; varying float vK; varying vec3 vN, vV; void main(){ float soft = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(1., .88, .66), uOn * soft * pow(1. - vK, 2.)); }" });
const CONE = new THREE.CylinderGeometry(0.28, 0.03, 1.7, 24, 1, true).rotateZ(-Math.PI / 2).translate(0.85, 0, 0);

const paints = new Map();
function paint(source, tint) {
  const key = source.name + tint;
  if (!paints.has(key)) {
    const m = cut(new THREE.MeshPhysicalMaterial({ map: source.map, color: tint, metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.25 })), clip = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => { clip(s, r); s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture2D(map, vMapUv); diffuseColor.rgb = sampledDiffuseColor.rgb * mix(vec3(1.), diffuse, sampledDiffuseColor.a);"); };      // the alpha of the texture marks the paint: trim, grille and lamps keep their colour
    m.customProgramCacheKey = () => "cut-paint"; paints.set(key, m);
  }
  return paints.get(key);
}
const plain = new Map();
function other(source) {
  if (!plain.has(source.name)) {
    const m = cut(source.clone()); if (source.name.endsWith("glass")) Object.assign(m, { envMapIntensity: 1.8 }); if (source.name.endsWith("wheel")) Object.assign(m, { roughness: 0.55, metalness: 0.2 });
    plain.set(source.name, m);
  }
  return plain.get(source.name);
}

export function makeCar(library, type, tint, { crumples = false } = {}) {
  const g = new THREE.Group(), shell = new THREE.Group(), src = library[type], [headY, tailY, side] = LAMPS[type], wheels = [], damaged = [], shape = src.children.find(c => c.name.endsWith("_body")); shape.geometry.computeBoundingBox();
  g.add(shell); if (LIVERY.has(type)) tint = "#ffffff";
  let body, bar = null;
  for (const part of src.children) {
    const isBody = part.name.endsWith("_body"), isWheel = /wheel[FR]$/.test(part.name);
    const m = new THREE.Mesh(crumples && !isWheel ? crumple(part, shape.geometry.boundingBox, isBody) : part.geometry, isBody ? paint(part.material, tint) : other(part.material));
    m.position.copy(part.position); m.castShadow = !part.name.endsWith("Windows"); m.receiveShadow = isBody;
    if (isWheel) { wheels.push(m); g.add(m); } else shell.add(m);
    if (isBody) body = m; if (crumples && !isWheel) damaged.push(m);
    if (part.name.endsWith("_bar")) { part.geometry.computeBoundingBox(); bar = part.geometry.boundingBox; }      // the light bar on the roof of the police car
  }
  const b = shape.geometry.boundingBox, long = b.max.x - b.min.x, wide = b.max.z - b.min.z;
  const lamp = (m, x, y, z, s) => { const p = new THREE.Sprite(m); p.position.set(x, y, z); p.scale.setScalar(s); shell.add(p); return p; };
  const heads = [-side, side].map(z => lamp(HEAD, b.max.x - 0.01, headY, z, 0.3)), tails = [-side, side].map(z => lamp(TAIL, b.min.x - 0.005, tailY, z, 0.22));
  const beams = [-side, side].map(z => { const c = new THREE.Mesh(CONE, BEAM); c.position.set(b.max.x, headY, z); c.rotation.z = -0.05; shell.add(c); return c; });
  const shade = new THREE.Mesh(PLATE, SHADE); shade.scale.set(long * 1.36, 1, wide * 1.62); shade.position.y = 0.03;
  const glow = new THREE.Mesh(PLATE, POOL); glow.scale.set(2.1, 1, 1.15); glow.position.set(b.max.x + 1.02, 0.036, 0);
  g.add(shade, glow);
  g.userData = { type, long, wide, tall: b.max.y, wheels, heads, tails, beams, glow, shade, shell, body, damaged, box: b, bar, radius: wheels[0].position.y, dir: 1, v: 0 };
  return g;
}

// lights: how dark it is (0 to 1), whether the driver is braking, and which lamps are still on the platform
export function lights(car, dark, braking, inside) {
  const u = car.userData, on = dark > 0.3;
  u.heads.forEach(h => { h.visible = on && inside(u.long / 2); }); u.tails.forEach(t => { t.visible = (on || braking) && inside(-u.long / 2); t.material = braking ? BRAKE : TAIL; });
  u.beams.forEach(b => { b.visible = on && inside(u.long / 2 + 1.1); }); u.glow.visible = on && inside(u.long / 2);
}
// from the roadside the lamps are small bright points with a thin glow; seen from high above the platform they need the wider glow to show at all
export const nearLamps = on => { for (const m of [HEAD, TAIL, BRAKE, AMBER, RED, BLUE]) m.map = on ? core : flare; };
export const setBeams = (strength, wet) => { BEAM.uniforms.uOn.value = strength; POOL.opacity = wet ? 0.75 : 0.6; };

export function flashers(car, kind) {                    // hazard lamps on a crashed car, or the bar on the ambulance
  const u = car.userData, out = [], b = u.box;
  const add = (m, x, y, z, s) => { const p = new THREE.Sprite(m); p.position.set(x, y, z); p.scale.setScalar(s); u.shell.add(p); out.push(p); };
  if (kind === "hazard") for (const x of [b.max.x - 0.05, b.min.x + 0.01]) for (const z of [-u.wide * 0.4, u.wide * 0.4]) add(AMBER, x, x > 0 ? LAMPS[u.type][0] : LAMPS[u.type][1], z, 0.3);
  else if (kind === "police" && u.bar) { const x = (u.bar.min.x + u.bar.max.x) / 2, y = u.bar.max.y + 0.004; for (const z of [-0.075, 0.075, -0.035, 0.035]) add(z < 0 ? RED : BLUE, x, y, z, 0.34); }
  else for (const [x, y, z] of [[0.15, 0.455, 0.19], [-0.6, 0.43, 0.17]]) for (const s of [-1, 1]) add((s > 0) === (x > 0) ? RED : BLUE, x, y, z * s, 0.45);      // the corners of the ambulance's box
  return out;
}

// the damaged shapes of the same car: front, back, left or right pushed in, with bent metal. Each is calculated once per model.
export const DAMAGE = ["front", "back", "left", "right"];
const bentShapes = new Map();
export async function bend(library, types, pause) {      // all damaged shapes ahead of time, one part at a time with a pause between: no long freeze
  for (const type of types) {
    const src = library[type], shape = src.children.find(c => c.name.endsWith("_body")); shape.geometry.computeBoundingBox();
    for (const part of src.children) if (!/wheel[FR]$/.test(part.name) && !bentShapes.has(part.name)) { crumple(part, shape.geometry.boundingBox, part.name.endsWith("_body")); await pause(); }
  }
}
function crumple(part, area, fine) {
  if (bentShapes.has(part.name)) return bentShapes.get(part.name);
  const g = fine ? new TessellateModifier(0.075, 4).modify(part.geometry) : part.geometry.clone(), p = g.attributes.position, O = g.attributes.normal, { min, max } = area, zone = 0.4;
  const flat = a => { const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } return f; }, P0 = flat(p), N0 = flat(O);        // the files store positions as small whole numbers
  const n = (a, b, c) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
  const shapes = DAMAGE.map((where, w) => {
    const bent = new THREE.BufferGeometry(), q = new THREE.BufferAttribute(P0.slice(), 3), Q = q.array, dp = new Float32Array(p.count * 3), dn = new Float32Array(p.count * 3); bent.setAttribute("position", q); if (g.index) bent.setIndex(g.index);
    const [ox, oy, oz] = part.position.toArray();
    for (let i = 0; i < p.count; i++) {      // most points are far from the dent: they are skipped before the costly noise is worked out
      const j = i * 3, X = P0[j], Y = P0[j + 1], Z = P0[j + 2], x = X + ox, y = Y + oy, z = Z + oz;
      if (w < 2) {
        const s = w ? -1 : 1, k = Math.max(0, w ? (min.x + zone - x) / zone : (x - max.x + zone) / zone); if (!k) continue;
        const a = n(Math.round(y * 14), Math.round(z * 14), 1 + w) - 0.5, c = n(Math.round(x * 16), Math.round(z * 12), 2 + w) - 0.5, hood = y > 0.17 ? 1 : 0.25;
        Q[j] = X - s * (w ? 0.19 : 0.24) * k ** 1.15 * (0.85 + 0.45 * a + (z > 0 ? 0.2 : -0.1)); Q[j + 1] = Y + hood * (Math.sin(Math.min(1, k) * Math.PI) * 0.085 + c * 0.06 * k) - 0.03 * k * k; Q[j + 2] = Z + z * 0.07 * k + a * 0.05 * k;
      } else {
        const s = w === 3 ? 1 : -1, k = Math.max(0, (s * z - max.z + 0.17) / 0.17) * Math.exp(-((x / 0.34) ** 2)); if (k < 0.02) continue;
        const a = n(Math.round(y * 14), Math.round(x * 14), 1 + w) - 0.5, c = n(Math.round(x * 16), Math.round(z * 12), 2 + w) - 0.5;
        Q[j] = X + c * 0.03 * k; Q[j + 1] = Y + a * 0.04 * k; Q[j + 2] = Z - s * 0.13 * k * (0.85 + 0.6 * a);
      }
    }
    bent.computeVertexNormals(); const N = bent.attributes.normal;
    for (let i = 0; i < p.count * 3; i++) dp[i] = q.array[i] - P0[i]; for (let i = 0; i < p.count; i++) if (dp[i * 3] || dp[i * 3 + 1] || dp[i * 3 + 2]) for (let j = 0; j < 3; j++) dn[i * 3 + j] = N.array[i * 3 + j] - N0[i * 3 + j];
    return [new THREE.BufferAttribute(dp, 3), new THREE.BufferAttribute(dn, 3)];
  });
  g.morphAttributes.position = shapes.map(s => s[0]); g.morphAttributes.normal = shapes.map(s => s[1]); g.morphTargetsRelative = true; bentShapes.set(part.name, g); return g;
}
