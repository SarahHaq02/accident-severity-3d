// Draws the page: either the Earth from space, or the road scene high above the same Earth. Also the light, the sky photos, the film look and the dive between the two.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { calm, ease, smooth } from "./geo.js";
import { SKIES, screen } from "./assets.js";
import { createGlobe, PICTURES } from "./earth.js";

const NIGHT = new THREE.Color("#05070c"), DAY = new THREE.Color("#1a3350");
// the colour of each sky photo just above the horizon: from the roadside, the far land fades into it
const HORIZON = { night: [180, 194, 208], dusk: [154, 135, 151], day: [156, 162, 177], overcast: [129, 134, 143] };

// the soft glow around bright things. It is calculated at half size, and one invalid pixel cannot spread and turn the picture black
class Glow extends UnrealBloomPass {
  constructor(...a) {
    super(...a); const m = this.materialHighPassFilter;
    // Three.js blurs with an almost flat kernel, which turns every small light into a square; a real bell curve keeps the glow round
    for (const b of this.separableBlurMaterials) { const r = b.defines.KERNEL_RADIUS, sigma = r / 2.6; b.uniforms.gaussianCoefficients.value = Array.from({ length: r }, (_, i) => Math.exp(-0.5 * i * i / (sigma * sigma))); }
    // the smallest glow pictures are blown up a lot; a smooth (bicubic) blow-up keeps them round instead of square
    const c = this.compositeMaterial, smooth = `vec4 smoothTex(sampler2D t, vec2 uv){
      vec2 size = vec2(textureSize(t, 0)), p = uv * size - .5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
      vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w2 = (1. + 3. * f + 3. * f2 - 3. * f3) / 6., w3 = f3 / 6., g0 = w0 + w1, g1 = w2 + w3;
      vec2 a = (i - .5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
      return g0.y * (g0.x * texture2D(t, a) + g1.x * texture2D(t, vec2(b.x, a.y))) + g1.y * (g0.x * texture2D(t, vec2(a.x, b.y)) + g1.x * texture2D(t, b));
    }
    void main() {`;
    c.fragmentShader = c.fragmentShader.replace("void main() {", smooth).replace(/texture2D\(blurTexture([2-5]), vUv\)/g, "smoothTex(blurTexture$1, vUv)");
    m.fragmentShader = m.fragmentShader.replace("vec4 texel = texture2D( tDiffuse, vUv );", "vec4 texel = texture2D( tDiffuse, vUv ); texel.rgb = vec3(texel.r > 0. ? min(texel.r, 40.) : 0., texel.g > 0. ? min(texel.g, 40.) : 0., texel.b > 0. ? min(texel.b, 40.) : 0.);");
  }
  from(renderer, picture) {
    const draw = (material, target) => { this.fsQuad.material = material; renderer.setRenderTarget(target); this.fsQuad.render(renderer); }, U = this.compositeMaterial.uniforms;
    this.highPassUniforms.tDiffuse.value = picture; this.highPassUniforms.luminosityThreshold.value = this.threshold; draw(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms;
      u.colorTexture.value = input.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; draw(m, this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; draw(m, input = this.renderTargetsVertical[i]);
    }
    U.bloomStrength.value = this.strength; U.bloomRadius.value = this.radius; draw(this.compositeMaterial, this.renderTargetsHorizontal[0]);
    return this.renderTargetsHorizontal[0].texture;
  }
}

// last step for every picture: add the glow, darker corners, a little film grain, and lens blur above and below the crash in close shots
const FILM = {
  name: "Film", depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uExposure: { value: 1.08 }, tDiffuse: { value: null }, tGlow: { value: null }, tCloud: { value: null }, uBlur: { value: 0 }, uTime: { value: 0 }, uShape: { value: 1.7 }, uDive: { value: 0 }, uVeil: { value: 0 }, uSmooth: { value: 1 }, uAir: { value: new THREE.Color("#0b1730") } },
  vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `uniform sampler2D tDiffuse, tGlow, tCloud; uniform float uBlur, uTime, uShape, uDive, uVeil, uSmooth, uExposure; uniform vec3 uAir; varying vec2 v;
    // the same Neutral tone mapping and sRGB step that Three.js adds when drawing to the screen, written out, because this pass may draw into a picture for the edge smoothing (SMAA)
    vec3 neutral(vec3 c){ c *= uExposure; float x = min(c.r, min(c.g, c.b)), off = x < .08 ? x - 6.25 * x * x : .04; c -= off; float peak = max(c.r, max(c.g, c.b)); if (peak < .76) return c; float d = .24, top = 1. - d * d / (peak + d - .76); c *= top / peak; return mix(c, vec3(top), 1. - 1. / (.15 * (peak - top) + 1.)); }
    vec3 srgb(vec3 c){ c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main(){
      vec3 c = textureLod(tDiffuse, v, 0.).rgb;
      if (uSmooth > .5) {      // smooths stair steps at edges: looks along the edge and mixes the neighbours
        vec2 p = 1. / vec2(textureSize(tDiffuse, 0)); vec3 w = vec3(.3, .59, .11);
        #define near(x, y) min(textureLod(tDiffuse, v + vec2(x, y) * p, 0.).rgb, 3.)
        float a = dot(near(-.7, -.7), w), b = dot(near(.7, -.7), w), d = dot(near(-.7, .7), w), e = dot(near(.7, .7), w), m = dot(min(c, 3.), w), lo = min(m, min(min(a, b), min(d, e))), hi = max(m, max(max(a, b), max(d, e)));
        if (hi - lo > .04 + hi * .12) { vec2 t = vec2(d + e - a - b, b + e - a - d); t.x = -t.x; t = clamp(t / (min(abs(t.x), abs(t.y)) + .03 * (a + b + d + e) + .004), -5., 5.) * p; vec3 q = .5 * (min(textureLod(tDiffuse, v - t * .17, 0.).rgb, 3.) + min(textureLod(tDiffuse, v + t * .17, 0.).rgb, 3.)); c = mix(c, q, .9); }
      }
      if (uDive > .01) { float w = 1.; float j = fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5); for (int i = 1; i <= 12; i++) { c += min(textureLod(tDiffuse, mix(v, vec2(.5, .52), (float(i) - j) / 12. * .3 * uDive), 0.).rgb, 4.); w += 1.; } c /= w; }      // speed lines while the camera falls through the clouds
      float far = max(0., abs(v.y - .5) - .17) * uBlur;
      if (far > .002) { float w = 1.; for (int i = 1; i <= 14; i++) { float f = float(i), a = f * 2.39996, r = sqrt(f / 14.) * far * .024; c += min(texture2D(tDiffuse, v + vec2(cos(a), sin(a) * uShape) * r).rgb, 3.); w += 1.; } c /= w; }
      c += texture2D(tGlow, v).rgb;
      if (uVeil > .001) {      // clouds rush past and hide the cut between the two scenes
        vec2 q = (v - .5) * vec2(uShape, 1.) * (1.15 - .8 * uVeil); float n = smoothstep(.05, .8, textureLod(tCloud, q * vec2(.16, .24) + vec2(.31, .6), 0.).r * .65 + textureLod(tCloud, q * vec2(.4, .6) + vec2(.7, .3), 0.).r * .35);
        c = mix(c, uAir * (.6 + 1.1 * n), smoothstep(0., .95, uVeil * 1.95 - 1. + n));
      }
      float edge = length((v - .5) * vec2(1., .86)); c *= 1. - .42 * smoothstep(.38, .86, edge);
      gl_FragColor = vec4(c, 1.);
      gl_FragColor.rgb = srgb(neutral(gl_FragColor.rgb));
      gl_FragColor.rgb += (fract(sin(dot(v * 913.7 + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
    }` };

