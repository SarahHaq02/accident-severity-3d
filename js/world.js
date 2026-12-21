// The big picture: real sky photos, sunlight, the glowing map, and one column of light per half-degree cell of real accidents.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { calm, ease, project, smooth } from "./geo.js";
import { SKIES } from "./assets.js";

const RAMP = ["#1757ac", "#2370cd", "#338ced", "#6aabf1", "#9dc8f7", "#cce3fd"].map(c => new THREE.Color(c));
const NIGHT = new THREE.Color("#05070c"), DAY = new THREE.Color("#1a3350");

// the soft glow around bright things. It is calculated at half size, and one invalid pixel cannot spread and turn the picture black
class Glow extends UnrealBloomPass {
  constructor(...a) {
    super(...a); const m = this.materialHighPassFilter;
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
  name: "Film", depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null }, tGlow: { value: null }, uBlur: { value: 0 }, uTime: { value: 0 }, uShape: { value: 1.7 } },
  vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `uniform sampler2D tDiffuse, tGlow; uniform float uBlur, uTime, uShape; varying vec2 v;
    void main(){
      vec3 c = texture2D(tDiffuse, v).rgb; float far = max(0., abs(v.y - .5) - .17) * uBlur;
      if (far > .002) { float w = 1.; for (int i = 1; i <= 14; i++) { float f = float(i), a = f * 2.39996, r = sqrt(f / 14.) * far * .024; c += min(texture2D(tDiffuse, v + vec2(cos(a), sin(a) * uShape) * r).rgb, 3.); w += 1.; } c /= w; }
      c += texture2D(tGlow, v).rgb;
      float edge = length((v - .5) * vec2(1., .86)); c *= 1. - .42 * smoothstep(.38, .86, edge);
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(v * 913.7 + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
    }` };

