// The traffic jam that each model's answer means. In US Accidents, severity is the effect on traffic: 1 is a short delay, 4 a long one.
// Over the queue behind the wreck, one line per model, on one scale: the longer the line, the longer traffic is held up.
// The length shows the severity level, not minutes: the data has no reliable time for how long a jam lasted.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { MODEL_COLOR } from "./config.js";
import { calm } from "./geo.js";
import { digit } from "./models.js";

export const DELAY = ["short delay", "moderate delay", "long delay", "very long delay"];
const HIGH = { a: 1.08, b: 0.8 };                         // height of each line over the road, above the roofs of the cars

export function createJam(top) {
  const root = new THREE.Group(); root.visible = false; top.add(root);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0), ball = new THREE.SphereGeometry(1, 16, 12);      // a tube from 0 to 1 along x
  const faint = new THREE.MeshBasicMaterial({ color: "#8fa3bd", transparent: true, opacity: 0.45, depthWrite: false }), mark = new THREE.MeshBasicMaterial({ color: "#c4d2e6", transparent: true, opacity: 0.75, depthWrite: false });
  const lines = ["a", "b"].map(id => {
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(MODEL_COLOR[id]).multiplyScalar(1.6) });
    const line = new THREE.Mesh(tube, glow), track = new THREE.Mesh(tube, faint), cap = new THREE.Mesh(ball, glow), start = new THREE.Mesh(ball, glow);
    const el = document.createElement("div"); el.className = "jam"; const tag = new CSS2DObject(el); tag.center.set(0.5, id === "a" ? 1.25 : -0.3);      // A's label above its line, B's below
    for (const o of [line, track, cap, start]) o.position.y = HIGH[id];
    line.scale.set(0.001, 0.05, 0.05); track.scale.set(1, 0.014, 0.014); cap.scale.setScalar(0.08); start.scale.setScalar(0.06); tag.position.y = HIGH[id];
    root.add(track, line, cap, start, tag);
    return { id, line, track, cap, tag, el, k: 0, want: 0 };
  });
  const ruler = [0, 1, 2, 3, 4].map(i => {                // the scale: a post down to the road for each severity level, so the lines measure a stretch of the road
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.02, HIGH.a + 0.08, 0.02), i ? faint : mark), g = new THREE.Group(); post.position.y = (HIGH.a + 0.08) / 2; g.add(post);
    if (i) { const n = digit(i); n.position.y = HIGH.a + 0.26; n.scale.setScalar(0.3); g.add(n); }
    root.add(g); return g;
  });
  let unit = 0.8;

  return {
    // dir: the way the cars in the queue drive; the lines grow the other way, from the wreck back along the queue
    show(a, b, { dir, z, start, unit: u }) {
      unit = u; root.position.set(start, 0, z); root.scale.x = -dir; root.visible = true;
      ruler.forEach((g, i) => { g.position.x = i * unit; });
      lines.forEach(l => {
        const r = l.id === "a" ? a : b; l.want = r.expected_severity * unit; l.k = calm ? l.want : 0; l.track.scale.x = 4 * unit;
        l.el.innerHTML = `<i style="background:${MODEL_COLOR[l.id]}"></i>${l.id.toUpperCase()}: <b>${r.severity}</b> ${DELAY[r.severity - 1]}`; l.el.classList.remove("on");
      });
    },
    hide() { root.visible = false; lines.forEach(l => { l.k = l.want = 0; l.el.classList.remove("on"); }); },
    frame(dt) {
      if (!root.visible) return;
      for (const l of lines) {
        l.k += (l.want - l.k) * Math.min(1, dt * 2.2); const x = Math.max(0.001, l.k);
        l.line.scale.x = x; l.cap.position.x = x; l.tag.position.x = x;
        if (l.k > l.want * 0.85) l.el.classList.add("on");
      }
    },
  };
}
