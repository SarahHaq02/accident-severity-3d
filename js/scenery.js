// Plants, stones and buildings that fit the land at the chosen place (see land.js):
// cacti and rocks in the desert, stones on dry grass, and towers with lit windows in a city.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawn } from "./assets.js";

const ACROSS = 10, UP = 16;                               // windows across and floors up in one facade picture
const BAY = 0.24, FLOOR = 0.3;                            // one window and one floor in road units (a car is about 1 unit long)
const FACADES = ["brick-1", "concrete", "glass"];         // photo facades in assets/facades: colour (_a), lit windows (_e), roughness (_r) and height (_h); three, to keep the frame rate
const farAir = { value: 0 };                              // how strongly far buildings fade into the air: only at the roadside, where the city reaches the horizon
export async function picture(url, colour) {                     // decoded beside the page, like the other pictures (assets.js)
  const answer = await fetch(url); if (!answer.ok) throw new Error(`${url} is missing`);
  const t = new THREE.Texture(await createImageBitmap(await answer.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
  t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
export function hazy(m) {                                        // far buildings fade into the colour of the air at the horizon (the fog colour follows HORIZON in world.js)
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r); s.uniforms.uFar = farAir;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uFar;")
      .replace("#include <fog_fragment>", "#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(4., 22., vFogDepth) * uFar);\n#endif");
  };
  m.customProgramCacheKey = () => key.call(m) + "hazy"; return m;
}

export function makeScenery(whiten) {
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };      // the same scenery on every visit
  const named = (m, name) => { m.name = name; return whiten(m); };
  const green = named(new THREE.MeshStandardMaterial({ color: "#58773b", roughness: 0.78 }), "bark cactus");      // "bark": snow only settles on top
  const stone = named(new THREE.MeshStandardMaterial({ color: "#9c8a74", roughness: 0.95, flatShading: true }), "bark rock");
  const top = hazy(named(new THREE.MeshStandardMaterial({ color: "#5d646d", roughness: 0.9 }), "bark roof"));      // roofs, roof edges and the boxes on them
  const wood = hazy(named(new THREE.MeshStandardMaterial({ color: "#5e4632", roughness: 0.9 }), "bark tank"));
  const TANK = mergeGeometries([new THREE.CylinderGeometry(0.15, 0.15, 0.3, 14).translate(0, 0.31, 0), new THREE.ConeGeometry(0.165, 0.1, 14).translate(0, 0.51, 0),      // a wooden water tank on legs, as on the roofs of New York
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => new THREE.BoxGeometry(0.02, 0.16, 0.02).translate(a * 0.1, 0.08, b * 0.1))].map(g => g.toNonIndexed()));
  // a drawn facade stands in until the photo facades have loaded (or if they cannot load): concrete with dark glass windows
  const facade = drawn(512, (x, s) => {
    const cw = s / ACROSS, ch = s / UP; x.fillStyle = "#c2c8cf"; x.fillRect(0, 0, s, s);
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j < UP; j++) { x.fillStyle = `hsl(212, 22%, ${15 + rnd() * 12}%)`; x.fillRect(i * cw + cw * 0.16, j * ch + ch * 0.2, cw * 0.68, ch * 0.56); }
  }, true);
  const lit = drawn(512, (x, s) => {                      // which windows are lit at night: some floors busy, some dark; mostly warm lamps, a few cool offices and screens, all at different strengths
    const cw = s / ACROSS, ch = s / UP; x.fillStyle = "#000"; x.fillRect(0, 0, s, s);
    for (let j = 0; j < UP; j++) { const busy = 0.06 + rnd() * 0.5; for (let i = 0; i < ACROSS; i++) if (rnd() < busy) { const kind = rnd(), l = 16 + rnd() * 40; x.fillStyle = kind < 0.72 ? `hsl(${28 + rnd() * 16}, ${50 + rnd() * 35}%, ${l}%)` : kind < 0.9 ? `hsl(${200 + rnd() * 25}, 30%, ${l}%)` : `hsl(50, 15%, ${l * 0.8}%)`; x.fillRect(i * cw + cw * 0.16, j * ch + ch * 0.2, cw * 0.68, ch * 0.56); } }
  }, true);
  const even = drawn(4, (x, s) => { x.fillStyle = "#fff"; x.fillRect(0, 0, s, s); }), flat = drawn(4, (x, s) => { x.fillStyle = "#808080"; x.fillRect(0, 0, s, s); });      // stand-ins for the roughness and height pictures, so the photos only swap pictures and nothing has to be prepared again
  for (const t of [facade, lit]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  // not metallic and not too shiny: a glossy facade mirrors the pink evening sky and the street lamps
  const walls = FACADES.map(() => hazy(new THREE.MeshStandardMaterial({ color: "#ffffff", map: facade, emissiveMap: lit, roughnessMap: even, bumpMap: flat, bumpScale: 0, emissive: new THREE.Color("#fff0dc"), emissiveIntensity: 0, roughness: 0.85, metalness: 0, envMapIntensity: 0.35, userData: { day: new THREE.Color("#ffffff") } })));
  let asked = false, lean = false;                        // lean: a computer that is still too slow (simpler) gets the photo colours and lit windows only
  const dress = () => {                                   // the photo facades load with the road, the first time a tower is built, not with the globe
    if (asked) return; asked = true;
    FACADES.forEach(async (name, i) => {
      try {
        const [a, e, r, h] = await Promise.all([["a", true], ["e", true], ["r", false], ["h", false]].map(([k, colour]) => picture(`assets/facades/${name}_${k}.webp`, colour)));
        Object.assign(walls[i], lean ? { map: a, emissiveMap: e } : { map: a, emissiveMap: e, roughnessMap: r, bumpMap: h, roughness: 1, bumpScale: 1.5 });
      } catch (error) { console.warn(error); }            // the drawn facade stays
    });
  };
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
    tower(x, z, w, h) {                                   // an office or apartment tower: whole windows across every side and whole floors up, so no window is cut at a corner
      dress();
      const nx = Math.max(2, Math.round(w / BAY)), nz = Math.max(2, Math.round(w * 0.9 / BAY)), ny = Math.max(3, Math.round(h / FLOOR)), W = nx * BAY, D = nz * BAY, H = ny * FLOOR;
      const g = new THREE.BoxGeometry(W, H, D).translate(0, H / 2, 0), uv = g.attributes.uv;
      const ox = Math.floor(rnd() * ACROSS) / ACROSS, oy = Math.floor(rnd() * UP) / UP;      // each tower starts somewhere else in the pattern of lit windows
      for (let i = 0; i < uv.count; i++) if (i < 8 || i >= 16) uv.setXY(i, uv.getX(i) * (i < 8 ? nz : nx) / ACROSS + ox, uv.getY(i) * ny / UP + oy);      // the four sides; the top and bottom keep the roof colour
      const wall = walls[Math.floor(rnd() * walls.length)], body = own(new THREE.Mesh(g, [wall, wall, top, top, wall, wall])); body.position.set(x, 0, z);
      const edge = own(new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, 0.07, D + 0.03), top)); edge.position.set(x, H + 0.035, z);      // the roof edge
      const cw = W * (0.3 + rnd() * 0.2), cd = D * (0.3 + rnd() * 0.2), cap = own(new THREE.Mesh(new THREE.BoxGeometry(cw, 0.26, cd), top));      // the box for the lift and the stairs
      cap.position.set(x + (rnd() - 0.5) * (W - cw) * 0.7, H + 0.07 + 0.13, z + (rnd() - 0.5) * (D - cd) * 0.7);
      const out = [body, edge, cap];
      if (rnd() < 0.45 && W > 0.6) { const t = own(new THREE.Mesh(TANK, wood)), sx = cap.position.x > x ? -1 : 1; t.position.set(x + sx * (W / 2 - 0.2), H + 0.07, z + (rnd() - 0.5) * (D - 0.4)); t.rotation.y = rnd() * 6.28; out.push(t); }      // a water tank on some roofs, away from the box
      return out;
    },
    night(on, street = false) { farAir.value = street ? 0.65 : 0; walls.forEach(m => { m.emissiveIntensity = on ? 1.1 : 0; m.color.copy(m.userData.day).multiplyScalar(on ? 0.45 : 1); }); },      // at night the walls are dark; only the lamps of the street fall on them
    simpler() { lean = true; walls.forEach(m => { Object.assign(m, { roughnessMap: null, bumpMap: null, roughness: 0.85 }); m.needsUpdate = true; }); },
    reseed() { seed = 11; },                              // the same place gets the same stones and towers again
  };
}