export function createWorld(box, states, history, assets) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  let sharp = 1, limit = 1.5;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  box.append(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = "labels";
  box.append(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = NIGHT.clone();
  scene.fog = new THREE.FogExp2(NIGHT.getHex(), 0.0026);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, maxPolarAngle: 1.5, minDistance: 5, maxDistance: 260, autoRotateSpeed: 0.45 });

  const sky = new THREE.HemisphereLight("#cfe0ff", "#10131a", 1.1);
  const sun = new THREE.DirectionalLight("#fff3df", 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 5, far: 60 });
  sky.layers.enable(1); sun.layers.enable(1); scene.add(sky, sun, sun.target);

  // ---------- real sky photos, mixed by time and weather ----------
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...Object.fromEntries(SKIES.map(n => ["t_" + n, { value: assets.sky[n] }])), uMix: { value: new THREE.Vector4(1, 0, 0, 0) }, uTint: { value: new THREE.Color("#ffffff") }, uShow: { value: 0 }, uBase: { value: scene.background } },
    vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }",
    fragmentShader: `uniform sampler2D t_night, t_dusk, t_day, t_overcast; uniform vec4 uMix; uniform vec3 uTint, uBase; uniform float uShow; varying vec3 d;
      void main(){
        vec3 n = normalize(d); float e = abs(asin(clamp(n.y, -1., 1.))); e *= mix(3., 1., smoothstep(0., 1.3, e));     // the camera sees only a thin band of sky, so show more of the photo in it, and its mirror image below the horizon
        vec2 uv = vec2(atan(n.z, n.x) / 6.28318 + .8, e / 3.14159 + .5);
        vec3 c = texture2D(t_night, uv).rgb * uMix.x + texture2D(t_dusk, uv).rgb * uMix.y + texture2D(t_day, uv).rgb * uMix.z + texture2D(t_overcast, uv).rgb * uMix.w;
        c = mix(c, pow(c, vec3(1.8)) * 1.5, uMix.x);                                            // the night photo is long-exposed: make it dark again
        c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1. + .55 * uMix.z);
        gl_FragColor = vec4(mix(uBase, c * uTint, uShow * smoothstep(-.17, .0, n.y)), 1.);
      }` }));
  dome.renderOrder = -10; dome.frustumCulled = false; dome.layers.enable(1); scene.add(dome);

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

  // ---------- glowing floor grid with a slow radar ring ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 } },
    vertexShader: "varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 p; uniform float uTime;
      void main(){
        vec2 g = abs(fract(p / 6. - .5) - .5) / fwidth(p / 6.);
        float line = 1. - min(min(g.x, g.y), 1.), d = length(p), fade = smoothstep(150., 30., d);
        float ring = exp(-pow((d - mod(uTime * 16., 170.)) / 2.2, 2.)) * .5;
        gl_FragColor = vec4(.16, .42, .78, (line * .11 + ring * (.22 + line * .8)) * fade);
      }` }));
  floor.position.y = -1.3;
  scene.add(floor);

  // ---------- states: thin slabs with bright edges ----------
  const land = new THREE.Group(), edge = new THREE.LineBasicMaterial({ color: "#4f86c6", transparent: true, opacity: 0.75 });
  const side = new THREE.MeshBasicMaterial({ color: "#143a68" });
  for (const s of states) for (const ring of s.rings) {
    const pts = ring.map(([lng, lat]) => new THREE.Vector2(...project(lat, lng)));
    const slab = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.7, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.7, 0);
    const m = new THREE.Mesh(slab, [new THREE.MeshStandardMaterial({ color: "#121924", roughness: 0.85, envMapIntensity: 0.25 }), side]);
    m.userData.name = s.name;
    land.add(m);
    scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p.x, 0.03, -p.y))), edge));
  }
  scene.add(land);

  // ---------- past accidents ----------
  const uniforms = {
    uRise: { value: calm ? 2 : 0 },                     // 0 to 2: columns grow from the west coast to the east coast
    uFocus: { value: new THREE.Vector3(0, 0, 0) },      // x, z of the road scene, and how much room to clear around it
    uDir: { value: new THREE.Vector2(0, 1) },           // direction from the road scene to the camera
    uWave: { value: new THREE.Vector3(0, 0, 99) },      // x, z of the last crash, and seconds since it happened
  };
  const columns = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 1, 0.4).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `uniform float uRise; uniform vec2 uDir; uniform vec3 uFocus, uWave; varying vec3 vTint; varying float vUp, vGlow, vSide, vOpen;
      void main(){
        vec3 base = instanceMatrix[3].xyz; float h = instanceMatrix[1][1];
        h *= smoothstep(0., 1., uRise - (base.x + 40.) / 80.);
        // nothing tall on the road scene, or between it and the camera
        vOpen = smoothstep(10.5, 14.5, distance(base.xz, uFocus.xy)) * (1. - .94 * smoothstep(2., 8., dot(base.xz - uFocus.xy, uDir)));
        vOpen = mix(1., vOpen, uFocus.z); h *= vOpen;
        float d = distance(base.xz, uWave.xy);
        vGlow = exp(-pow((d - uWave.z * 24.) / 2.4, 2.)) * exp(-uWave.z * .75);
        h += vGlow * 3.2 * vOpen; vTint = instanceColor; vUp = position.y; vSide = abs(normal.x) > .5 ? .72 : 1.;
        gl_Position = projectionMatrix * viewMatrix * vec4(base + vec3(position.x, position.y * max(h, .015), position.z), 1.);
      }`,
    fragmentShader: `uniform vec3 uFocus; varying vec3 vTint; varying float vUp, vGlow, vSide, vOpen;
      void main(){ gl_FragColor = vec4(vTint * vSide * (.15 + .95 * pow(max(vUp, 0.), 1.7)) * mix(1., .2 + .25 * vOpen, uFocus.z) + vec3(.75, .9, 1.) * vGlow * (.45 + .55 * vOpen), 1.); }`,
  }), history.length);
  columns.frustumCulled = false;
  const M = new THREE.Matrix4(), tint = new THREE.Color();
  const logMax = Math.log10(Math.max(...history.map(h => h[2])));
  history.forEach(([lat, lng, count, mean], i) => {
    const [x, y] = project(lat, lng);
    const h = 0.15 + 6.2 * ((Math.log10(count) - 1.3) / (logMax - 1.3)) ** 2.2;
    columns.setMatrixAt(i, M.makeScale(1, h, 1).setPosition(x, 0, -y));
    const k = Math.min(0.999, Math.max(0, (mean - 2) / 0.6)) * (RAMP.length - 1);
    columns.setColorAt(i, tint.copy(RAMP[Math.floor(k)]).lerp(RAMP[Math.ceil(k)], k % 1));
  });
  scene.add(columns);

  // the scene is drawn once into `picture`, then glow and film are added in a single step
  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const bloom = new Glow(new THREE.Vector2(4, 4), 0.42, 0.55, 0.62), film = new THREE.ShaderMaterial(FILM), quad = new FullScreenQuad(film);
  function draw() {
    renderer.setRenderTarget(picture); renderer.render(scene, camera);
    film.uniforms.tDiffuse.value = picture.texture; film.uniforms.tGlow.value = bloom.from(renderer, picture.texture);
    renderer.setRenderTarget(null); quad.render(renderer);
  }

  // ---------- camera ----------
  const cam = { fly: null, touched: false, shake: 0, wide: true, panel: false, ox: null, oy: 0, waiting: [], near: 0, blur: 0 };
  function overview() {
    const w = cam.wide && cam.panel ? box.clientWidth - 350 : box.clientWidth, h = box.clientHeight;
    const far = 43 / (Math.tan(21 * Math.PI / 180) * Math.min(w / h, 1.7));
    return cam.panel ? { to: new THREE.Vector3(0, far * 0.62, 2 + far * 0.78), look: new THREE.Vector3(0, 0, 2) }
      : { to: new THREE.Vector3(0, far * 0.46, 2 + far * 1.06), look: new THREE.Vector3(0, 0, 2) };                  // lower for the opening
  }
  function fly(to, look, seconds = 1.6) {
    cam.fly = { k: 0, seconds, from: camera.position.clone(), to, look0: controls.target.clone(), look };
    controls.autoRotate = false;
  }
  controls.addEventListener("start", () => { cam.fly = null; cam.touched = true; controls.autoRotate = false; });

  // moves the middle of the scene: left of the panel, or up and to the right of the opening title
  function applyView() {
    const w = box.clientWidth, h = box.clientHeight, ax = Math.abs(cam.ox), ay = Math.abs(cam.oy);
    camera.aspect = (w + ax) / (h + ay);
    camera.setViewOffset(w + ax, h + ay, Math.max(0, cam.ox), Math.max(0, cam.oy), w, h);
  }
  const wanted = () => cam.panel ? [cam.wide ? 330 : 0, 0] : cam.wide ? [-box.clientWidth * 0.14, box.clientHeight * 0.2] : [0, box.clientHeight * 0.25];

  // if the computer is slow, give up some sharpness first, then update shadows less often, then drop wet reflections
  const speed = { sum: 0, n: 0, level: 0, wait: 3, last: performance.now(), simpler: [] };
  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    sharp = Math.min(devicePixelRatio, limit, Math.sqrt(1.7e6 / (w * h))) * (speed.level ? 0.75 : 1); renderer.setPixelRatio(sharp);
    renderer.setSize(w, h); picture.setSize(Math.round(w * sharp), Math.round(h * sharp)); bloom.setSize(w * sharp * 0.6, h * sharp * 0.6); labels.setSize(w, h); film.uniforms.uShape.value = w / h;
    cam.wide = w > 860; [cam.ox, cam.oy] = wanted(); applyView();
    if (!cam.touched && !cam.fly) { const o = overview(); camera.position.copy(o.to); controls.target.copy(o.look); }
  }
  new ResizeObserver(resize).observe(box); resize();

  function watch() {
    const now = performance.now(), ms = now - speed.last; speed.last = now; if (ms > 200 || document.hidden) return;
    if ((speed.wait -= ms / 1000) > 0) return;
    speed.sum += ms; if (++speed.n < 75) return;
    const slow = speed.sum / speed.n > [23, 30, 36, 1e9][speed.level]; speed.sum = speed.n = 0; if (!slow || speed.level > 2) return;
    speed.level++; speed.wait = 2;
    if (speed.level === 1) { resize(); } else if (speed.level === 2) renderer.shadowMap.autoUpdate = false; else speed.simpler.forEach(f => f());
  }
  const light = { mix: new THREE.Vector4(1, 0, 0, 0), tint: new THREE.Color("#33404f"), bloom: 0.62, dir: new THREE.Vector3(0.5, 1, 0.6), first: true };

  let frames = 0;
  const parts = [], clock = new THREE.Clock(), jolt = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  renderer.setAnimationLoop(() => {
    if (cam.hold) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    if (speed.level > 1) renderer.shadowMap.needsUpdate = ++frames % 3 === 0;
    watch(); floor.material.uniforms.uTime.value = calm ? 0 : t; film.uniforms.uTime.value = calm ? 0 : t;
    const soft = calm ? 1 : Math.min(1, dt * 3), d = dome.material.uniforms; d.uMix.value.lerp(light.mix, soft); d.uTint.value.lerp(light.tint, soft); d.uShow.value = cam.near; bloom.threshold += (light.bloom - bloom.threshold) * soft;
    film.uniforms.uBlur.value += (cam.blur - film.uniforms.uBlur.value) * soft;
    sun.position.copy(sun.target.position).addScaledVector(light.dir, 28); stars.visible = stars.material.opacity > 0.1;
    if (!calm) stars.rotation.y = t * 0.004;
    uniforms.uRise.value = Math.min(2, uniforms.uRise.value + dt / 1.5);
    uniforms.uWave.value.z += dt;
    const [ox, oy] = wanted();
    if (Math.abs(ox - cam.ox) + Math.abs(oy - cam.oy) > 0.5) {
      const k = calm ? 1 : Math.min(1, dt * 3.2);
      cam.ox += (ox - cam.ox) * k; cam.oy += (oy - cam.oy) * k; applyView();
    }
    if (!cam.panel && !cam.touched && !calm) {             // slow sway behind the opening title
      const o = overview();
      camera.position.copy(o.to).sub(o.look).applyAxisAngle(UP, Math.sin(t * 0.16) * 0.24).add(o.look);
    }
    if (cam.fly) {
      const f = cam.fly; f.k = calm ? 1 : Math.min(1, f.k + dt / f.seconds);
      camera.position.lerpVectors(f.from, f.to, ease(f.k)); controls.target.lerpVectors(f.look0, f.look, ease(f.k));
      if (f.k === 1) cam.fly = null;
    }
    if (!cam.fly) cam.waiting.splice(0).forEach(done => done());
    for (const p of parts) p(dt, t);
    controls.update();
    cam.shake = Math.max(0, cam.shake - dt * 1.6);
    jolt.randomDirection().multiplyScalar(calm ? 0 : cam.shake * 0.35);
    camera.position.add(jolt); draw(); labels.render(scene, camera); camera.position.sub(jolt);
  });

  return {
    THREE, scene, camera, controls, land, columns, uniforms, cam, sky, sun, stars, canvas: renderer.domElement, labels: labels.domElement,
    onFrame: f => parts.push(f), fly, overview,
    arrived: () => new Promise(done => { cam.waiting.push(done); }),      // resolves when the camera has stopped flying
    showPanel() { cam.panel = true; }, simpler: f => speed.simpler.push(f), level: () => speed.level,
    // prepares every material during loading, so the first crash does not freeze: compile first, then really draw the road once per weather
    hold(on) { cam.hold = on; clock.getDelta(); },
    async compile() { renderer.setRenderTarget(picture); const ready = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); await ready; },
    look(from, at) {
      const c = new THREE.PerspectiveCamera(50, 1.6, 0.1, 900), size = [picture.width, picture.height]; c.position.copy(from); c.lookAt(at); c.updateMatrixWorld();
      picture.setSize(320, 200); renderer.setRenderTarget(picture); renderer.render(scene, c); renderer.setRenderTarget(null); picture.setSize(...size);
    },
    setLight(hour, weather) {
      const high = Math.cos(((hour - 13) / 24) * 2 * Math.PI), k = Math.max(0, high), clear = weather === "clear";       // high: -1 at 1 am, 1 at 1 pm
      const dull = { clear: 1, cloudy: 0.6, rain: 0.42, storm: 0.24, snow: 0.7, fog: 0.5 }[weather], day = smooth(0.12, 0.42, high), up = smooth(-0.22, 0.05, high), dusk = up * (1 - day);
      scene.background.lerpColors(NIGHT, DAY, k * dull); scene.fog.color.copy(scene.background);
      if (clear) light.mix.set(1 - up, dusk, day, 0); else light.mix.set(0, 0, 0, 1);
      const bright = clear ? 0.2 * (1 - up) + 0.72 * dusk + 0.86 * day : 0.06 + 0.04 * up + 0.72 * { cloudy: 0.85, rain: 0.6, storm: 0.4, snow: 0.85, fog: 0.85 }[weather] * (0.5 * dusk + day); light.tint.set(clear ? (up < 0.5 ? "#7e9cd0" : "#ffffff") : up > 0.5 ? "#eef3fa" : "#8fa6c8").multiplyScalar(bright);
      const name = clear ? (up < 0.5 ? "night" : day > 0.5 ? "day" : "dusk") : up < 0.5 ? "night" : "overcast"; scene.environment = around[name]; scene.environmentIntensity = name === "night" ? 0.75 : clear ? 0.62 : 0.3 + 0.5 * dull;
      const turn = ((hour - 13) / 12) * Math.PI * 0.75; light.dir.set(-Math.sin(turn) * 0.85, 0.38 + 0.75 * k, 0.55).normalize(); if (up < 0.5) light.dir.set(-0.45, 0.85, 0.35).normalize();       // east in the morning, west in the evening
      sun.color.set(up < 0.5 ? "#9db8ff" : day > 0.5 ? "#fff4e2" : "#ffb37a"); sun.intensity = up < 0.5 ? 0.55 : (0.5 + 2.7 * (clear ? 1 : dull * 0.45)) * (0.55 + 0.45 * day);
      sky.intensity = up < 0.5 ? 0.45 : 0.5 + 0.75 * k; light.bloom = 0.62 + 0.4 * day; stars.material.opacity = clear ? 0.9 * (1 - up) : 0;
      return { dark: 1 - Math.min(1, (0.75 * day + 0.45 * dusk) * (0.55 + 0.45 * dull) * 1.35), night: up < 0.5 };
    },
  };
}
