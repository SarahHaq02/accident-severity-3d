// Model A and Model B as glowing objects. Model A is a council: decision trees in the middle and four language model
// agents around them, and each one votes. Model B is a neural network.
// The drawings are simplified. The pillar under each one shows the live answer:
// colour = predicted severity, height = average severity over all four probabilities.
// The white column on the scale beside it is what really happened near this place: the average severity of its past accidents.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { AGENTS, MODEL_COLOR, SEVERITY, probRows } from "./config.js";
import { calm } from "./geo.js";
import { dot } from "./assets.js";

const UNIT = 0.95;                                        // pillar height for one severity level
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };   // same drawing on every visit

function forest() {
  const lines = [], leaves = [], paths = [];
  function grow(p, dir, len, depth, path) {
    const q = p.clone().addScaledVector(dir, len); lines.push(p, q);
    const here = [...path, q];
    if (depth === 4) { leaves.push(q); paths.push(here); return; }
    const turn = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).normalize();
    for (const s of [-1, 1]) grow(q, dir.clone().addScaledVector(turn, s * (0.55 + rnd() * 0.25)).normalize(), len * 0.72, depth + 1, here);
  }
  for (let k = 0; k < 7; k++) {
    const a = k / 6 * Math.PI * 2, r = k === 6 ? 0 : 0.98, root = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    grow(root, new THREE.Vector3(0, 1, 0), k === 6 ? 0.78 : 0.52 + rnd() * 0.12, 0, [root]);
  }
  return { lines, dots: leaves, paths };
}

function network() {
  const layers = [9, 12, 12, 8, 4].map((n, l) => Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2 + l * 0.35, r = [1.15, 1.3, 1.1, 0.8, 0.42][l];
    return new THREE.Vector3(Math.cos(a) * r, 0.1 + l * 0.6, Math.sin(a) * r);
  }));
  const lines = [], links = [];
  for (let l = 0; l < layers.length - 1; l++) links.push(layers[l].map(p => {
    const next = layers[l + 1].map((q, j) => [p.distanceTo(q), j]).sort((a, b) => a[0] - b[0]).slice(0, 4).map(x => x[1]);
    next.forEach(j => lines.push(p, layers[l + 1][j])); return next;
  }));
  const paths = Array.from({ length: 70 }, () => {
    let i = Math.floor(rnd() * layers[0].length); const path = [layers[0][i]];
    links.forEach((from, l) => { i = from[i][Math.floor(rnd() * from[i].length)]; path.push(layers[l + 1][i]); });
    return path;
  });
  return { lines, dots: layers.flat(), paths };
}

