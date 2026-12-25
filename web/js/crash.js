// Shows one accident: the physics moves the cars, and this file adds the damage, sparks, tyre marks, smoke, slow motion and the ambulance.
import * as THREE from "three";
import { calm } from "./geo.js";
import { dot, puff } from "./assets.js";
import { DAMAGE, bend, flashers, lights, makeCar } from "./cars.js";
import { makeTrain } from "./nearby.js";
import { STEP, Sim, corners, speed } from "./physics.js";
import { SIZE, pickScene, plan, replay, story } from "./scenes.js";

const EDGE = 4.2, SPARKS = 320, BITS = 150, MARKS = 1100, SPIN = new THREE.Euler();
const mix = (a, b, k) => a + (b - a) * k, rnd = (a, b) => a + Math.random() * (b - a);
const span = bodies => { const xs = bodies.filter(b => !b.train && !(b.fixed && b.wall)).flatMap(b => corners(b).map(q => q[0])); return xs.length ? [Math.min(...xs), Math.max(...xs)] : [0, 0]; };      // from where to where the wreck reaches along the road

export function createCrash(top, library, tree, events) {
  const actors = new THREE.Group(), train = makeTrain(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
  top.add(actors, train, tree);
  const medic = makeCar(library, "ambulance", "#ffffff"), bar = flashers(medic, "emergency"), beacon = new THREE.PointLight("#ff2a20", 0, 9, 1.4); top.add(medic, beacon);       // the light is not part of the ambulance: a changing number of lights would rebuild every material
  const police = makeCar(library, "police", "#ffffff"), siren = flashers(police, "police"); police.visible = false; top.add(police);      // the police car follows the ambulance and stops behind it, its light bar flashing

  // ---------- effects ----------
  const sp = new Float32Array(SPARKS * 6), sparks = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), life: 0 })); let nextSpark = 0;
  const sparkLines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(sp, 3)), new THREE.LineBasicMaterial({ color: new THREE.Color("#ffb347").multiplyScalar(5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.03), new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.2 }), BITS), bit = Array.from({ length: BITS }, () => ({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: 0, s: 1, on: false })); let nextBit = 0; bits.castShadow = true; bits.setColorAt(0, tint);
  const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#0a0a0a", transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), MARKS); let nextMark = 0; marks.renderOrder = 2; marks.count = 0;
  for (const o of [sparkLines, bits, marks]) { o.frustumCulled = false; top.add(o); }
  const cloud = () => new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: "#c3c8ce", transparent: true, opacity: 0, depthWrite: false, rotation: Math.random() * 6 }));
  const smoke = Array.from({ length: 16 }, () => { const s = cloud(); s.userData = { x: Math.random() - 0.5, z: Math.random() - 0.5, turn: rnd(-0.35, 0.35) }; top.add(s); return s; });
  const dust = Array.from({ length: 34 }, () => { const s = cloud(); s.userData = { life: 0, v: new THREE.Vector3(), turn: rnd(-1, 1) }; top.add(s); return s; }); let nextDust = 0;
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color("#fff0cf").multiplyScalar(3), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })), boom = beacon; top.add(flash);      // the flash of the impact lights the road with the same lamp as the ambulance later: every extra light costs time on every pixel, even when it is off

  // traffic cones, set out in front of the wreck one by one once the ambulance has stopped; the white band shines in the lamps
  const ORANGE = new THREE.MeshStandardMaterial({ color: "#ff5a0a", roughness: 0.55, emissive: "#ff5a0a", emissiveIntensity: 0.12 }), BAND = new THREE.MeshStandardMaterial({ color: "#f4f4f4", roughness: 0.3, emissive: "#ffffff", emissiveIntensity: 0.25 });
  const CONE = [new THREE.ConeGeometry(0.048, 0.15, 14, 1, true).translate(0, 0.087, 0), new THREE.CylinderGeometry(0.026, 0.031, 0.032, 14, 1, true).translate(0, 0.075, 0), new THREE.BoxGeometry(0.11, 0.012, 0.11).translate(0, 0.006, 0)];
  const cones = Array.from({ length: 4 }, () => { const g = new THREE.Group(); CONE.forEach((s, i) => { const m = new THREE.Mesh(s, i === 1 ? BAND : ORANGE); m.castShadow = true; g.add(m); }); g.visible = false; top.add(g); return g; });
  function setCones() {                                    // a row on the near side of the wreck, where no car stands
    const boxes = sim.bodies.filter(b => b.kind).map(b => { const q = corners(b); return [Math.min(...q.map(p => p[0])), Math.max(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[1]))]; });
    const z = Math.min(show.half - 0.12, Math.max(...boxes.map(b => b[3])) + 0.3), free = (x, zz) => !boxes.some(b => x > b[0] - 0.1 && x < b[1] + 0.1 && zz > b[2] - 0.1 && zz < b[3] + 0.1);
    cones.forEach((c, i) => { const x = show.lo - 0.3 + (show.hi - show.lo + 0.6) * (i + 0.5) / cones.length; c.position.set(x, 0, z); Object.assign(c.userData, { at: i * 0.3, off: !free(x, z) }); c.scale.setScalar(0.001); c.visible = false; });
  }

  let show = null, sim = null, cars = [], now = null, edge = EDGE, street = false, coned = false;      // street: seen from the roadside, on a long road that ends at edge
  const st = { mode: "off", left: 0, slow: 1, want: 0.62, age: -1, power: 0, medic: -1, hit: null, seen: 0, fell: false, horn: false, lead: 0, hold: 0 };

  function burst(x, z, power, colors) {
    if (calm) return;
    for (let i = 0, n = 30 + power * 45; i < n; i++) { const s = sparks[nextSpark++ % SPARKS]; s.p.set(x + rnd(-0.08, 0.08), 0.2, z + rnd(-0.12, 0.12)); s.v.randomDirection().multiplyScalar(rnd(0.8, 1.4 + power * 1.5)); s.v.y = Math.abs(s.v.y) * 0.9; s.life = 1.1; }
    for (let i = 0, n = 10 + power * 14; i < n; i++) { const k = nextBit++ % BITS, b = bit[k]; b.p.set(x + rnd(-0.1, 0.1), rnd(0.15, 0.32), z + rnd(-0.2, 0.2)); b.v.randomDirection().multiplyScalar(rnd(0.5, 0.8 + power)); b.v.y = Math.abs(b.v.y) * 1.1 + 0.4; b.w = rnd(-17, 17); b.s = rnd(0.5, 1.4); b.on = true; bits.setColorAt(k, tint.set(i % 3 ? colors[i % colors.length] : "#a9d3de")); }
    bits.instanceColor.needsUpdate = true; flash.position.set(x, 0.35, z); boom.position.set(x, 0.7, z + 0.4); boom.color.set("#ffc27a"); boom.distance = 14; st.power = Math.min(1, 0.35 + power * 0.3); st.age = 0;
  }
  function puffAt(x, z, size, vx, vz, braking = false) {      // braking: tyre smoke behind a car, lit red by its brake lamps in the dark
    const s = dust[nextDust++ % dust.length], u = s.userData; u.life = 1; u.size = size; u.v.set(vx * 0.25 + rnd(-0.15, 0.15), rnd(0.15, 0.5), vz * 0.25 + rnd(-0.15, 0.15)); s.position.set(x, 0.06, z);
    s.material.color.set(now.weather === "snow" ? "#f2f6fa" : ["rain", "storm"].includes(now.weather) ? "#a7bccd" : "#b7b4ae").multiplyScalar(0.3 + 0.7 * (1 - now.dark));
    if (braking && now.dark > 0.3) s.material.color.lerp(tint.set("#ff2a1c"), 0.45 * now.dark);
  }
  function mark(x, z, x2, z2) {
    const long = Math.hypot(x2 - x, z2 - z); M.compose(V.set((x + x2) / 2, 0.028, (z + z2) / 2), Q.setFromAxisAngle(UP, -Math.atan2(z2 - z, x2 - x)), S.set(long + 0.012, 1, 0.055)); marks.setMatrixAt(nextMark++ % MARKS, M); marks.count = Math.min(MARKS, nextMark); marks.instanceMatrix.needsUpdate = true;
  }

  // ---------- one step of the accident ----------
  function advance() {
    for (const b of sim.bodies) { b.px = b.x; b.pz = b.z; b.pa = b.a; b.pr = b.roll; }
    const had = sim.bodies.length; sim.step(); for (const b of sim.bodies.slice(had)) Object.assign(b, { px: b.x, pz: b.z, pa: b.a, pr: 0 });
    for (; st.seen < sim.hits.length; st.seen++) {
      const h = sim.hits[st.seen]; if (h.power < 0.45) continue;
      burst(h.x, h.z, h.power, [h.a, h.b].filter(b => b?.paint).map(b => b.paint).concat("#dfe7ee"));
      if (st.hit) { st.slow = calm ? 1 : street ? 0.25 : 0.2; st.hold = street && !calm ? 1 : 0; events.crash(1, h.x / 4, h.x, h.z); st.hit(); st.hit = null; } else { if (h.power > 0.8) st.slow = Math.min(st.slow, street ? 0.6 : 0.34); events.crash(Math.min(0.75, 0.25 + h.power * 0.2), h.x / 4, h.x, h.z); }      // from the roadside: one second at a quarter of the speed, then real time again
    }
    for (const c of cars) {                                // tyre marks and spray, only while the wheels slide
      const b = c.b, sp = speed(b), sliding = (b.loose ? sp > 0.25 && !b.tipping : b.accel < -2 && sp > 0.4); c.ax += ((sliding ? -1 : 0) - c.ax) * 0.06;
      if (!sliding) { c.last = null; continue; }
      const cs = Math.cos(b.a), sn = Math.sin(b.a), side = Math.abs(-sn * b.vx + cs * b.vz) / sp, pts = (side > 0.3 ? [[-0.32, -1], [-0.32, 1], [0.32, -1], [0.32, 1]] : [[-0.32, -1], [-0.32, 1]]).map(([f, r]) => [b.x + cs * f * b.long - sn * r * b.side * 0.78, b.z + sn * f * b.long + cs * r * b.side * 0.78]);
      if (!c.last || c.last.length !== pts.length) c.last = pts; else if (Math.hypot(pts[0][0] - c.last[0][0], pts[0][1] - c.last[0][1]) > 0.045) { pts.forEach((q, i) => mark(...c.last[i], ...q)); c.last = pts; }
      if ((c.spray -= STEP) < 0 && !calm) { c.spray = now.weather === "snow" ? 0.035 : 0.07; const q = pts[Math.random() < 0.5 ? 0 : 1]; puffAt(q[0], q[1], (now.weather === "snow" ? 0.75 : 0.5) * Math.min(1, sp / 2), b.vx, b.vz, true); }
      if (!c.heard && sp > 1) { c.heard = true; events.skid(now.weather, b.x / 4, b.x, b.z); }
    }
  }

  function draw(real, t) {                                 // puts the 3D cars where the physics says
    const k = Math.min(1, st.left / STEP), dt = real * st.slow, on = calm || t % 0.8 < 0.4;
    for (const c of cars) {
      const b = c.b, u = c.car.userData, x = mix(b.px, b.x, k), z = mix(b.pz, b.z, k), a = mix(b.pa, b.a, k), roll = mix(b.pr, b.roll, k), h = u.tall, s = b.side, cs = Math.cos(roll), sn = Math.sin(roll);
      if (b.hop) { c.up = Math.min(1.3, b.hop * 0.45); c.tilt = rnd(-1, 1) * Math.min(1, b.hop * 0.4); b.hop = 0; }
      c.up -= 7 * dt; c.y = Math.max(0, c.y + c.up * dt); if (!c.y) c.up = Math.max(0, c.up); c.tilt *= Math.exp(-dt * 4);
      const lift = -Math.min(0, -s * sn, s * sn, h * cs - s * sn, h * cs + s * sn);                                                 // keeps a rolling car above the road
      const off = -(h / 2) * sn; c.car.position.set(x - Math.sin(a) * off, lift + c.y, z + Math.cos(a) * off); c.car.rotation.set(roll + c.tilt * 0.12, -a, 0); c.car.visible = Math.hypot(x, z) < edge + 0.8;
      u.shell.rotation.z = 0.05 * c.ax * (b.loose && speed(b) < 0.3 ? 0 : 1); u.shade.visible = Math.abs(sn) < 0.3 && c.y < 0.05;
      const go = Math.cos(a) * b.vx + Math.sin(a) * b.vz; if (!(b.loose && b.brake > 0.6)) u.wheels.forEach(w => { w.rotation.z -= go * dt / u.radius; });
      DAMAGE.forEach((d, i) => { const want = b.hurt[d]; c.dent[i] += (want - c.dent[i]) * Math.min(1, dt * 26 + (calm ? 1 : 0)); u.damaged.forEach(m => { m.morphTargetInfluences[i] = c.dent[i]; }); });
      const broken = b.hurt.front > 0.25 || b.tipping, inside = o => Math.hypot(x + Math.cos(a) * o, z + Math.sin(a) * o) < edge;
      lights(c.car, broken ? 0 : now.dark, !broken && (b.accel < -0.5 || b.loose) && speed(b) > 0.05, inside);
      const warn = on && (b.hazard ? b.v < 1 || b.loose : (b.loose || b.hurt.front + b.hurt.back > 0.05) && speed(b) < 0.5 && st.seen > 0); c.warn.forEach((l, i) => { l.visible = warn && inside(l.position.x) && !(i < 2 ? b.hurt.front > 0.35 : b.hurt.back > 0.35) && Math.abs(sn) < 0.3; });
    }
    const T = sim?.bodies.find(b => b.train); train.visible = !!T;
    if (T) { const z = mix(T.pz, T.z, k); train.position.set(T.x, 0.03, z); train.rotation.y = -Math.PI / 2; train.userData.wheels.forEach(w => { w.rotation.z -= T.vz * dt / 0.09; }); const nose = z + T.long / 2; train.userData.eyes.forEach(e => { e.visible = nose > -edge + 0.6 && nose < (street ? edge : 3.7); }); if (!st.horn && nose > -Math.max(5.6, edge * 0.4)) { st.horn = true; events.horn(); } }
    if (sim?.fall !== undefined) { tree.rotation.x = sim.fall * 1.53; if (!st.fell && sim.fall === 1) { st.fell = true; events.treefall(); for (let i = 0; i < 12; i++) puffAt(tree.position.x + rnd(-0.5, 0.5), tree.position.z + rnd(0.5, 3), 0.8, rnd(-1, 1), 0); } }
  }

  function effects(real, dt, t) {
    if (st.age >= 0) { st.age += dt; flash.material.opacity = st.power * Math.exp(-st.age * 9); flash.scale.setScalar(0.7 + st.age * 9); if (st.age < 1.5) boom.intensity = 90 * st.power * Math.exp(-st.age * 8); }
    sparks.forEach(({ p, v }, i) => { const s = sparks[i]; if (s.life <= 0) return; s.life -= dt; if (s.life <= 0) { p.y = -9; v.set(0, 0, 0); } else { v.y -= 7 * dt; p.addScaledVector(v, dt); if (p.y < 0.03) { p.y = 0.03; v.y *= -0.35; v.x *= 0.7; v.z *= 0.7; } } const f = 0.028 * Math.max(0.2, s.life); sp.set([p.x, p.y, p.z, p.x - v.x * f, p.y - v.y * f, p.z - v.z * f], i * 6); }); sparkLines.geometry.attributes.position.needsUpdate = true;
    bit.forEach((b, i) => { if (b.on) { b.v.y -= 6.5 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.03) { b.p.y = 0.03; b.v.multiplyScalar(0.45); b.v.y *= -0.6; b.w *= 0.5; if (Math.abs(b.v.y) < 0.02) b.on = false; } b.r.x += b.w * dt; b.r.z += b.w * 0.7 * dt; } bits.setMatrixAt(i, M.compose(b.p, Q.setFromEuler(b.r), b.p.y < -1 ? S.set(0, 0, 0) : S.set(b.s, b.s * 0.3, b.s * 0.8))); }); bits.instanceMatrix.needsUpdate = true;
    dust.forEach(s => { const u = s.userData; if (u.life <= 0) { s.material.opacity = 0; return; } u.life -= dt * 1.15; s.position.addScaledVector(u.v, dt); s.scale.setScalar(u.size * (0.35 + 1.1 * (1 - u.life))); s.material.rotation += u.turn * dt; s.material.opacity = 0.5 * Math.max(0, u.life) * Math.min(1, (1 - u.life) * 10); });
    const worst = cars.reduce((w, c) => (st.seen && Math.max(c.b.hurt.front, c.b.tipping ? 0.8 : 0) > (w ? w.b.hurt.front : street ? 0.22 : 0.35) ? c : w), null); st.smoke = worst ? (st.smoke || 0) + dt : 0;
    smoke.forEach((s, i) => { if (!worst || calm) { s.material.opacity = 0; return; } const g = st.smoke, u = s.userData, k = (g * (i < 6 ? 0.55 : 0.2) + i / smoke.length) % 1, b = worst.b, f = b.front * 0.75; s.position.set(b.x + Math.cos(b.a) * f + u.x * 0.3 + k * 0.45, 0.3 + k * (i < 6 ? 0.9 : 1.7), b.z + Math.sin(b.a) * f + u.z * 0.3); s.scale.setScalar((0.35 + k * 1.45) * (street ? 0.55 : 1)); s.material.rotation += u.turn * dt; s.material.opacity = (street ? 0.4 : 0.32) * (i < 6 && g > 1.8 ? 0 : 1) * (1 - k) * Math.min(1, k * 6) * Math.min(1, g * 4); });
    if (st.medic >= 0 && show.help) {                      // the ambulance drives in and stops at the first free place
      const { from, to, lane, dir } = show.help; st.medic += real; const k = calm ? 1 : Math.min(1, st.medic / trip()), x = from + (to - from) * (1 - (1 - k) ** 2.2), u = medic.userData; u.wheels.forEach(w => { w.rotation.z -= Math.abs(x - medic.position.x) / u.radius; }); medic.visible = true; medic.position.set(x, 0, lane); medic.rotation.y = dir > 0 ? 0 : Math.PI; beacon.position.set(x + dir * 0.5, 1.1, lane + 0.6);
      const inside = o => Math.abs(x + dir * o) < edge; lights(medic, Math.max(now.dark, 0.31), k < 1 && k > 0.4, inside); const beat = Math.floor(t * 6) % 4; bar.forEach((l, i) => { l.visible = (calm || (i % 2 === (beat < 2 ? 0 : 1) && beat % 2 === 0) || i % 4 === beat) && inside(l.position.x); });
      if (k === 1 && !coned) { coned = true; setCones(); }
      if (coned) cones.forEach(c => { if (c.userData.off) return; c.userData.at -= real; const g = calm ? 1 : Math.min(1, Math.max(0, -c.userData.at) / 0.35); c.visible = g > 0; c.scale.setScalar(Math.max(0.001, g)); });
      const gap = medic.userData.long / 2 + 0.24 + police.userData.long / 2, p = calm ? 1 : Math.min(1, Math.max(0, st.medic - 0.7) / trip()), px = from + (to - dir * gap - from) * (1 - (1 - p) ** 2.2), pu = police.userData;      // the police car: 0.7 s after the ambulance, one car length behind it
      pu.wheels.forEach(w => { w.rotation.z -= Math.abs(px - police.position.x) / pu.radius; }); police.visible = st.medic > 0.7 || calm; police.position.set(px, 0, lane); police.rotation.y = medic.rotation.y;
      lights(police, Math.max(now.dark, 0.31), p < 1 && p > 0.4, o => Math.abs(px + dir * o) < edge); siren.forEach((l, i) => { l.visible = (calm || (i < 2 ? (beat + i) % 2 === 0 : (beat + i) % 4 < 2)) && Math.abs(px + dir * l.position.x) < edge; });
      beacon.color.set(beat < 2 ? "#ff2418" : "#2d66ff"); beacon.distance = 9; beacon.intensity = calm ? 4 : (beat % 2 ? 3 : 14) * (0.3 + 0.7 * now.dark);
    }
  }

  function parking(p, lanes) {                             // where the ambulance can stop without touching anything
    const all = lanes.filter(z => z > p.zone[0] && z < p.zone[1]).flatMap(lane => [1, -1].map(dir => {
      const xs = p.bodies.filter(b => { const zs = corners(b).map(q => q[1]); return Math.max(...zs) > lane - 0.42 && Math.min(...zs) < lane + 0.42; }).flatMap(b => corners(b).map(q => q[0] * dir)), first = xs.length ? Math.min(...xs) - 1.1 : Infinity, before = lane > p.first.z + 0.3, to = Math.min(first, p.first.x * dir - (before ? 1.9 : 1.1));      // in front of the crash it would hide it
      return { lane, dir, to: to * dir, from: -(edge + 1.1) * dir, bad: Math.abs(to * dir - p.first.x) + (before ? 0.5 : 0) + (dir > 0 === lane > 0 ? 0 : 0.7) + (to < -3.15 ? 99 : 0) };
    })).sort((a, b) => a.bad - b.bad)[0];
    return all && all.bad < 50 ? all : null;
  }

  const trip = () => (show?.help ? Math.max(3, Math.abs(show.help.to - show.help.from) / 3.4) : 3);      // seconds the ambulance needs: longer when it comes from far down the road
  function place() {                                       // before the physics starts, the cars drive straight towards the place of the accident
    for (const b of sim.bodies) if (b.from) { b.x = b.px = b.from[0] - b.from[2] * st.lead; b.z = b.pz = b.from[1] - b.from[3] * st.lead; }
  }

  function clear() {
    actors.clear(); cars = []; sim = show = null; Object.assign(st, { mode: "off", left: 0, slow: 1, want: street ? 1 : 0.62, age: -1, medic: -1, hit: null, seen: 0, fell: false, horn: false, smoke: 0, lead: 0, hold: 0 }); coned = false; cones.forEach(c => { c.visible = false; });
    medic.visible = train.visible = police.visible = false; medic.position.x = police.position.x = -5.3; beacon.intensity = boom.intensity = flash.material.opacity = 0; tree.rotation.x = 0; marks.count = nextMark = 0;
    sparks.forEach(s => { s.life = 0.001; }); bit.forEach(b => { b.p.y = -9; b.on = false; }); [...smoke, ...dust].forEach(s => { s.material.opacity = 0; s.userData.life = 0; }); effects(0, 0.01, 0);
  }
  // finding a good accident takes up to 90 tries of the physics, too long for one frame. A helper thread (planner.js) searches as soon as the road and the weather are known,
  // so the accident is ready when it is asked for; without the helper it is searched for then
  const found = new Map(); let wanted = null, asked = null, helper = null;      // wanted: the latest conditions; asked: what the helper works on now
  function choose(c) {
    const flags = new Set(c.flags.split(",").filter(Boolean)), id = pickScene({ ...c, flags });
    return { id, flags, key: [id, c.road, c.half, [...flags].sort().join()].join("|"), want: { road: c.road, half: c.half, flags } };
  }
  function ahead(c) {
    if (c) wanted = c; if (!helper || asked || !wanted) return;
    const { id, key, want } = choose(wanted); if (found.has(key)) return;
    asked = key; helper.postMessage({ key, id, want });
  }
  try {
    helper = new Worker(new URL("./planner.js", import.meta.url), { type: "module" });
    helper.onmessage = ({ data }) => { asked = null; if (data.seed !== undefined) { found.set(data.key, data); if (found.size > 12) found.delete(found.keys().next().value); } ahead(); };
    helper.onerror = () => { helper = null; asked = null; };
  } catch (e) { helper = null; }
  function spawn(kind, paint) {
    const car = makeCar(library, kind, paint, { crumples: true }), warn = flashers(car, "hazard"); car.rotation.order = "YXZ"; car.traverse(o => o.layers.enable(1)); actors.add(car); return { car, warn, dent: [0, 0, 0, 0], y: 0, up: 0, tilt: 0, ax: 0, spray: 0, last: null };
  }

  return {
    clear, get on() { return st.mode !== "off"; }, get hit() { return st.mode === "running" && st.seen > 0; }, focus: () => show?.first.x || 0,
    clears: lane => st.mode !== "off" && lane > show.zone[0] - 0.05 && lane < show.zone[1] + 0.05,            // traffic leaves these lanes
    get train() { return !!train.visible; },
    wreck: () => show && [show.lo, show.hi],             // the stretch of road the crash takes up
    medic: () => { const h = show?.help; if (!h) return null; const tail = medic.userData.long / 2 + 0.24 + police.userData.long;      // where the ambulance stops (the police car behind it counts too: queued cars stop behind both), and whether it is there yet
      return { lane: h.lane, x: h.to - h.dir * (tail - medic.userData.long / 2) / 2, from: h.from, long: medic.userData.long / 2 + tail, ready: st.medic >= trip() || (calm && st.medic >= 0) }; },
    trip, street(on, far) { street = on; edge = on ? far : EDGE; st.want = on ? 1 : 0.62; },
    watch() {                                              // what someone at the roadside looks at: the cars on their way to the crash, then the wreck
      if (!show) return null;
      if (st.mode === "coming" || (st.mode === "running" && !st.seen)) {
        const near = sim.bodies.filter(b => b.from && Math.hypot(b.x, b.z) < edge * 0.8), p = { x: show.first.x, y: 0.22, z: show.first.z };
        if (near.length) { const k = 0.5 / near.length; for (const b of near) { p.x += (b.x - show.first.x) * k; p.z += (b.z - show.first.z) * k; } }
        return p;
      }
      return { x: (show.lo + show.hi) / 2, y: 0.18, z: show.first.z };
    },
    prepare(c, lanes) {                                    // chooses and calculates the accident
      clear(); now = c; const { id, flags, key, want } = choose(c), ready = found.get(key); found.delete(key);
      show = (ready && replay(id, want, ready.seed, ready.wide)) || plan(id, want); show.help = parking(show, lanes); show.half = c.half; [show.lo, show.hi] = span(show.bodies); st.mode = "clearing";
      ahead(c);                                            // the next accident here is searched for at once: a new one each time
      marks.material.color.set(c.weather === "snow" ? "#59646f" : "#0a0a0a"); marks.material.opacity = c.weather === "snow" ? 0.55 : ["rain", "storm"].includes(c.weather) ? 0.28 : 0.5;
      return { id, text: story(id, { flags, dark: c.dark }), x: show.first.x, z: show.first.z, end: id === "roll" ? (show.first.x + show.bodies[0].x) / 2 : show.first.x, first: show.first.t, hold: Math.min(3600, Math.max(id === "roll" ? 2900 : 0, 1300 + (show.last - show.first.t) * 1800)) };
    },
    start(lead = 0) {                                      // resolves at the first hit; lead: seconds the cars drive towards it first
      sim = new Sim(show.start()); cars = sim.bodies.filter(b => b.kind).map(b => Object.assign(spawn(b.kind, b.paint), { b })); for (const b of sim.bodies) Object.assign(b, { px: b.x, pz: b.z, pa: b.a, pr: 0 });
      st.lead = calm ? 0 : lead; st.mode = st.lead > 0 ? "coming" : "running";
      if (st.lead > 0) { for (const b of sim.bodies) if (!b.wall && (b.vx || b.vz)) b.from = [b.x, b.z, b.vx, b.vz]; place(); draw(0, 0); }
      return new Promise(done => { st.hit = done; if (calm) while (sim.t < show.end) advance(); });
    },
    frame(real, t, c) {
      now = c;
      if (st.mode === "coming") {
        st.lead -= real; if (st.lead <= 0) { st.lead = 0; st.mode = "running"; } place(); draw(real, t); effects(real, real, t);
      } else if (st.mode === "running") { if (st.hold > 0) st.hold -= real; else st.slow += (st.hit ? 0 : 1) * (st.want - st.slow) * Math.min(1, real * (street ? 3 : 1.5)); const dt = real * st.slow; st.left += dt; while (st.left >= STEP) { st.left -= STEP; advance(); } draw(real, t); effects(real, dt, t); }
    },
    normal() { st.want = 1; }, help() { st.medic = 0; }, ahead, bend: pause => bend(library, Object.keys(SIZE), pause),
    rehearse() {                                           // everything visible once, while the page loads
      now = { weather: "clear", dark: 0.5 }; Object.keys(SIZE).forEach((k, i) => { const { car } = spawn(k, "#2f6fc4"); car.position.set(i * 1.3 - 2, 0, 0.4); car.userData.damaged.forEach(m => m.morphTargetInfluences.fill(0.5)); }); cones.forEach((c, i) => { c.visible = true; c.position.set(i * 0.3, 0, 0.8); }); medic.visible = train.visible = police.visible = true; police.position.set(-3.4, 0, 0.8); siren.forEach(l => { l.visible = true; }); train.position.set(2.2, 0, 0); burst(0, 0, 2, ["#ffffff"]); mark(0, 0, 1, 0); puffAt(0, 0, 1, 0, 0); effects(0, 0.02, 0);
    },
  };
}
