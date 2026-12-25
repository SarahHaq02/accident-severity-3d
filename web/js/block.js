// The front row of a city street in the street view, as in the pictures of the design: houses of brick, plaster or concrete,
// five to eight floors high, with window frames and sills that stand out from the wall, rooms that are lit at night,
// air conditioners, fire escapes on the brick houses, and shops with lit signs and awnings on the ground floor.
// Each kind of part is one merged or instanced mesh for a whole side of the road, so a row costs about a dozen draw calls.
// The rows behind it stay the plain textured towers of scenery.js.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hazy, picture } from "./scenery.js";

const BAY = 0.48, STOREY = 0.54, GROUND = 0.88, CORNER = 0.16, DEEP = 2.6, TOP = 0.2;      // in road units (1 unit is about 4.6 m): a window bay, an upper floor, the shop floor, the wall at each end of a house, how deep a house is, the wall above the top floor
const WIN = [0.25, 0.34];                                 // a window, about 1.15 by 1.55 m
const ROOMS = 32, LIT = 20;                               // rooms in one picture (8 across, 4 down, 128 by 176 pixels each); the first 20 have the light on at night
// the shops: name, colour of the sign, and what is seen inside (0 food on shelves, 1 a cafe, 2 washing machines, 3 a bright store)
const SHOPS = [["CORNER DELI", "#c8402f", 0], ["PHARMACY", "#1f9a66", 3], ["COFFEE", "#7a5236", 1], ["LAUNDROMAT", "#2f5f9e", 2], ["FLOWERS", "#7c3f9a", 3], ["HARDWARE", "#c99a1c", 3],
  ["BAKERY", "#b3563a", 1], ["PIZZA", "#a8322a", 1], ["BOOKS", "#2e5a4f", 0], ["NAILS", "#b04a7a", 3], ["DRY CLEANING", "#3c6f8f", 2], ["GROCERY", "#3f7d2e", 0]];
