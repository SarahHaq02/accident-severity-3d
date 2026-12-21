// Things that appear on the road when they are ticked under "What is nearby", and the two big props of the train and storm accidents.
import * as THREE from "three";
import { cut, drawn, flare } from "./assets.js";

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = h > 0.03; b.receiveShadow = true; b.userData.own = true; return b; };
const steel = mat("#8d969f", { metalness: 0.75, roughness: 0.38 }), white = mat("#e9edf0"), dark = mat("#15181c", { roughness: 0.5 }), wall = mat("#c9b79c", { roughness: 0.85 }), roof = mat("#4a4f57", { roughness: 0.8 }), wood = mat("#7a5a3c", { roughness: 0.8 });
const glass = mat("#a9c6d8", { transparent: true, opacity: 0.35, roughness: 0.08, metalness: 0.1 }), lit = new THREE.MeshBasicMaterial({ color: "#fff" });
export const windowLight = on => lit.color.set(on ? "#ffd48a" : "#5d6f80").multiplyScalar(on ? 1.5 : 0.8);

// ---------- road signs, drawn on a small canvas ----------
const word = (x, text, size, y, color) => { x.fillStyle = color; x.font = `800 ${size}px Overpass, system-ui, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 128, y, 190); };
const diamond = paint => x => { x.translate(128, 128); x.rotate(Math.PI / 4); x.fillStyle = "#15181c"; x.beginPath(); x.roundRect(-88, -88, 176, 176, 14); x.fill(); x.fillStyle = "#f6c21c"; x.beginPath(); x.roundRect(-81, -81, 162, 162, 11); x.fill(); x.rotate(-Math.PI / 4); x.translate(-128, -128); paint(x); };
const FACES = {
  give_way: x => { x.lineJoin = "round"; x.beginPath(); x.moveTo(20, 34); x.lineTo(236, 34); x.lineTo(128, 222); x.closePath(); x.fillStyle = "#fff"; x.fill(); x.lineWidth = 30; x.strokeStyle = "#cf2230"; x.stroke(); word(x, "GIVE WAY", 25, 78, "#cf2230"); },
  stop: x => { x.beginPath(); for (let i = 0; i < 8; i++) x.lineTo(128 + 112 * Math.cos((i + 0.5) * Math.PI / 4), 128 + 112 * Math.sin((i + 0.5) * Math.PI / 4)); x.closePath(); x.fillStyle = "#c41e2a"; x.fill(); x.lineWidth = 9; x.strokeStyle = "#fff"; x.save(); x.translate(128, 128); x.scale(0.93, 0.93); x.translate(-128, -128); x.stroke(); x.restore(); word(x, "STOP", 78, 134, "#fff"); },
  no_exit: diamond(x => { word(x, "NO", 50, 104, "#15181c"); word(x, "EXIT", 50, 154, "#15181c"); }),
  bump: diamond(x => word(x, "BUMP", 54, 130, "#15181c")), traffic_calming: diamond(x => word(x, "SLOW", 54, 130, "#15181c")),
  roundabout: diamond(x => { x.strokeStyle = x.fillStyle = "#15181c"; x.lineWidth = 13; for (let i = 0; i < 3; i++) { const a = i * 2.094 - 0.5; x.beginPath(); x.arc(128, 128, 42, a, a + 1.45); x.stroke(); const e = a + 1.62; x.save(); x.translate(128 + Math.cos(e) * 42, 128 + Math.sin(e) * 42); x.rotate(e + Math.PI / 2); x.beginPath(); x.moveTo(20, 0); x.lineTo(-9, -17); x.lineTo(-9, 17); x.fill(); x.restore(); } }),
  station: x => { x.fillStyle = "#1f63b8"; x.beginPath(); x.roundRect(24, 24, 208, 208, 26); x.fill(); word(x, "BUS", 74, 134, "#fff"); },
};
const faces = {};
export function roadSign(kind, x, z, size = 1, tall = 0.62) {
  faces[kind] ||= mat("#ffffff", { map: drawn(256, FACES[kind], true), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.44 * size, 0.44 * size), faces[kind]); face.position.set(x, tall, z + 0.02); face.castShadow = true; face.userData.own = true;
  return [box(0.03, tall + 0.1, 0.03, steel, x, tall / 2, z), face];
}

export function shelter(x, z) {                            // bus stop, open towards the road
  return [box(0.86, 0.035, 0.36, roof, x, 0.66, z), box(0.82, 0.5, 0.012, glass, x, 0.36, z + 0.15), box(0.012, 0.5, 0.3, glass, x + 0.41, 0.36, z), ...[-0.4, 0.4].flatMap(o => [box(0.028, 0.65, 0.028, steel, x + o, 0.325, z + 0.15), box(0.028, 0.65, 0.028, steel, x + o, 0.325, z - 0.13)]), box(0.55, 0.03, 0.12, wood, x - 0.05, 0.19, z + 0.07), ...roadSign("station", x - 0.6, z - 0.1, 0.62, 0.72)];
}
const awning = mat("#ffffff", { map: drawn(64, (x, s) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#c43a3f" : "#f4efe6"; x.fillRect(i * s / 8, 0, s / 8 + 1, s); } }, true), roughness: 0.8 });
const shopName = mat("#ffffff", { map: drawn(256, x => { x.fillStyle = "#23324a"; x.fillRect(0, 0, 256, 256); x.save(); x.translate(128, 128); x.scale(1, 3.4); x.translate(-128, -128); word(x, "MARKET", 58, 130, "#ffe2a8"); x.restore(); }, true), roughness: 0.5 });
export function shop(x, z) {
  const tilt = box(1.24, 0.014, 0.26, awning, x, 0.45, z + 0.46); tilt.rotation.x = 0.42;
  return [box(1.3, 0.72, 0.7, wall, x, 0.36, z), box(1.36, 0.05, 0.76, roof, x, 0.745, z), box(0.72, 0.27, 0.02, lit, x - 0.18, 0.24, z + 0.352), box(0.2, 0.36, 0.02, lit, x + 0.44, 0.19, z + 0.352), box(0.78, 0.17, 0.03, shopName, x, 0.6, z + 0.36), tilt, ...[-0.5, -0.18, 0.14].map(o => box(0.018, 0.27, 0.024, dark, x - 0.04 + o, 0.24, z + 0.354))];
}
const stripes = mat("#ffffff", { map: drawn(128, (x, s) => { for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? "#1b1c1f" : "#f0bd1e"; x.fillRect(0, i * s / 10, s, s / 10 + 1); } }, true), roughness: 0.75 });
export function speedBump(x, half) {
  const g = new THREE.CylinderGeometry(0.11, 0.11, half * 2 - 0.1, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 0.32, 1); if (g.boundingBox === null) g.computeBoundingBox(); if (g.boundingBox.max.y < 0.01) g.scale(1, -1, 1);
  const m = new THREE.Mesh(g, stripes); m.position.set(x, 0.012, 0); m.receiveShadow = true; m.userData.own = true; return m;
}
// crossed boards and two red lamps that flash when a train comes
export function crossbuck(x, z) {
  const boards = [-1, 1].map(s => { const b = box(0.46, 0.075, 0.014, white, x, 0.98, z + 0.02); b.rotation.z = s * 0.75; return b; });
  const lamps = [-0.12, 0.12].map((o, i) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), new THREE.MeshBasicMaterial({ color: "#300" })); l.position.set(x + o, 0.7, z + 0.05); l.userData = { own: true, bell: i }; return l; });
  return { parts: [box(0.035, 1.15, 0.035, steel, x, 0.575, z), ...boards, box(0.36, 0.05, 0.03, dark, x, 0.7, z), ...lamps], lamps };
}

// ---------- the train: a diesel engine and one wagon, facing +x ----------
export function makeTrain() {
  const g = new THREE.Group(), c = (color, extra) => cut(mat(color, extra)), blue = c("#1d4f91", { roughness: 0.4, metalness: 0.2 }), yellow = c("#f2b632", { roughness: 0.45 }), black = c("#17191d", { roughness: 0.7 }), rust = c("#8f3f2c", { roughness: 0.75 }), pane = c("#0c1622", { roughness: 0.08, metalness: 0.6 }), rim = c("#6d757e", { metalness: 0.8, roughness: 0.35 });
  const add = (w, h, d, m, x, y, z = 0) => { const b = box(w, h, d, m, x, y, z); g.add(b); return b; }, X = 1.2;                    // X: middle of the engine
  add(2.5, 0.07, 0.6, black, X, 0.25); add(0.8, 0.13, 0.5, black, X - 0.05, 0.16);
  add(1.5, 0.36, 0.42, blue, X - 0.42, 0.46); add(1.3, 0.03, 0.34, black, X - 0.42, 0.655); for (let i = 0; i < 3; i++) add(0.2, 0.05, 0.24, black, X - 0.95 + i * 0.32, 0.68); add(0.12, 0.1, 0.1, black, X + 0.1, 0.71);
  for (const z of [-0.213, 0.213]) { add(1.5, 0.07, 0.008, yellow, X - 0.42, 0.42, z); for (let i = 0; i < 9; i++) add(0.012, 0.2, 0.012, black, X - 1.05 + i * 0.155, 0.53, z); }
  add(0.44, 0.5, 0.56, blue, X + 0.56, 0.53); add(0.5, 0.04, 0.6, yellow, X + 0.56, 0.8); add(0.4, 0.3, 0.46, blue, X + 0.97, 0.43); add(0.41, 0.06, 0.47, yellow, X + 0.97, 0.42);
  for (const z of [-0.15, 0.15]) add(0.012, 0.15, 0.2, pane, X + 0.785, 0.68, z); for (const z of [-0.283, 0.283]) add(0.28, 0.15, 0.012, pane, X + 0.56, 0.66, z);
  add(0.05, 0.16, 0.58, yellow, X + 1.25, 0.2); add(0.07, 0.06, 0.09, rim, X + 1.3, 0.24); for (const z of [-0.28, 0.28]) { add(2.3, 0.012, 0.012, rim, X, 0.42, z); for (let i = 0; i < 8; i++) add(0.012, 0.15, 0.012, rim, X - 1.13 + i * 0.32, 0.35, z); }
  add(2.25, 0.07, 0.58, black, X - 2.45, 0.25); add(2.15, 0.54, 0.54, rust, X - 2.45, 0.56); for (let i = 0; i < 16; i++) for (const z of [-0.275, 0.275]) add(0.05, 0.5, 0.016, rust, X - 3.45 + i * 0.133, 0.56, z);
  const wheel = new THREE.CylinderGeometry(0.09, 0.09, 0.5, 20).rotateX(Math.PI / 2), wheels = [0.95, 0.65, -0.65, -0.95, -1.75, -2, -2.9, -3.15].map(x => { const w = new THREE.Mesh(wheel, rim); w.position.set(X + x, 0.115, 0); g.add(w); return w; });
  const eye = new THREE.SpriteMaterial({ map: flare, color: new THREE.Color("#fff3d6").multiplyScalar(9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), eyes = [[0.79, 0.785, 0], [1.18, 0.33, -0.15], [1.18, 0.33, 0.15]].map(([x, y, z], i) => { const s = new THREE.Sprite(eye); s.position.set(X + x + 0.03, y, z); s.scale.setScalar(i ? 0.42 : 0.7); g.add(s); return s; });
  g.traverse(o => { o.userData.own = false; if (o.isMesh) o.castShadow = true; }); g.userData = { wheels, eyes, radius: 0.09 }; g.visible = false; return g;
}