// the five voters of Model A: a bigger ball has a bigger weight in the vote, its colour is the severity it chose
function council(color) {
  const root = new THREE.Group(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1.35, 0), quiet = new THREE.Color(color);
  const members = AGENTS.map(([key, name, weight], i) => {
    const trees = key === "ml", ball = new THREE.Mesh(new THREE.IcosahedronGeometry(trees ? 0.2 : 0.15 + 0.07 * weight, 3), new THREE.MeshBasicMaterial({ color: quiet }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * weight, 0.02 * weight, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: quiet, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    const el = document.createElement("div"); el.className = "vote"; el.innerHTML = `${name} <b></b>`; const label = new CSS2DObject(el); label.center.set(0.5, 1.6); label.visible = false;
    ball.add(label); root.add(ball, beam); return { key, trees, ball, beam, el, label, angle: (i - 1) / 4 * Math.PI * 2, ink: new THREE.Color(quiet) };
  });
  const place = m => { if (m.trees) m.ball.position.set(0, 2.45, 0); else m.ball.position.set(Math.cos(m.angle) * 1.85, 1.35, Math.sin(m.angle) * 1.85); };
  members.forEach(place);
  return {
    root,
    frame(dt, t, think, shown) {
      members.forEach((m, i) => {
        if (!calm && !m.trees) { m.angle += dt * (0.16 + 0.9 * think); place(m); m.ball.position.y += 0.08 * Math.sin(t * 1.7 + i); }
        m.ball.material.color.lerp(m.ink, Math.min(1, dt * 5)); m.ball.scale.setScalar(1 + 0.22 * think * Math.sin(t * 8 + i * 1.3));
        v.subVectors(up, m.ball.position); m.beam.position.copy(m.ball.position).addScaledVector(v, 0.5); m.beam.scale.y = v.length(); m.beam.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, v.normalize());
        m.beam.material.color.copy(m.ball.material.color); m.beam.material.opacity = 0.18 + 0.5 * think * (0.5 + 0.5 * Math.sin(t * 7 - i)) + (shown ? 0.4 : 0);
      });
    },
    show(votes) {
      members.forEach(m => { const x = votes?.[m.key]; m.ink.set(x ? SEVERITY[x.severity - 1].color : votes ? "#5b6b82" : color); m.label.visible = !!votes; m.el.querySelector("b").textContent = x ? x.severity : "no answer"; });
    },
  };
}

const along = (path, k, out) => { const x = Math.min(0.9999, k) * (path.length - 1), i = Math.floor(x); return out.lerpVectors(path[i], path[i + 1], x - i); };

export function digit(n) {                                // small number beside the height scale
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"); g.fillStyle = "#e6edf7"; g.font = "700 50px Overpass, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(n, 32, 36);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); s.scale.setScalar(0.5); return s;
}

// glass tube: see-through in the middle, bright at the edge, with light climbing up inside
const glass = () => new THREE.ShaderMaterial({
  transparent: true, uniforms: { uColor: { value: new THREE.Color("#1b2940") }, uTime: { value: 0 }, uHeight: { value: 1 } },
  vertexShader: `varying vec3 vN, vV; varying float vUp;
    void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); vUp = position.y; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform vec3 uColor; uniform float uTime, uHeight; varying vec3 vN, vV; varying float vUp;
    void main(){
      float edge = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6), y = vUp * uHeight;
      float band = smoothstep(.86, 1., fract(y * 1.6 - uTime * .55)), top = smoothstep(uHeight - .12, uHeight, y);
      vec3 c = uColor * (.42 + .28 * vUp + .95 * edge + .4 * band + .5 * top);
      float m = max(c.r, max(c.g, c.b)); if (m > 1.) c = mix(c / m, vec3(1.), min(.3, (m - 1.) * .3));      // brighter without changing the hue
      gl_FragColor = vec4(c, .62 + .38 * max(edge, max(top, band * .6)));
      #include <colorspace_fragment>
    }` });

export function createModel(id, x, z) {
  const color = MODEL_COLOR[id], root = new THREE.Group(); root.position.set(x, 0, z);
  const { lines, dots, paths } = id === "a" ? forest() : network();

  // pillar, foot ring, and a scale beside it that marks severity 1 to 4
  const skin = glass(), paint = skin.uniforms.uColor.value;
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 56).translate(0, 0.5, 0), skin);
  pillar.userData.model = id;
  const foot = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.05, 10, 80).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
  foot.position.y = 0.1;
  const scale = new THREE.Group(); scale.visible = false;
  const out = Math.sign(x), line = new THREE.MeshBasicMaterial({ color: "#8fa3bd" });
  const bar = (w, h, px, py) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), line); m.position.set(px, py, 0); scale.add(m); };
  bar(0.03, 4 * UNIT, out * 1.75, 2 * UNIT);
  for (let i = 1; i <= 4; i++) { bar(0.24, 0.03, out * 1.64, i * UNIT); const d = digit(i); d.position.set(out * 2.08, i * UNIT, 0); scale.add(d); }
  const pastSkin = glass(), past = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1, 24).translate(0, 0.5, 0), pastSkin); pastSkin.uniforms.uColor.value.set("#c3cfe0"); past.position.x = out * 1.75; past.visible = false;
  const pastEl = document.createElement("div"); pastEl.className = "vote real"; const pastTag = new CSS2DObject(pastEl); pastTag.center.set(out > 0 ? 0 : 1, 0.5); pastTag.position.x = out * 2.38; scale.add(past, pastTag);      // its label goes outside the numbers of the scale

  // the model itself stands on the pillar
  const holo = new THREE.Group(), bright = new THREE.Color(color).multiplyScalar(id === "a" ? 1.9 : 1.1);      // thin branches need more light
  const wire = new THREE.LineBasicMaterial({ color: bright, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
  holo.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), wire));
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(id === "a" ? 0.05 : 0.07, 10, 8), new THREE.MeshBasicMaterial({ color: bright }), dots.length);
  const M = new THREE.Matrix4(); dots.forEach((d, i) => balls.setMatrixAt(i, M.makeTranslation(d.x, d.y, d.z))); holo.add(balls);
  const N = 64, pos = new Float32Array(N * 3);
  const pulse = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ map: dot, color: "#ffffff", size: 0.2, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
  pulse.frustumCulled = false; holo.add(pulse);

  const voters = id === "a" ? council(bright) : null; if (voters) { voters.root.position.y = 0.1; holo.scale.setScalar(0.92); }

  // light running from the crash to this model
  const start = new THREE.Vector3(-x, 1.2, -z), end = new THREE.Vector3(0, 1.1, 0);
  const curve = new THREE.QuadraticBezierCurve3(start, new THREE.Vector3(-x * 0.5, 4.2, -z * 0.5), end);
  const S = 26, stream = new Float32Array(S * 3);
  const feed = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(stream, 3)),
    new THREE.PointsMaterial({ map: dot, color, size: 0.36, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  feed.frustumCulled = false;

  const el = document.createElement("div"); el.className = "tag";
  const tag = new CSS2DObject(el); tag.center.set(0.5, 1);
  root.add(pillar, foot, scale, holo, feed, tag); if (voters) root.add(voters.root);

  const s = { height: 0.12, target: 0.12, think: 0, thinking: false, past: 0, pastTarget: 0 }, v = new THREE.Vector3();
  const write = (big, small, more = "") => { el.innerHTML = `<div class="top"><span><i style="background:${color}"></i>Model ${id.toUpperCase()}</span>${big ? `<b>${big}</b>` : ""}</div>${small ? `<small>${small}</small>` : ""}${more}`; };
  const idle = () => write("", id === "a" ? "Voting agents" : "Neural network");
  idle();

  return {
    root, pillar,
    frame(dt, t) {
      s.height += (s.target - s.height) * (calm ? 1 : Math.min(1, dt * 3.2));
      s.think += ((s.thinking ? 1 : 0) - s.think) * Math.min(1, dt * 6);
      s.past += (s.pastTarget - s.past) * (calm ? 1 : Math.min(1, dt * 2.4)); past.scale.y = Math.max(0.001, s.past); pastSkin.uniforms.uHeight.value = s.past; pastSkin.uniforms.uTime.value = calm ? 0 : t; pastTag.position.y = s.past;
      pillar.scale.y = s.height; skin.uniforms.uHeight.value = s.height; skin.uniforms.uTime.value = calm ? 0 : t; holo.position.y = s.height + 0.02; tag.position.y = s.height + (voters ? 3.6 : 3.15); if (voters) { voters.root.position.y = s.height + 0.1; voters.frame(dt, t, s.think, !!s.votes); }
      if (!calm) holo.rotation.y = t * (id === "a" ? 0.22 : -0.22);
      wire.opacity = 0.5 + 0.35 * s.think * (0.6 + 0.4 * Math.sin(t * 9)); pulse.material.opacity = 0.35 + 0.65 * s.think;
      const speed = calm ? 0 : 0.22 + 0.85 * s.think;
      s.phase = (s.phase || 0) + dt * speed;
      for (let i = 0; i < N; i++) { along(paths[i % paths.length], (s.phase + i / N) % 1, v); pos.set([v.x, v.y, v.z], i * 3); }
      pulse.geometry.attributes.position.needsUpdate = true;
      feed.material.opacity = s.think;
      if (s.think > 0.02) { for (let i = 0; i < S; i++) { curve.getPoint((t * 0.9 + i / S) % 1, v); stream.set([v.x, v.y, v.z], i * 3); } feed.geometry.attributes.position.needsUpdate = true; }
    },
    think(on) { s.thinking = on; if (on) write("", id === "a" ? "The agents are voting…" : "Thinking…"); },
    answer(r) {
      const sev = SEVERITY[r.severity - 1];
      s.thinking = false; s.target = r.expected_severity * UNIT; scale.visible = true;
      paint.set(sev.color); s.votes = r.votes; voters?.show(r.votes);
      write(`${r.severity} ${sev.name}`, (r.decided_by || "ml") === "ml" ? "" : "Share of the votes", `<div class="more">${probRows(r.probabilities)}</div>`);
    },
    // the average severity of the past accidents here, or nothing; one label is enough (both columns show the same number, and on the left it would go under the report)
    showPast(mean) { past.visible = mean > 0; pastTag.visible = mean > 0 && out > 0; s.past = 0; s.pastTarget = (mean || 0) * UNIT; pastEl.innerHTML = mean > 0 ? `Real <b>${mean.toFixed(2)}</b>` : ""; },
    reset() { s.thinking = false; s.target = 0.12; scale.visible = false; paint.set("#1b2940"); s.votes = null; voters?.show(null); idle(); s.pastTarget = 0; past.visible = pastTag.visible = false; },
  };
}