// photo walls from Poly Haven (assets/street): how many road units one picture covers (bigger than real, so the bricks still show across the road), and the tints that make each house a little different
const KINDS = {
  brick: { tile: 0.62, tints: ["#ffffff", "#d8b7a6", "#b98e7e", "#a7826f", "#e6cdbd"], frames: ["#ece8df", "#26292c", "#33463a", "#5b2f26"] },
  plaster: { tile: 0.8, tints: ["#f1e4cc", "#dcd3c4", "#c9d0d2", "#e6cfac", "#d8c3b0"], frames: ["#f3f0ea", "#4b4640", "#2c3036"] },
  concrete: { tile: 0.9, tints: ["#ffffff", "#dad8cf", "#c4c8cc", "#e2d9c9"], frames: ["#e8e6e0", "#3a3d42", "#5c5f63"] },
};
const f32 = (a, n) => new THREE.Float32BufferAttribute(a, n);
const NOISE = "float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }";      // smooth noise, in GLSL
function sheet(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
function texture(c, colour = true) { const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function plain(css, colour) { const [c, x] = sheet(4, 4); x.fillStyle = css; x.fillRect(0, 0, 4, 4); const t = texture(c, colour); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

// ---------- the pictures, drawn once ----------
function furniture(c, x, y, W, H, r) {                    // dark shapes against the lit wall: a sofa, shelves or a table, a picture, a lamp shade
  c.fillStyle = "rgba(28, 20, 15, 0.82)"; const k = r();
  if (k < 0.35) { c.beginPath(); c.roundRect(x + W * 0.14, y + H * 0.64, W * 0.62, H * 0.18, 6); c.fill(); }
  else if (k < 0.62) c.fillRect(x + W * (r() < 0.5 ? 0.05 : 0.62), y + H * 0.3, W * 0.32, H * 0.52);
  else if (k < 0.84) { c.fillRect(x + W * 0.2, y + H * 0.62, W * 0.56, H * 0.05); c.fillRect(x + W * 0.25, y + H * 0.66, W * 0.04, H * 0.16); c.fillRect(x + W * 0.67, y + H * 0.66, W * 0.04, H * 0.16); }
  if (r() < 0.5) { c.fillStyle = "rgba(34, 24, 18, 0.5)"; c.fillRect(x + W * (0.2 + r() * 0.4), y + H * (0.24 + r() * 0.1), W * 0.22, H * 0.14); }
  if (r() < 0.45) { const lx = x + W * (0.2 + r() * 0.6); c.fillStyle = "rgba(255, 238, 205, 0.95)"; c.beginPath(); c.moveTo(lx - 9, y + H * 0.11); c.lineTo(lx + 9, y + H * 0.11); c.lineTo(lx + 13, y + H * 0.19); c.lineTo(lx - 13, y + H * 0.19); c.fill(); }
}
function curtains(c, x, y, W, H, r) {                     // drawn open, folds of light and shade
  const hue = [32, 4, 140, 210, 46][Math.floor(r() * 5)], w = W * (0.14 + r() * 0.12);
  for (const right of [false, true]) {
    const a = right ? x + W - w : x, g = c.createLinearGradient(a, 0, a + w, 0);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsla(${hue}, 32%, ${i % 2 ? 34 : 50}%, 0.93)`);
    c.fillStyle = g; c.fillRect(a, y, w, H);
  }
}
function blinds(c, x, y, W, H, down, css) { c.fillStyle = css; for (let j = 0; j < H * down; j += 7) c.fillRect(x, y + j, W, 5); }
function rooms(r) {                                       // night: lit rooms with warm or cool light; day: the same rooms, seen dimly through the glass, and closed blinds
  const W = 128, H = 176, [night, n] = sheet(W * 8, H * 4), [day, d] = sheet(W * 8, H * 4);
  n.fillStyle = "#000"; n.fillRect(0, 0, night.width, night.height);
  for (let i = 0; i < ROOMS; i++) {
    const x = (i % 8) * W, y = Math.floor(i / 8) * H;
    n.save(); n.beginPath(); n.rect(x, y, W, H); n.clip();
    if (i < LIT) {
      const kind = r(), hue = kind < 0.7 ? 22 + r() * 20 : kind < 0.86 ? 205 : 222, sat = kind < 0.7 ? 45 + r() * 30 : kind < 0.86 ? 12 : 45, l = kind < 0.7 ? 46 + r() * 20 : kind < 0.86 ? 64 : 30;
      const lx = x + W * (0.25 + r() * 0.5), g = n.createRadialGradient(lx, y + H * 0.18, 4, lx, y + H * 0.35, H * 0.9);
      g.addColorStop(0, `hsl(${hue}, ${sat}%, ${Math.min(92, l + 24)}%)`); g.addColorStop(1, `hsl(${hue}, ${sat}%, ${Math.max(6, l - 24)}%)`);
      n.fillStyle = g; n.fillRect(x, y, W, H); n.fillStyle = `hsla(${hue}, 30%, 10%, 0.55)`; n.fillRect(x, y + H * 0.8, W, H * 0.2);      // the floor
      furniture(n, x, y, W, H, r);
      if (r() < 0.55) curtains(n, x, y, W, H, r); else if (r() < 0.45) blinds(n, x, y, W, H, 0.3 + r() * 0.2, "rgba(232, 222, 200, 0.88)");
    } else if (r() < 0.3) { n.fillStyle = `rgba(70, 110, 190, ${0.08 + r() * 0.1})`; n.fillRect(x, y, W, H); }      // a television in a dark room
    n.restore();
    d.drawImage(night, x, y, W, H, x, y, W, H); d.fillStyle = "rgba(12, 16, 22, 0.82)"; d.fillRect(x, y, W, H);
    if (i >= LIT) { d.save(); d.beginPath(); d.rect(x, y, W, H); d.clip(); if (r() < 0.45) blinds(d, x, y, W, H, 0.3 + r() * 0.6, "rgba(190, 186, 176, 0.9)"); else if (r() < 0.5) curtains(d, x, y, W, H, r); d.restore(); }
  }
  return [texture(day), texture(night)];
}
function goods(c, x0, x1, y, h, r, light) {               // a shelf with packets and bottles on it
  c.fillStyle = "rgba(92, 70, 52, 0.85)"; c.fillRect(x0, y, x1 - x0, 4);
  for (let px = x0 + 4; px < x1 - 10; px += 7 + r() * 6) { const ph = h * (0.45 + r() * 0.5); c.fillStyle = light ? `hsl(${r() < 0.6 ? 205 : r() * 360}, ${15 + r() * 30}%, ${70 + r() * 20}%)` : `hsl(${r() * 360}, ${22 + r() * 26}%, ${42 + r() * 24}%)`; c.fillRect(px, y - ph, 4 + r() * 5, ph); }
}
function interior(c, x, y, W, H, kind, r) {               // a shop seen through its window: lamps in the ceiling, what it sells, and a glass door
  const [top, bottom] = [["#fff0d0", "#e2bd8c"], ["#ffe3bd", "#c99566"], ["#f2f5f3", "#c9d3d6"], ["#fbfdff", "#dde6ec"]][kind], g = c.createLinearGradient(0, y, 0, y + H);
  g.addColorStop(0, top); g.addColorStop(0.75, bottom); g.addColorStop(1, "#6e5440"); c.fillStyle = g; c.fillRect(x, y, W, H);
  c.fillStyle = "rgba(255, 253, 240, 0.95)"; for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + 52 + k * 102, y + 9, 24, 4, 0, 0, Math.PI * 2); c.fill(); }
  const ink = "rgba(48, 34, 26, 0.9)";
  if (kind === 0) {                                       // food or books on shelves along the back wall, and a fridge with a lit door
    for (let s = 0; s < 3; s++) goods(c, x, x + W * 0.78, y + 66 + s * 38, 30, r, false);
    c.fillStyle = "rgba(225, 240, 250, 0.95)"; c.fillRect(x + W * 0.8, y + 34, W * 0.16, H - 52); c.strokeStyle = "rgba(60, 70, 80, 0.8)"; c.lineWidth = 4; c.strokeRect(x + W * 0.8, y + 34, W * 0.16, H - 52);
  } else if (kind === 1) {                                // a cafe: a menu board, a counter with a machine on it, small tables and chairs
    c.fillStyle = "rgba(38, 32, 28, 0.92)"; c.fillRect(x + W * 0.3, y + 26, W * 0.36, 54); c.fillStyle = "rgba(240, 230, 210, 0.8)"; for (let j = 0; j < 4; j++) c.fillRect(x + W * 0.32, y + 34 + j * 11, W * (0.18 + r() * 0.12), 3);
    c.fillStyle = ink; c.fillRect(x + W * 0.22, y + H - 74, W * 0.5, 58); c.fillStyle = "rgba(170, 175, 180, 0.9)"; c.fillRect(x + W * 0.3, y + H - 96, 34, 22);
    for (const tx of [0.08, 0.86]) { c.fillStyle = ink; c.beginPath(); c.ellipse(x + W * tx, y + H - 46, 22, 5, 0, 0, Math.PI * 2); c.fill(); c.fillRect(x + W * tx - 2, y + H - 46, 4, 34); }
  } else if (kind === 2) {                                // a laundromat: a row of washing machines under a shelf
    goods(c, x, x + W, y + 60, 22, r, true);
    for (let k = 0; k < 7; k++) { const mx = x + 10 + k * 72; c.fillStyle = "rgba(236, 238, 240, 0.98)"; c.fillRect(mx, y + H - 92, 62, 80); c.fillStyle = "rgba(40, 52, 64, 0.9)"; c.beginPath(); c.arc(mx + 31, y + H - 48, 20, 0, Math.PI * 2); c.fill(); }
  } else {                                                // a bright store: white shelves with small packets, and a counter
    for (let s = 0; s < 3; s++) goods(c, x, x + W, y + 62 + s * 36, 28, r, true);
    c.fillStyle = "rgba(235, 238, 240, 0.95)"; c.fillRect(x + W * 0.36, y + H - 56, W * 0.34, 44);
  }
  const dx = r() < 0.5 ? x + 12 : x + W - 92; c.fillStyle = "rgba(40, 44, 48, 0.95)"; c.fillRect(dx, y + 30, 80, H - 30); c.fillStyle = "rgba(205, 218, 226, 0.4)"; c.fillRect(dx + 7, y + 37, 66, H - 44);
  c.fillStyle = "rgba(60, 40, 28, 0.55)"; c.fillRect(x, y + H - 12, W, 12);
}
function signs(d, n) {                                    // 12 signs, 512 by 64 pixels; at night the letters glow brighter than the board
  SHOPS.forEach(([name, css], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 64, base = new THREE.Color(css);
    for (const [c, glow] of [[d, false], [n, true]]) {
      const g = c.createLinearGradient(0, y, 0, y + 64); g.addColorStop(0, `#${base.clone().multiplyScalar(glow ? 0.4 : 1.1).getHexString()}`); g.addColorStop(1, `#${base.clone().multiplyScalar(glow ? 0.26 : 0.82).getHexString()}`);
      c.fillStyle = g; c.fillRect(x, y, 512, 64); c.strokeStyle = "rgba(255, 255, 255, 0.3)"; c.lineWidth = 3; c.strokeRect(x + 5, y + 5, 502, 54);
      c.font = "800 38px Overpass, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = glow ? "#fff3d8" : "#f7f3ea";
      if (glow) { c.shadowColor = "#ffe9c0"; c.shadowBlur = 10; } c.fillText(name, x + 256, y + 35, 470); c.shadowBlur = 0;
    }
  });
}
function shops(r) {                                       // the signs on top, four shop interiors (512 by 192) below them
  const [night, n] = sheet(1024, 1024), [day, d] = sheet(1024, 1024);
  n.fillStyle = "#000"; n.fillRect(0, 0, 1024, 1024); d.fillStyle = "#16181b"; d.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 4; i++) { const x = (i % 2) * 512, y = 384 + Math.floor(i / 2) * 192; interior(n, x, y, 512, 192, i, r); d.drawImage(night, x, y, 512, 192, x, y, 512, 192); d.fillStyle = "rgba(18, 20, 24, 0.5)"; d.fillRect(x, y, 512, 192); n.fillStyle = "rgba(40, 22, 8, 0.3)"; n.fillRect(x, y, 512, 192); }      // at night a little darker and warmer, so the goods still show in the glow
  signs(d, n); const t = [texture(day), texture(night)];
  document.fonts?.load("800 38px Overpass").then(() => { signs(d, n); t.forEach(x => { x.needsUpdate = true; }); }).catch(() => {});      // again once the typeface has loaded
  return t;
}
function cage() {                                         // the fire escape's metal: railings (top left), stairs (top right) and the solid landings (bottom); see-through between the bars
  const [c, x] = sheet(256, 256); x.fillStyle = "#fff";
  x.fillRect(0, 0, 128, 7); x.fillRect(0, 58, 128, 4); x.fillRect(0, 121, 128, 7); for (let i = 2; i < 128; i += 12) x.fillRect(i, 0, 3, 128);
  x.fillRect(128, 0, 128, 14); x.fillRect(128, 114, 128, 14); for (let i = 132; i < 256; i += 13) x.fillRect(i, 14, 5, 100);
  x.fillRect(0, 128, 256, 128); x.fillStyle = "#b8b8b8"; for (let j = 132; j < 256; j += 6) x.fillRect(0, j, 256, 2);
  return texture(c);
}
function grille() {                                       // the front of an air conditioner
  const [c, x] = sheet(64, 64); x.fillStyle = "#d4d2ca"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#8d8b85";
  for (let j = 8; j < 56; j += 4) x.fillRect(6, j, 52, 2); x.fillStyle = "#6f6d68"; x.fillRect(0, 60, 64, 4);
  return texture(c);
}
function stripes() { const [c, x] = sheet(64, 8); x.fillStyle = "#ffffff"; x.fillRect(0, 0, 64, 8); x.fillStyle = "#d2d2d2"; for (let i = 0; i < 64; i += 16) x.fillRect(i, 0, 8, 8); const t = texture(c); t.wrapS = THREE.RepeatWrapping; return t; }

