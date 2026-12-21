// Rain, snow, clouds, fog and lightning over the road.
import * as THREE from "three";
import { calm } from "./geo.js";
import { dot, puff } from "./assets.js";

const W = 4.1, HIGH = 5.2, DROPS = 620, FLAKES = 520, SPLASH = 90;
const inside = () => { const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * W; return [Math.cos(a) * r, Math.sin(a) * r]; };
const cloudy = (color, opacity) => new THREE.SpriteMaterial({ map: puff, color, transparent: true, opacity, depthWrite: false, rotation: Math.random() * 6 });

export function createWeather(onThunder) {
  const root = new THREE.Group(), points = (n, size, color) => {
    const p = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)), new THREE.PointsMaterial({ map: dot, color, size, transparent: true, opacity: 0.9, depthWrite: false }));
    p.frustumCulled = false; root.add(p); return p;
  };
  const fall = n => Array.from({ length: n }, () => { const [x, z] = inside(); return [x, Math.random() * HIGH, z, 0.8 + Math.random() * 0.5]; });

  const drops = fall(DROPS), rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3)),
    new THREE.LineBasicMaterial({ color: "#b9cfe6", transparent: true, opacity: 0.3, depthWrite: false }));
  rain.frustumCulled = false; root.add(rain);
  const splash = points(SPLASH, 0.07, "#cfe0f2"), flakes = fall(FLAKES), snow = points(FLAKES, 0.075, "#ffffff");

  // clouds: many soft puffs, light on top and dark below
  const clouds = new THREE.Group();
  for (let i = 0; i < 46; i++) {
    const up = Math.random(), s = new THREE.Sprite(cloudy("#ffffff", 0.5)), r = 1.3 + Math.random() * 1.3;
    const a = Math.random() * 6.28, d = Math.random() ** 0.7 * 3.5; s.position.set(Math.cos(a) * d * 1.1, HIGH + 0.15 + up * 0.75 * (1 - d / 5), Math.sin(a) * d * 0.75); s.scale.set(r * 1.5, r, 1); s.userData.up = up; clouds.add(s);
  }
  const mist = Array.from({ length: 30 }, (_, i) => { const s = new THREE.Sprite(cloudy("#cdd6df", 0)), big = 1 + (i % 5) * 0.12; s.scale.set(5.6 * big, 2.7 * big, 1); s.userData = { a: i * 2.4, r: Math.sqrt((i + 0.5) / 30) * 3.4 }; s.position.y = 0.25 + (i % 6) * 0.26; root.add(s); return s; });
  root.add(clouds);

  // lightning: a jagged line that appears for a moment
  const bolt = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(16 * 3), 3)), new THREE.LineBasicMaterial({ color: new THREE.Color("#cfe0ff").multiplyScalar(6), transparent: true }));
  const flash = new THREE.PointLight("#c4d8ff", 0, 40, 1); flash.position.set(-1, 4.6, -2.6); bolt.visible = false; bolt.frustumCulled = false; root.add(bolt, flash);
  function strike() {
    let x = -2.6 + Math.random() * 5, z = -2.7; const p = bolt.geometry.attributes.position;
    for (let i = 0; i < 16; i++) { p.setXYZ(i, x, HIGH - (HIGH - 0.1) * i / 15, z); x += (Math.random() - 0.5) * 0.55; z += (Math.random() - 0.5) * 0.2; }
    p.needsUpdate = true; bolt.visible = true; bolt.material.opacity = 1; flash.position.x = x; flash.intensity = 230; onThunder();
  }

  let kind = "clear", wait = 2;
  const set = (g, list) => { g.visible = list.includes(kind); };
  return {
    root,
    set(weather, day) {
      if (weather !== kind) wait = 1.2;
      kind = weather;
      set(rain, ["rain", "storm"]); set(splash, ["rain", "storm"]); set(snow, ["snow"]); set(clouds, ["cloudy", "rain", "storm", "snow"]);
      const top = new THREE.Color({ storm: "#6b7686", rain: "#98a3b1" }[kind] || "#e4eaf1").multiplyScalar(0.3 + 0.7 * day), low = new THREE.Color({ storm: "#20262f", rain: "#4a5462" }[kind] || "#8b97a6").multiplyScalar(0.3 + 0.7 * day);
      clouds.children.forEach(c => c.material.color.lerpColors(low, top, c.userData.up ** 0.7));
      mist.forEach(m => { m.material.opacity = kind === "fog" ? 0.24 : 0; m.visible = kind === "fog"; m.material.color.set("#cdd6df").multiplyScalar(0.35 + 0.65 * day); });
      rain.material.opacity = kind === "storm" ? 0.42 : 0.3;
    },
    frame(dt, t) {
      if (rain.visible) {
        const a = rain.geometry.attributes.position, s = splash.geometry.attributes.position, lean = kind === "storm" ? 0.1 : 0.025;
        drops.forEach((d, i) => { if (!calm) { d[1] -= 12 * d[3] * dt; if (d[1] < 0) d[1] += HIGH; } const x = d[0] - lean * (HIGH - d[1]); a.setXYZ(i * 2, x, d[1], d[2]); a.setXYZ(i * 2 + 1, x + lean * 0.3, d[1] + 0.3, d[2]); });
        for (let i = 0; i < SPLASH; i++) if (Math.random() < dt * 9) { const [x, z] = inside(); s.setXYZ(i, x, 0.05, z); }
        a.needsUpdate = s.needsUpdate = true;
      }
      if (snow.visible) {
        const a = snow.geometry.attributes.position;
        flakes.forEach((d, i) => { if (!calm) { d[1] -= 0.8 * d[3] * dt; if (d[1] < 0) d[1] += HIGH; } a.setXYZ(i, d[0] + Math.sin(t * d[3] + i) * 0.18, d[1], d[2] + Math.cos(t * 0.7 * d[3] + i) * 0.1); }); a.needsUpdate = true;
      }
      if (!calm) { clouds.position.x = Math.sin(t * 0.18) * 0.3; mist.forEach(m => { const a = m.userData.a + t * 0.05; m.position.x = Math.cos(a) * m.userData.r; m.position.z = Math.sin(a) * m.userData.r; }); }
      flash.intensity *= Math.exp(-dt * 7); bolt.material.opacity *= Math.exp(-dt * 9); if (bolt.material.opacity < 0.05) bolt.visible = false;
      if (kind === "storm" && !calm && (wait -= dt) < 0) { strike(); wait = 4 + Math.random() * 6; }
    },
  };
}
