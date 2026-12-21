// Loads the 3D models and photos once, and shares them with the rest of the scene. Sources: assets/CREDITS.md
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const PHOTOS = { asphalt: 1, asphalt_n: 0, grass: 1, grass_n: 0, snow: 1, snow_n: 0 };        // 1: colour picture, 0: surface bumps
export const SKIES = ["night", "dusk", "day", "overcast"];

export async function loadAssets(onProgress) {
  const files = new THREE.LoadingManager(undefined, (_, done, all) => onProgress(done / all));
  const gltf = new GLTFLoader(files), pic = new THREE.TextureLoader(files);
  const parts = async f => Object.fromEntries((await gltf.loadAsync(`assets/${f}.glb`)).scene.children.map(c => [c.name, c]));
  const photo = async (name, colour) => {
    const t = await pic.loadAsync(`assets/tex/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return [name, t];
  };
  const sky = async name => {
    const t = await pic.loadAsync(`assets/sky/${name}.webp`);
    t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
    return [name, t];
  };
  const [cars, props, photos, skies] = await Promise.all([parts("vehicles"), parts("props"),
    Promise.all(Object.entries(PHOTOS).map(([n, c]) => photo(n, c))), Promise.all(SKIES.map(sky))]);
  return { cars, props, tex: Object.fromEntries(photos), sky: Object.fromEntries(skies) };
}

// soft round spot: lights, sparks
export const dot = drawn(64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
// bright point with a soft halo, like a real lamp seen by a camera
export const flare = drawn(128, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [at, a] of [[0, 1], [0.07, 0.9], [0.13, 0.4], [0.24, 0.13], [0.42, 0.045], [0.7, 0.012], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
// uneven puff: smoke, clouds, fog
export const puff = drawn(256, (x, s) => {
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * 7, d = Math.random() ** 0.8 * s * 0.26, r = s * (0.07 + Math.random() * 0.15), u = s / 2 + Math.cos(a) * d, v = s / 2 + Math.sin(a) * d;
    const g = x.createRadialGradient(u, v, 0, u, v, r); g.addColorStop(0, "rgba(255,255,255,.17)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, s, s);
  }
});
// soft dark patch that sits under a car
export const underCar = drawn(128, (x, s) => { x.filter = "blur(9px)"; x.fillStyle = "#000"; x.beginPath(); x.roundRect(s * 0.14, s * 0.2, s * 0.72, s * 0.6, 14); x.fill(); });
// headlight glow on the road, in front of a car
export const pool = drawn(256, (x, s) => {
  for (const v of [0.36, 0.64]) { x.save(); x.translate(s * 0.08, s * v); x.scale(1, 0.3); const g = x.createRadialGradient(s * 0.26, 0, 0, s * 0.36, 0, s * 0.5); g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(0.4, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(-s, -s * 3, s * 3, s * 6); x.restore(); }
});
export function drawn(size, paint, colour = false) {
  const c = document.createElement("canvas"); c.width = c.height = size; paint(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c); if (colour) t.colorSpace = THREE.SRGBColorSpace; return t;
}

// hides everything outside the round platform, so cars drive in and out of view at its edge
export const cutter = { value: new THREE.Matrix4() };
export function cut(m) {
  m.onBeforeCompile = s => {
    s.uniforms.uCut = cutter;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uCut; varying vec2 vCut;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvCut = (uCut * modelMatrix * vec4(transformed, 1.)).xz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vCut;")
      .replace("void main() {", "void main() {\nif (dot(vCut, vCut) > 17.9) discard;");
  };
  m.customProgramCacheKey = () => "cut"; return m;
}