// ---------- the repeated parts ----------
const noBack = g => { g.setIndex(Array.from(g.index.array.slice(0, 30))); return g; };      // a box without the face against the wall (box faces: +x, -x, +y, -y, +z, -z)
const bar = (w, h, d, x, y, z) => noBack(new THREE.BoxGeometry(w, h, d)).translate(x, y, z);
function frameUnit() {                                    // round one window: frame, sill and lintel stand out from the wall; the sash bars stand in front of the glass
  const [w, h] = WIN, b = 0.03, d = 0.028;
  return mergeGeometries([bar(b, h + 2 * b, d, -(w + b) / 2, 0, d / 2), bar(b, h + 2 * b, d, (w + b) / 2, 0, d / 2), bar(w, b, d, 0, (h + b) / 2, d / 2), bar(w, b, d, 0, -(h + b) / 2, d / 2),
    bar(w + 0.09, 0.024, 0.065, 0, -h / 2 - b - 0.012, 0.0325), bar(w + 0.07, 0.034, 0.024, 0, h / 2 + b + 0.017, 0.012), bar(w, 0.016, 0.012, 0, h * 0.06, 0.012), bar(0.014, h, 0.01, 0, 0, 0.011)]);
}
const squeeze = (g, u0, v0, u1, v1) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0)); return g; };
function escapeUnit() {                                   // one landing of a fire escape, two bays wide, with its railing and the stair up to the next landing
  const FW = 2 * BAY + 0.14, FD = 0.26, RH = 0.22, run = FW - 0.3;
  return mergeGeometries([squeeze(new THREE.BoxGeometry(FW, 0.014, FD), 0, 0, 1, 0.5).translate(0, 0, FD / 2),
    squeeze(new THREE.PlaneGeometry(FW, RH), 0, 0.5, 0.5, 1).translate(0, RH / 2, FD),
    squeeze(new THREE.PlaneGeometry(FD, RH), 0, 0.5, 0.12, 1).rotateY(Math.PI / 2).translate(FW / 2, RH / 2, FD / 2),
    squeeze(new THREE.PlaneGeometry(FD, RH), 0, 0.5, 0.12, 1).rotateY(-Math.PI / 2).translate(-FW / 2, RH / 2, FD / 2),
    squeeze(new THREE.PlaneGeometry(Math.hypot(run, STOREY), 0.15), 0.5, 0.5, 1, 1).rotateX(-Math.PI / 2).rotateZ(Math.atan2(STOREY, run)).translate(0, STOREY / 2, FD * 0.5)]);
}
function awningUnit() {                                   // a sloping awning one unit wide with a short valance; stretched to the width of the shop
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", f32([-0.5, 0, 0, 0.5, 0, 0, 0.5, -0.14, 0.28, -0.5, -0.14, 0.28, -0.5, -0.14, 0.28, 0.5, -0.14, 0.28, 0.5, -0.2, 0.282, -0.5, -0.2, 0.282], 3));
  g.setAttribute("uv", f32([0, 1, 5, 1, 5, 0, 0, 0, 0, 1, 5, 1, 5, 0, 0, 0], 2)); g.setIndex([0, 3, 2, 0, 2, 1, 4, 7, 6, 4, 6, 5]); g.computeVertexNormals(); return g;
}