export function createWorld(box, { states, real, assets, onPick, onHover }) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  let sharp = 1, limit = 1.5;
  // chips inside the processor are about five times slower than a graphics card, so they get fewer pixels and cheaper edges from the start
  const gl = renderer.getContext(), chip = gl.getExtension("WEBGL_debug_renderer_info"), weak = /intel|uhd|iris|basic render|swiftshader|llvmpipe|radeon\(tm\) graphics|vega|adreno|mali|powervr/i.test(chip ? gl.getParameter(chip.UNMASKED_RENDERER_WEBGL) : "");
  renderer.debug.checkShaderErrors = false;              // checking every new program for mistakes makes the page wait for the graphics card; the shaders are tested
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = !weak; renderer.shadowMap.type = weak ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;      // the softer kind reads the shadow picture many more times for every pixel
  box.append(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = "labels";
  box.append(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = NIGHT.clone();
  scene.fog = new THREE.FogExp2(NIGHT.getHex(), 0.0026);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, minDistance: 5, maxDistance: 100, maxPolarAngle: 1.42, enablePan: false, enabled: false });

  const sky = new THREE.HemisphereLight("#cfe0ff", "#10131a", 1.1);
  const sun = new THREE.DirectionalLight("#fff3df", 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 5, far: 60 });
  sky.layers.enable(1); sun.layers.enable(1); scene.add(sky, sun, sun.target);

  // ---------- real sky photos, mixed by time and weather ----------
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...Object.fromEntries(SKIES.map(n => ["t_" + n, { value: assets.sky[n] }])), uMix: { value: new THREE.Vector4(1, 0, 0, 0) }, uTint: { value: new THREE.Color("#ffffff") }, uShow: { value: 1 }, uHaze: { value: new THREE.Color("#05070c") }, uBase: { value: scene.background }, uLow: { value: new THREE.Color() }, uStreet: { value: 0 } },
    vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }",
    fragmentShader: `uniform sampler2D t_night, t_dusk, t_day, t_overcast; uniform vec4 uMix; uniform vec3 uTint, uBase, uHaze, uLow; uniform float uShow, uStreet; varying vec3 d;
      void main(){
        vec3 n = normalize(d); float e = abs(asin(clamp(n.y, -1., 1.))); e *= mix(3., 1., smoothstep(0., 1.3, e));     // the camera sees only a thin band of sky, so show more of the photo in it, and its mirror image below the horizon
        vec2 uv = vec2(atan(n.z, n.x) / 6.28318 + .8, e / 3.14159 + .5);
        vec3 c = texture2D(t_night, uv).rgb * uMix.x + texture2D(t_dusk, uv).rgb * uMix.y + texture2D(t_day, uv).rgb * uMix.z + texture2D(t_overcast, uv).rgb * uMix.w;
        c = mix(c, pow(c, vec3(1.8)) * 1.5, uMix.x);                                            // the night photo is long-exposed: make it dark again
        c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1. + .55 * uMix.z);
        gl_FragColor = vec4(mix(mix(uBase, uLow, uStreet), c * uTint, uShow * smoothstep(-.12, .2, n.y)) + uHaze * (1. - uStreet) * (exp(-max(n.y + .205, 0.) * 19.) + .25 * exp(-max(n.y + .205, 0.) * 5.)), 1.);      // from the roadside the sky meets the land in the colour of the air
      }` }));
  dome.renderOrder = -10; dome.frustumCulled = false; dome.layers.enable(1); scene.add(dome);
  const low = SKIES.map(n => new THREE.Color().setRGB(...HORIZON[n].map(v => v / 255), THREE.SRGBColorSpace));
  function horizon(out) {                                 // the same mix of photos as the sky shader, just above the horizon
    const m = dome.material.uniforms.uMix.value, w = [m.x, m.y, m.z, m.w]; out.setRGB(0, 0, 0); low.forEach((c, i) => { out.r += c.r * w[i]; out.g += c.g * w[i]; out.b += c.b * w[i]; });
    for (const k of ["r", "g", "b"]) out[k] += (out[k] ** 1.8 * 1.5 - out[k]) * m.x;
    const grey = out.r * 0.3 + out.g * 0.6 + out.b * 0.1, more = 1 + 0.55 * m.z; for (const k of ["r", "g", "b"]) out[k] = grey + (out[k] - grey) * more;
    return out.multiply(dome.material.uniforms.uTint.value);
  }

  // reflections for car paint and glass: one small picture of the surroundings per sky, plus street lamps at night
  const pmrem = new THREE.PMREMGenerator(renderer), around = {};
  for (const n of SKIES) {
    const s = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ map: assets.sky[n], side: THREE.BackSide }));
    ball.material.color.setScalar({ night: 0.12, dusk: 0.8, day: 1.25, overcast: 0.9 }[n]); s.add(ball);
    const panel = (x, y, z, w, h, color, power) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); s.add(p); };
    if (n === "night") { for (const x of [-14, -5, 5, 14]) { panel(x, 11, -9, 2.6, 0.8, "#ffd3a0", 16); panel(x, 11, 10, 2.6, 0.8, "#ffd3a0", 13); } panel(0, 16, 2, 22, 2, "#9fc0ff", 2.2); }
    else panel(6, 30, 12, 10, 10, n === "dusk" ? "#ffc79a" : "#fff6e6", n === "overcast" ? 3 : 14);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: n === "night" ? "#07090d" : "#3d4238" })); floor.position.y = -3; s.add(floor);
    around[n] = pmrem.fromScene(s, 0.02).texture;
  }

  // ---------- stars ----------
  const starAt = [];
  for (let i = 0; i < 1800; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(320 + Math.random() * 120);
    v.y = Math.abs(v.y) * 0.9 - 60; starAt.push(v);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setFromPoints(starAt),
    new THREE.PointsMaterial({ color: "#dbe7ff", size: 1.1, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
  scene.add(stars);

  // ---------- the real land far below the road scene, with its city lights and clouds ----------
  const globe = createGlobe(box, { states, real, assets, onPick, onHover });
  const below = new THREE.Mesh(new THREE.CircleGeometry(620, 96, 0, Math.PI * 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    fog: false, uniforms: { ...globe.shared, uAt: { value: new THREE.Vector2(-74, 40.7) }, uLight: { value: new THREE.Vector4(0, 0, 0, 1) }, uSunlight: { value: new THREE.Color("#ffffff") }, uBase: { value: scene.background }, uHaze: dome.material.uniforms.uHaze },
    vertexShader: "varying vec2 p; void main(){ p = position.xz; vec4 w = modelMatrix * vec4(position, 1.); w.y -= dot(p, p) * .00026; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: PICTURES + `uniform vec2 uAt; uniform vec4 uLight; uniform vec3 uSunlight, uBase, uHaze; varying vec2 p;
      void main(){
        float r = length(p); vec2 ll = uAt + vec2(p.x / cos(radians(uAt.y)), -p.y) * .062;
        measure(ll); vec3 land = groundAt(ll); float sea = gSea;      // with the snow and the plants of the chosen month
        vec3 glow = cityGlow(ll);
        vec3 dark = vec3(.004, .01, .028) + land * vec3(.05, .085, .19) + lights(ll) * 1.25 + glow * vec3(1., .5, .18) * .16;
        vec3 c = mix(dark, mix(land * 1.5, vec3(.008, .035, .09), sea) * uSunlight, uLight.x);
        vec2 q = uAt + vec2(p.x, -p.y) * .034 + vec2(uTime * .012, 0.); float k = cloudAt(q) * .55 + .75 * smoothstep(.42, .8, texture2D(tCloud, q * vec2(.05, .08)).r * .65 + texture2D(tCloud, q * vec2(.13, .2)).r * .35) * uLight.w;
        float relief = texture2D(tCloud, q * vec2(.05, .08)).r - texture2D(tCloud, (q + vec2(.12, .1)) * vec2(.05, .08)).r;
        c = mix(c, mix(vec3(.035, .06, .125) * (.8 + 2.2 * relief) + glow * vec3(.4, .22, .09), uSunlight * (.66 + .65 * relief), uLight.x), clamp(k, 0., 1.) * .8) + vec3(.7, .8, 1.) * uFlash * k * .4;
        gl_FragColor = vec4(mix(c, uBase + uHaze * 1.25, smoothstep(120., 600., r) * .96), 1.);
      }` }));
  below.position.y = -26; below.renderOrder = -5; below.layers.enable(1); scene.add(below);

  // the scene is drawn once into a picture, then glow and film are added in a single step
  const road = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: weak ? 0 : 4 }), above = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });      // the Earth needs no costly edge smoothing
  const bloom = new Glow(new THREE.Vector2(4, 4), 0.42, 0.55, 0.62), film = new THREE.ShaderMaterial(FILM), quad = new FullScreenQuad(film); film.uniforms.tCloud.value = assets.earth.us_clouds;
  // the road gets its edges smoothed by SMAA after the film pass: thin rails, lines and car edges stop looking like stairs. The Earth is round and soft, its own cheap smoothing is enough
  const final = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), smaa = new SMAAPass(4, 4); smaa.renderToScreen = true;
  function draw(scene, camera) {
    const picture = scene === globe.scene ? above : road, edges = picture === road; film.uniforms.uSmooth.value = picture.samples || edges ? 0 : 1;
    renderer.setRenderTarget(picture); renderer.render(scene, camera);
    film.uniforms.tDiffuse.value = picture.texture; film.uniforms.tGlow.value = bloom.from(renderer, picture.texture);
    if (edges) { renderer.setRenderTarget(final); quad.render(renderer); smaa.render(renderer, null, final); } else { renderer.setRenderTarget(null); quad.render(renderer); }
  }

  // ---------- camera ----------
  const cam = { fly: null, touched: false, shake: 0, wide: true, low: 0, side: 0, right: 0, waiting: [], blur: 0, dive: 0, space: true, drive: null, street: false, hold: false, hurry: false };      // low, side, right: parts of the picture covered by the report card and the 24-hour dial; space: the Earth is shown; drive: moves the camera itself in the street view; hold: the road is not drawn yet
  function fly(to, look, seconds = 1.6) {
    cam.fly = { k: 0, seconds, from: camera.position.clone(), to, look0: controls.target.clone(), look };
  }
  controls.addEventListener("start", () => { cam.fly = null; cam.touched = true; });

  // if the computer is slow, give up some sharpness first, then update shadows less often, then drop wet reflections
  const speed = { sum: 0, n: 0, level: 0, wait: 3, last: performance.now(), simpler: [] };
  const globeSpeed = { sum: 0, n: 0, level: 0, wait: 3, last: performance.now(), down: 0 };      // the globe and the solar system keep their own speed check: a slow crash scene does not blur them, and they start at every pixel of the screen
  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    // at the roadside you look closely, so the picture gets every pixel of the screen (up to twice its size on sharp screens); the speed check gives some back if the computer is slow
    const most = cam.street ? (weak ? 1.45e6 : 4.2e6) : cam.space ? (weak ? [2.2e6, 1.6e6, 1.1e6] : [4.2e6, 2.6e6, 1.7e6])[globeSpeed.level] : (weak ? 1.1e6 : 1.7e6);
    sharp = Math.min(devicePixelRatio, cam.street || cam.space ? 2 : limit, Math.sqrt(most / (w * h))) * (!cam.space && speed.level ? 0.75 : 1); renderer.setPixelRatio(sharp);
    renderer.setSize(w, h); for (const p of [road, above, final]) p.setSize(Math.round(w * sharp), Math.round(h * sharp)); smaa.setSize(Math.round(w * sharp), Math.round(h * sharp)); screen.value = Math.round(h * sharp); { const k = weak ? 0.42 : 0.55; bloom.setSize(w * sharp * k, h * sharp * k); } labels.setSize(w, h); film.uniforms.uShape.value = w / h;
    globe.pixels(h * sharp / (2 * Math.tan(18 * Math.PI / 180)));
    room();
  }
  function room() {                                       // the picture is centred on the free space between the report card (left) and the 24-hour dial (right); on a phone the card is at the bottom
    const w = box.clientWidth, h = box.clientHeight, card = document.getElementById("panel"), dial = document.getElementById("dial");
    cam.wide = w > 860;
    if (cam.street) cam.low = cam.side = cam.right = 0;   // in the street view the card is put away and the whole picture is yours
    else if (cam.wide) { cam.low = 0; cam.side = card ? card.offsetLeft + card.offsetWidth : 0; cam.right = cam.space && dial && dial.offsetWidth ? w - dial.offsetLeft : 0; }
    else { cam.low = card && card.offsetHeight ? Math.max(0, h - card.offsetTop) + 8 : 0; cam.side = cam.right = 0; }      // no card yet in the opening
    const shift = (cam.side - cam.right) / 2, W = w + 2 * Math.abs(shift), H = h + cam.low;
    camera.aspect = W / H; camera.setViewOffset(W, H, shift < 0 ? -2 * shift : 0, cam.low * (cam.wide ? 0.36 : 0.7), w, h); globe.resize(w, h, { low: cam.low, shift: shift * 0.6, side: cam.side, right: cam.right });
  }
  new ResizeObserver(resize).observe(box); resize();
  for (const id of ["panel", "dial"]) { const e = document.getElementById(id); if (e) new ResizeObserver(room).observe(e); }

  function watch() {
    const now = performance.now(), g = globeSpeed, gap = now - g.last; g.last = now;
    // the globe and the solar system: only their own frames count, and not while the road is prepared behind the Earth
    // under about 42, then 33 frames a second: fewer pixels; smooth again (over about 57): every pixel again, but after three steps down it stays down, so it cannot keep changing
    if (cam.space && gap <= 200 && !document.hidden) {
      if (g.busy) { g.sum = g.n = 0; g.wait = 2; }
      else if ((g.wait -= gap / 1000) <= 0) {
        g.sum += gap;
        if (++g.n >= 75) {
          const ms = g.sum / g.n; g.sum = g.n = 0;
          if (g.level < 2 && ms > [24, 30][g.level]) { g.level++; g.down++; g.wait = 2; resize(); } else if (g.level > 0 && ms < 17.5 && g.down < 3) { g.level--; g.wait = 2; resize(); }
        }
      }
    }
    const ms = now - speed.last; speed.last = now; if (ms > 200 || document.hidden) return;
    if ((speed.wait -= ms / 1000) > 0) return;
    speed.sum += ms; if (++speed.n < 75) return;
    const slow = speed.sum / speed.n > [23, 30, 36, 1e9][speed.level]; speed.sum = speed.n = 0; if (!slow || speed.level > 2) return;
    speed.level++; speed.wait = 2;
    if (speed.level === 1) { resize(); } else if (speed.level === 2) renderer.shadowMap.autoUpdate = false; else speed.simpler.forEach(f => f());
  }
  const light = { mix: new THREE.Vector4(1, 0, 0, 0), tint: new THREE.Color("#33404f"), bloom: 0.62, haze: new THREE.Color(), land: new THREE.Vector4(0, 0, 0, 0.6), sun: new THREE.Color("#ffffff"), dir: new THREE.Vector3(0.5, 1, 0.6), first: true };

  let frames = 0; const shade = new THREE.Color();
  const parts = [], clock = new THREE.Clock(), jolt = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  renderer.setAnimationLoop(() => {
    if (!document.body.classList.contains("ready")) { clock.getDelta(); return; }
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = ++frames % 3 === 0;
    watch(); film.uniforms.uTime.value = calm ? 0 : t;
    const soft = calm ? 1 : Math.min(1, dt * 3), d = dome.material.uniforms, space = cam.space || cam.hold, flash = globe.frame(dt, t); film.uniforms.uDive.value = space ? globe.state.warp : cam.dive; bloom.threshold += ((space ? 0.55 : light.bloom) - bloom.threshold) * (cam.cut ? 1 : soft); bloom.strength = space ? 0.62 : cam.street ? 0.3 : 0.42; cam.cut = false;
    if (space) { film.uniforms.uBlur.value = 0; draw(globe.scene, globe.camera); globe.labels.render(globe.scene, globe.camera); return; }
    d.uMix.value.lerp(light.mix, soft); d.uTint.value.lerp(light.tint, soft); d.uHaze.value.lerp(light.haze, soft); if (cam.street) scene.fog.color.copy(horizon(d.uLow.value)); below.material.uniforms.uLight.value.lerp(light.land, soft); below.material.uniforms.uSunlight.value.lerp(light.sun, soft);
    film.uniforms.uBlur.value += (cam.blur - film.uniforms.uBlur.value) * soft;
    sun.position.copy(sun.target.position).addScaledVector(light.dir, 28); stars.visible = stars.material.opacity > 0.1;
    if (!calm) stars.rotation.y = t * 0.004;
    if (cam.drive) { cam.fly = null; cam.drive(dt, t); }
    else if (cam.fly) {
      const f = cam.fly; f.k = calm ? 1 : Math.min(1, f.k + dt / f.seconds);
      camera.position.lerpVectors(f.from, f.to, ease(f.k)); controls.target.lerpVectors(f.look0, f.look, ease(f.k));
      if (f.k === 1) cam.fly = null;
    }
    if (!cam.fly) cam.waiting.splice(0).forEach(done => done());
    for (const p of parts) p(dt, t);
    if (!cam.drive) controls.update();
    cam.shake = Math.max(0, cam.shake - dt * 1.6);
    jolt.randomDirection().multiplyScalar(calm || cam.drive ? 0 : cam.shake * 0.35);      // at the roadside your own eyes shake instead (eye.js)
    camera.position.add(jolt); draw(scene, camera); labels.render(scene, camera); camera.position.sub(jolt);
  });

  // background work waits while someone drags, zooms or uses the keys, so the globe follows them smoothly
  let touched = 0; const touch = () => { touched = performance.now(); };
  for (const e of ["pointerdown", "wheel", "keydown", "touchmove"]) addEventListener(e, touch, { passive: true, capture: true }); addEventListener("pointermove", e => { if (e.buttons) touch(); }, { passive: true, capture: true });
  const quiet = async () => { while (!cam.hurry && performance.now() - touched < 700) await new Promise(done => setTimeout(done, 120)); };
  // what decides which program the graphics card needs for an object: its materials, its kind, and what its shape carries (bending shapes, colours, copies)
  const kind = o => { const g = o.geometry || {}, bent = g.morphAttributes?.position?.length || 0; return [o.type, o.receiveShadow, bent, !!g.morphAttributes?.normal, Object.keys(g.attributes || {}).sort(), !!o.instanceColor, [].concat(o.material).map(m => m.uuid)].join(); };
  const tiny = new THREE.WebGLRenderTarget(320, 200, { type: THREE.HalfFloatType, samples: road.samples }), eye = new THREE.PerspectiveCamera(50, 1.6, 0.1, 900); eye.position.set(-2, 4, 10); eye.lookAt(0, 1, 0); eye.updateMatrixWorld();

  // the veil hides the cut between the two scenes
  const veil = (to, seconds) => new Promise(done => { const u = film.uniforms.uVeil, from = u.value, t0 = performance.now(); (function k() { const x = Math.min(1, (performance.now() - t0) / (calm ? 1 : seconds * 1000)); u.value = from + (to - from) * x; if (x < 1) requestAnimationFrame(k); else done(); })(); });
  function show(space) { const was = cam.space; cam.space = space; cam.cut = true; if (was !== space) { globeSpeed.sum = globeSpeed.n = 0; globeSpeed.wait = 3; resize(); } globe.setActive(space); controls.enabled = !space && !cam.drive; labels.domElement.style.visibility = space ? "hidden" : ""; room(); }
  show(true);

  return {
    THREE, scene, camera, controls, globe, cam, sky, sun, stars, canvas: renderer.domElement, labels: labels.domElement, veil, show,
    setAir(color) { film.uniforms.uAir.value.set(color); }, landAt(lat, lng) { below.material.uniforms.uAt.value.set(lng, lat); },
    street(on, haze = 0.03) {                             // standing at the roadside: a wider lens, the land far below is not needed, and the air hides the end of the road
      cam.street = on; below.visible = !on; scene.fog.density = on ? haze : 0.0026; camera.fov = on ? 60 : 42; controls.enabled = !on && !cam.space; dome.material.uniforms.uStreet.value = on ? 1 : 0; if (!on) scene.fog.color.copy(scene.background); resize();
    },
    onFrame: f => parts.push(f), fly,
    arrived: () => new Promise(done => { cam.waiting.push(done); }),      // resolves when the camera has stopped flying
    simpler: f => speed.simpler.push(f), level: () => speed.level, busy: on => { globeSpeed.busy = on; },
    // prepares every material before it is needed: compile first, then really draw the road once per weather
    async compile(space, most = 40000) {                  // Three.js stops checking if a material is removed meanwhile, so it never waits forever
      const timeout = ms => new Promise(done => setTimeout(done, ms));
      if (space) { renderer.setRenderTarget(above); const ready = renderer.compileAsync(globe.scene, globe.camera); renderer.setRenderTarget(null); await Promise.race([ready, timeout(8000)]); return; }      // behind the loading page: all at once
      // the road is prepared while the Earth turns. The graphics card works on the programs on its own, but with too many at once the picture waits for it,
      // so it gets a few at a time, the next ones when those are ready, and none while someone turns or zooms the globe. Once the road is wanted, all the rest go at once.
      // one material can need several programs: on a bending crashed car and on a plain one, on many copies at once, with or without shadow. Each kind is prepared once
      const seen = new Set(), list = [], waiting = new Set();
      scene.traverse(o => { if (!o.material || o.isLight) return; let lit = false; o.traverse(x => { lit ||= !!x.isLight; }); const k = kind(o); if (lit || seen.has(k)) return; seen.add(k); list.push(o); });
      const ready = async (set, ms) => { for (const until = performance.now() + ms; set.size && performance.now() < until; await timeout(200)) for (const m of set) { const p = renderer.properties.get(m).currentProgram; if (!p || p.isReady()) set.delete(m); } };      // asking the card too often also makes the page wait, so five times a second
      let batch = new Set(), made = renderer.info.programs.length;      // four new programs at a time: the card makes them side by side
      for (let i = 0; i < list.length;) {
        const t = performance.now(); renderer.setRenderTarget(road);
        while (i < list.length && (cam.hurry || renderer.info.programs.length - made < 4) && performance.now() - t < 8) renderer.compile(list[i++], camera, scene).forEach(m => { waiting.add(m); batch.add(m); });
        renderer.setRenderTarget(null); await new Promise(requestAnimationFrame);
        if (!cam.hurry && (renderer.info.programs.length - made >= 4 || i >= list.length)) { await ready(batch, 20000); await quiet(); batch = new Set(); made = renderer.info.programs.length; }
      }
      await ready(waiting, most);
    },
    quiet, hurry() { cam.hurry = true; },
    async first(list) { for (const t of list) { renderer.initTexture(t); await new Promise(requestAnimationFrame); } globe.frame(0, 0); draw(globe.scene, globe.camera); film.uniforms.uSmooth.value = 0; renderer.setRenderTarget(final); quad.render(renderer); smaa.render(renderer, null, final); },      // sends the big pictures to the graphics card one by one, then draws once behind the loading page, with the road's edge smoothing too: its programs take a moment to make, better now than at the first crash
    // while the clouds cover the picture: anything new on the road (another weather, the long road of the street view) is prepared before the road is drawn, so the first picture of it cannot freeze
    async settle() { cam.hold = true; try { await this.compile(false, 6000); } finally { cam.hold = false; } },
    look() { eye.layers.enableAll(); renderer.setRenderTarget(tiny); renderer.render(scene, eye); renderer.setRenderTarget(null); },
    // a graphics card finishes a material only when it is drawn for the first time, so draw one object of each kind, a few per frame: many tiny pauses instead of one long one
    async warm() {
      const seen = new Set(), first = []; eye.layers.set(29);
      scene.traverseVisible(o => { if (o.isLight) o.layers.enable(29); if (!o.material || !o.geometry) return; const k = kind(o) + o.castShadow; if (!seen.has(k)) { seen.add(k); first.push(o); } });
      for (let i = 0; i < first.length; i += 2) {
        const few = first.slice(i, i + 2).map(o => [o, o.frustumCulled, o.layers.mask]); for (const [o] of few) { o.frustumCulled = false; o.layers.set(29); }
        renderer.setRenderTarget(tiny); renderer.render(scene, eye); renderer.setRenderTarget(null); for (const [o, f, m] of few) { o.frustumCulled = f; o.layers.mask = m; }
        await new Promise(requestAnimationFrame); await quiet();
      }
    },
    setLight(hour, weather) {
      const high = Math.cos(((hour - 13) / 24) * 2 * Math.PI), k = Math.max(0, high), clear = weather === "clear";       // high: -1 at 1 am, 1 at 1 pm
      const dull = { clear: 1, cloudy: 0.6, rain: 0.42, storm: 0.24, snow: 0.7, fog: 0.5 }[weather], day = smooth(0.12, 0.42, high), up = smooth(-0.22, 0.05, high), dusk = up * (1 - day);
      scene.background.lerpColors(NIGHT, DAY, k * dull); scene.fog.color.copy(scene.background);
      if (clear) light.mix.set(1 - up, dusk, day, 0); else light.mix.set(0, 0, 0, 1);
      const bright = clear ? 0.2 * (1 - up) + 0.72 * dusk + 0.86 * day : 0.06 + 0.04 * up + 0.72 * { cloudy: 0.85, rain: 0.6, storm: 0.4, snow: 0.85, fog: 0.85 }[weather] * (0.5 * dusk + day); light.tint.set(clear ? (up < 0.5 ? "#7e9cd0" : "#ffffff") : up > 0.5 ? "#eef3fa" : "#8fa6c8").multiplyScalar(bright);
      const name = clear ? (up < 0.5 ? "night" : day > 0.5 ? "day" : "dusk") : up < 0.5 ? "night" : "overcast"; scene.environment = around[name]; scene.environmentIntensity = name === "night" ? 0.75 : clear ? 0.62 : 0.3 + 0.5 * dull;
      light.land.set(up * (0.25 + 0.75 * day), 0, 0, { clear: 0.25, cloudy: 0.8, rain: 0.95, storm: 1.1, snow: 0.9, fog: 1 }[weather]); light.sun.set(day > 0.5 ? "#fff6e8" : "#ff9c66").multiplyScalar((0.35 + 0.75 * day) * (0.6 + 0.4 * dull));
      light.haze.setRGB(0.012, 0.055, 0.21).lerp(shade.setRGB(0.62, 0.3, 0.2), dusk).lerp(shade.setRGB(0.3, 0.52, 0.86), day).multiplyScalar(0.35 + 0.65 * dull);
      const turn = ((hour - 13) / 12) * Math.PI * 0.75; light.dir.set(-Math.sin(turn) * 0.85, 0.38 + 0.75 * k, 0.55).normalize(); if (up < 0.5) light.dir.set(-0.45, 0.85, 0.35).normalize();       // east in the morning, west in the evening
      sun.color.set(up < 0.5 ? "#9db8ff" : day > 0.5 ? "#fff4e2" : "#ffb37a"); sun.intensity = up < 0.5 ? 0.55 : (0.5 + 2.7 * (clear ? 1 : dull * 0.45)) * (0.55 + 0.45 * day);
      sky.intensity = up < 0.5 ? 0.45 : 0.5 + 0.75 * k; light.bloom = 0.62 + 0.4 * day; stars.material.opacity = clear ? 0.9 * (1 - up) : 0;
      return { dark: 1 - Math.min(1, (0.75 * day + 0.45 * dusk) * (0.55 + 0.45 * dull) * 1.35), night: up < 0.5 };
    },
  };
}
