// Plants, stones and buildings that fit the land at the chosen place (see land.js):
// cacti and rocks in the desert, stones on dry grass, and towers with lit windows in a city.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawn } from "./assets.js";

const CELLS = 16;                                         // windows across and floors up in one facade picture

export function makeScenery(whiten) {
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };      // the same scenery on every visit
  const named = (m, name) => { m.name = name; return whiten(m); };
  const green = named(new THREE.MeshStandardMaterial({ color: "#58773b", roughness: 0.78 }), "bark cactus");      // "bark": snow only settles on top
  const stone = named(new THREE.MeshStandardMaterial({ color: "#9c8a74", roughness: 0.95, flatShading: true }), "bark rock");
  const roof = named(new THREE.MeshStandardMaterial({ color: "#5d646d", roughness: 0.9 }), "house roof");
  const facade = drawn(512, (x, s) => {                   // concrete with dark glass windows
    const c = s / CELLS; x.fillStyle = "#c2c8cf"; x.fillRect(0, 0, s, s);
    for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) { x.fillStyle = `hsl(212, 22%, ${15 + rnd() * 12}%)`; x.fillRect(i * c + c * 0.16, j * c + c * 0.2, c * 0.68, c * 0.56); }
  }, true);
  const lit = drawn(512, (x, s) => {                      // which windows are lit at night: some floors busy, some dark; mostly warm lamps, a few cool offices and screens, all at different strengths
    const c = s / CELLS; x.fillStyle = "#000"; x.fillRect(0, 0, s, s);
    for (let j = 0; j < CELLS; j++) { const busy = 0.06 + rnd() * 0.5; for (let i = 0; i < CELLS; i++) if (rnd() < busy) { const kind = rnd(), l = 16 + rnd() * 40; x.fillStyle = kind < 0.72 ? `hsl(${28 + rnd() * 16}, ${50 + rnd() * 35}%, ${l}%)` : kind < 0.9 ? `hsl(${200 + rnd() * 25}, 30%, ${l}%)` : `hsl(50, 15%, ${l * 0.8}%)`; x.fillRect(i * c + c * 0.16, j * c + c * 0.2, c * 0.68, c * 0.56); } }
  }, true);
  for (const t of [facade, lit]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  // rough and not metallic: a shiny facade mirrors the pink evening sky and the street lamps
  const walls = ["#ffffff", "#d9cbb6", "#a9c0d8"].map(color => new THREE.MeshStandardMaterial({ color, map: facade, emissiveMap: lit, emissive: new THREE.Color("#ffe4c4"), emissiveIntensity: 0, roughness: 0.85, metalness: 0, envMapIntensity: 0.45, userData: { day: new THREE.Color(color) } }));
  const own = m => { m.userData.own = true; m.castShadow = m.receiveShadow = true; return m; };

  return {
    cactus(x, z, h) {                                     // a saguaro: a trunk and one or two arms
      const r = 0.075 + h * 0.012, parts = [new THREE.CylinderGeometry(r * 0.92, r, h, 10).translate(0, h / 2, 0), new THREE.SphereGeometry(r * 0.92, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, h, 0)];
      for (const side of [-1, 1]) {
        if (side > 0 && rnd() < 0.35) continue;
        const y = h * (0.38 + rnd() * 0.2), out = 0.16 + rnd() * 0.05, up = h * (0.2 + rnd() * 0.15), a = r * 0.72;
        parts.push(new THREE.CylinderGeometry(a, a, out, 8).rotateZ(Math.PI / 2).translate(side * out / 2, y, 0), new THREE.SphereGeometry(a, 8, 6).translate(side * out, y, 0),
          new THREE.CylinderGeometry(a * 0.92, a, up, 8).translate(side * out, y + up / 2, 0), new THREE.SphereGeometry(a * 0.92, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(side * out, y + up, 0));
      }
      const m = own(new THREE.Mesh(mergeGeometries(parts.map(g => g.toNonIndexed())), green)); m.position.set(x, 0, z); m.rotation.y = rnd() * 6.28; return m;
    },
    rock(x, z, size) {                                    // a stone with flat faces, half in the ground
      const g = new THREE.IcosahedronGeometry(size, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + rnd() * 0.4), p.getY(i) * (0.55 + rnd() * 0.25), p.getZ(i) * (0.8 + rnd() * 0.4));
      g.computeVertexNormals(); const m = own(new THREE.Mesh(g, stone)); m.position.set(x, size * 0.1, z); m.rotation.y = rnd() * 6.28; return m;
    },
    tower(x, z, w, h) {                                   // an office or apartment tower; its windows are sized in floors, not stretched
      const g = new THREE.BoxGeometry(w, h, w * 0.9).translate(0, h / 2, 0), uv = g.attributes.uv, across = w / 0.2, floors = h / 0.17;
      const ox = Math.floor(rnd() * CELLS) / CELLS, oy = Math.floor(rnd() * CELLS) / CELLS;      // each tower starts somewhere else in the pattern of lit windows
      for (let i = 0; i < uv.count; i++) if (i < 8 || i >= 16) uv.setXY(i, uv.getX(i) * across / CELLS + ox, uv.getY(i) * floors / CELLS + oy);      // the four sides; the top and bottom keep the roof colour
      const wall = walls[Math.floor(rnd() * walls.length)], body = own(new THREE.Mesh(g, [wall, wall, roof, roof, wall, wall])); body.position.set(x, 0, z);
      const cap = own(new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.12, w * 0.45), roof)); cap.position.set(x, h + 0.06, z);
      return [body, cap];
    },
    night(on) { walls.forEach(m => { m.emissiveIntensity = on ? 0.95 : 0; m.color.copy(m.userData.day).multiplyScalar(on ? 0.45 : 1); }); },      // at night the walls are dark; only the lamps of the street fall on them
    reseed() { seed = 11; },                              // the same place gets the same stones and towers again
  };
}