export function makeBlock(whiten) {
  const named = (m, name) => { m.name = name; return whiten(m); };      // "bark": snow settles only on top
  const white = plain("#ffffff", true);                  // stands in until the photos have loaded
  const spill = { value: 0 }, dirt = { value: 1 }, behind = [];      // behind: the fine parts of the houses behind you, which a slow computer leaves out
  const lowLight = m => {                                 // old walls: patches of dirt and a darker foot; at night the shop windows light the lowest metres
    m.onBeforeCompile = s => {
      s.uniforms.uSpill = spill; s.uniforms.uDirt = dirt;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWall;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = vec2(position.x + position.z, position.y);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uSpill, uDirt; varying vec2 vWall;\n${NOISE}`)
        .replace("#include <map_fragment>", "#include <map_fragment>\nif (uDirt > .5) { float dirt = wn(vWall * vec2(1.1, .32)) * .6 + wn(vWall * vec2(4.3, 1.4) + 7.) * .4; diffuseColor.rgb *= (.8 + .32 * dirt) * mix(.74, 1., smoothstep(.02, .7, vWall.y)); }")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uSpill * vec3(1., .7, .42) * .16 * smoothstep(1.3, .1, vWall.y) * diffuseColor.rgb;");
    };
    m.customProgramCacheKey = () => "street-wall"; return m;
  };
  const walls = Object.fromEntries(Object.keys(KINDS).map(k => [k, hazy(lowLight(new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, map: white, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 })))]));
  const trim = hazy(named(new THREE.MeshStandardMaterial({ color: "#d9d4ca", map: white, roughness: 0.85, envMapIntensity: 0.3 }), "bark cornice"));
  const metal = hazy(named(new THREE.MeshStandardMaterial({ color: "#2a2d31", metalness: 0.5, roughness: 0.5 }), "bark shopfront"));
  const frames = hazy(named(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6, envMapIntensity: 0.4 }), "bark frame"));
  const cooler = hazy(named(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.55 }), "bark conditioner"));
  const escape = hazy(named(new THREE.MeshStandardMaterial({ color: "#2b2e31", metalness: 0.55, roughness: 0.55, alphaTest: 0.5, side: THREE.DoubleSide }), "bark escape"));
  const awning = hazy(named(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide }), "bark awning"));
  const panes = hazy(new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0, roughness: 0.08, metalness: 0.15, envMapIntensity: 1 }));
  const shop = hazy(new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.3, roughness: 0.2, metalness: 0.05, envMapIntensity: 0.6 }));
  const pave = named(new THREE.MeshStandardMaterial({ color: "#ffffff", map: white, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), "pavement");
  const day = { wall: new THREE.Color("#ffffff"), trim: trim.color.clone() };
  let drawn = false, lean = false, FRAME, COOLER, ESCAPE, AWNING;
  function dress() {                                      // the pictures are drawn and the photos asked for the first time a row is built (during the warm-up)
    if (drawn) return; drawn = true;
    let seed = 5; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    [panes.map, panes.emissiveMap] = rooms(r); [shop.map, shop.emissiveMap] = shops(r); escape.map = cage(); cooler.map = grille(); awning.map = stripes();
    FRAME = frameUnit(); COOLER = mergeGeometries([new THREE.BoxGeometry(0.15, 0.1, 0.12)]); ESCAPE = escapeUnit(); AWNING = awningUnit();      // merged: the road only joins plain boxes
    for (const [name, used] of [["brick", [walls.brick]], ["plaster", [walls.plaster]], ["concrete", [walls.concrete, trim]], ["pavement", [pave]]])
      picture(`assets/street/${name}_colour.webp`, true).then(t => { for (const m of used) m.map = t; }).catch(error => console.warn(error));      // the plain colours stay
  }

  // one side of the road: houses from x = from to x = to along it, their fronts at z, facing the road (side -1: the far side, +1: the near side);
  // walk: the width of the pavement in front of them; holes: stretches kept free (in the row's own x, which runs the other way on the near side)
  // fine: houses whose middle is closer than this to the crash get frames, air conditioners, fire escapes and awnings; further away the fog hides them
  function row({ from, to, z, side, walk, r, holes = [], force = null, fine = 17 }) {
    dress(); if (side > 0) behind.length = 0; if (side > 0 && lean) fine = 0;
    const P = { brick: [], plaster: [], concrete: [], trim: [], metal: [], panes: [], shop: [], pave: [] }, F = [], FC = [], A = [], E = [], W = [], WC = [];
    const T = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), at = (x, y, zz, sx = 1, sy = 1) => new THREE.Matrix4().compose(T.set(x, y, zz), Q, S.set(sx, sy, 1));
    const box = (w, h, d, x, y, zz) => new THREE.BoxGeometry(w, h, d).translate(x, y, zz);
    const quad = (x0, y0, x1, y1, zz, [u0, v0, u1, v1]) => {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", f32([x0, y0, zz, x1, y0, zz, x1, y1, zz, x0, y1, zz], 3)); g.setAttribute("normal", f32([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      g.setAttribute("uv", f32([u0, v0, u1, v0, u1, v1, u0, v1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
    };
    const face = (pts, nrm, tile, tint, along) => {        // a wall with the photo laid on in road units; along: the axis the picture runs along
      const g = new THREE.BufferGeometry(); g.setAttribute("position", f32(pts.flat(), 3)); g.setAttribute("normal", f32([...nrm, ...nrm, ...nrm, ...nrm], 3));
      g.setAttribute("uv", f32(pts.flatMap(p => [p[along] / tile, p[1] / tile]), 2)); g.setAttribute("color", f32([0, 1, 2, 3].flatMap(() => [tint.r, tint.g, tint.b]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
    };
    const room = i => { const x = (i % 8) * 128, y = Math.floor(i / 8) * 176; return [(x + 1) / 1024, 1 - (y + 175) / 704, (x + 127) / 1024, 1 - (y + 1) / 704]; };
    const sign = i => { const x = (i % 2) * 512, y = Math.floor(i / 2) * 64; return [(x + 2) / 1024, 1 - (y + 62) / 1024, (x + 510) / 1024, 1 - (y + 2) / 1024]; };
    const inside = i => { const x = (i % 2) * 512, y = 384 + Math.floor(i / 2) * 192; return [(x + 2) / 1024, 1 - (y + 190) / 1024, (x + 510) / 1024, 1 - (y + 2) / 1024]; };
    const deck = SHOPS.map((_, k) => k).sort(() => r() - 0.5); let dealt = 0;      // every shop once before any comes again
    const house = (x0, bays, forced) => {
      const kind = forced || (r() < 0.56 ? "brick" : r() < 0.55 ? "plaster" : "concrete"), K = KINDS[kind], w = bays * BAY + 2 * CORNER, x1 = x0 + w, mid = (x0 + x1) / 2;
      const floors = forced ? 4 : 4 + Math.floor(r() * 4), H = GROUND + floors * STOREY + TOP, zf = forced ? 0 : -r() * 0.05, near = forced || Math.abs(mid) < fine;
      const tint = new THREE.Color(K.tints[Math.floor(r() * K.tints.length)]), frame = new THREE.Color(K.frames[Math.floor(r() * K.frames.length)]);
      P[kind].push(face([[x0, 0, zf], [x1, 0, zf], [x1, H, zf], [x0, H, zf]], [0, 0, 1], K.tile, tint, 0),      // the front and both ends
        face([[x0, 0, zf - DEEP], [x0, 0, zf], [x0, H, zf], [x0, H, zf - DEEP]], [-1, 0, 0], K.tile, tint, 2), face([[x1, 0, zf], [x1, 0, zf - DEEP], [x1, H, zf - DEEP], [x1, H, zf]], [1, 0, 0], K.tile, tint, 2));
      const top = box(w + 0.06, 0.08, 0.07, mid, H - 0.06, zf + 0.035), band = box(w, 0.06, 0.04, mid, GROUND, zf + 0.02);      // the cornice, and the band over the shops
      for (const [g, l, h] of [[top, w + 0.06, 0.08], [band, w, 0.06]]) squeeze(g, 0, 0, l / 0.62, h / 0.62);
      P.trim.push(top, band);
      const sx = forced ? 1 : 0.92 + r() * 0.18, sy = forced ? 1 : 0.94 + r() * 0.1, esc = kind === "brick" && bays >= 5 && (forced || r() < 0.75) ? 1 + Math.floor(r() * (bays - 3)) : -1;
      for (let k = 0; k < floors; k++) for (let b = 0; b < bays; b++) {
        const xc = x0 + CORNER + (b + 0.5) * BAY, y0 = GROUND + k * STOREY + 0.1, hh = WIN[1] * sy, ww = WIN[0] * sx;
        if (near) { F.push(at(xc, y0 + hh / 2, zf, sx, sy)); FC.push(frame); }
        P.panes.push(quad(xc - ww / 2, y0, xc + ww / 2, y0 + hh, zf + 0.006, room(r() < 0.48 ? Math.floor(r() * LIT) : LIT + Math.floor(r() * (ROOMS - LIT)))));
        if (near && b !== esc && b !== esc + 1 && (forced ? k === 0 && b === 0 : r() < 0.12)) A.push(at(xc + (r() - 0.5) * 0.05, y0 + 0.058, zf + 0.06));
      }
      if (near && esc >= 0) for (let k = 0; k < floors; k++) E.push(at(x0 + CORNER + (esc + 1) * BAY, GROUND + k * STOREY + 0.04, zf, k % 2 ? -1 : 1));
      const n = w > 3 ? 2 : 1, ws = (w - 2 * CORNER - (n - 1) * 0.12) / n;      // one or two shops on the ground floor
      for (let j = 0; j < n; j++) {
        const s0 = x0 + CORNER + j * (ws + 0.12), s1 = s0 + ws, c = (s0 + s1) / 2; const pick = deck[dealt++ % deck.length];
        P.shop.push(quad(s0 + 0.04, 0.06, s1 - 0.04, 0.62, zf + 0.012, inside(SHOPS[pick][2])), quad(s0 + 0.02, 0.665, s1 - 0.02, 0.835, zf + 0.043, sign(pick)));
        P.metal.push(box(ws - 0.02, 0.18, 0.035, c, 0.75, zf + 0.022)); if (near) P.metal.push(box(ws, 0.03, 0.03, c, 0.635, zf + 0.015), box(0.035, 0.62, 0.03, s0 + 0.0175, 0.31, zf + 0.015), box(0.035, 0.62, 0.03, s1 - 0.0175, 0.31, zf + 0.015), box(ws, 0.06, 0.03, c, 0.03, zf + 0.015));
        if (near && ws > 1.2) P.metal.push(box(0.025, 0.56, 0.025, s0 + ws * (r() < 0.5 ? 0.36 : 0.64), 0.34, zf + 0.0125));
        if (near && (forced || r() < 0.55)) { W.push(at(c, 0.655, zf, ws, 1)); WC.push(new THREE.Color(SHOPS[pick][1]).multiplyScalar(0.85)); }
      }
    };
    let x = from, i = 0;
    while (x < to - 2 * BAY - 2 * CORNER) {
      let bays = force ? 5 : 4 + Math.floor(r() * 5), w = bays * BAY + 2 * CORNER;
      const hole = holes.find(([a, b]) => x + w > a && x < b);
      if (hole) { const fit = Math.floor((hole[0] - x - 2 * CORNER) / BAY); if (fit >= 2) house(x, fit); x = Math.max(x, hole[1]); continue; }
      if (x + w > to) { bays = Math.floor((to - x - 2 * CORNER) / BAY); if (bays < 2) break; w = bays * BAY + 2 * CORNER; }
      house(x, bays, force?.[i]); i++; x += w + (!force && r() < 0.1 ? 0.2 + r() * 0.3 : 0);
      if (force && i >= force.length) break;
    }
    if (walk) {                                           // the pavement, from under the houses to the grass beside the road
      const g = new THREE.BufferGeometry(), y = 0.004, a = -0.05;
      g.setAttribute("position", f32([from, y, walk, to, y, walk, to, y, a, from, y, a], 3)); g.setAttribute("normal", f32([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      g.setAttribute("uv", f32([from, walk, to, walk, to, a, from, a].map(v => v / 0.65), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); P.pave.push(g);
    }
    const out = [], place = m => { m.position.z = z; m.rotation.y = side > 0 ? Math.PI : 0; m.castShadow = m.receiveShadow = false; out.push(m); return m; };
    for (const [k, m] of [["brick", walls.brick], ["plaster", walls.plaster], ["concrete", walls.concrete], ["trim", trim], ["metal", metal], ["panes", panes], ["shop", shop], ["pave", pave]]) {
      if (!P[k].length) continue; const o = place(new THREE.Mesh(mergeGeometries(P[k]), m)); o.userData.own = true; if (k === "shop") o.userData.mirror = true;      // the shops are seen in the wet road
      if (m.vertexColors) o.renderOrder = 1;            // the walls last: where a window, a car or a tree is in front, the wall is not worked out
    }
    const many = (geo, m, list, colours) => {
      if (!list.length) return; const o = new THREE.InstancedMesh(geo, m, list.length); list.forEach((x, k) => o.setMatrixAt(k, x)); colours?.forEach((c, k) => o.setColorAt(k, c));
      o.computeBoundingSphere(); o.userData.drop = () => o.dispose(); place(o); if (side > 0) behind.push(o);      // the shared shape stays; only the copies go
    };
    many(FRAME, frames, F, FC); many(COOLER, cooler, A); many(ESCAPE, escape, E); many(AWNING, awning, W, WC);
    return out;
  }

  return {
    row, DEEP,
    sample() {                                            // one house of each kind, very small: so every material is prepared during the warm-up
      let s = 3; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      return row({ from: 0, to: 12, z: 0, side: -1, walk: 0.5, r, force: ["brick", "plaster", "concrete"] }).map(m => { m.scale.setScalar(1e-4); return m; });
    },
    night(on) {
      spill.value = on ? 1 : 0; panes.emissiveIntensity = on ? 1.25 : 0; shop.emissiveIntensity = on ? 1.2 : 0.3;
      Object.values(walls).forEach(m => { m.color.copy(day.wall).multiplyScalar(on ? 0.42 : 1); }); trim.color.copy(day.trim).multiplyScalar(on ? 0.5 : 1);
    },
    weather(wet, snow) { pave.color.set(snow ? "#ffffff" : wet ? "#8a8a8a" : "#ffffff"); pave.roughness = wet && !snow ? 0.45 : 1; },
    simpler() {                                           // a computer that is still too slow: clean walls, and the houses behind you without their fine parts
      lean = true; dirt.value = 0; behind.forEach(o => { o.visible = false; });
    },
  };
}
