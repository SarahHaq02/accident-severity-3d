// Space around the Earth: the Milky Way (NASA) and the 8,400 stars the eye can see (Yale Bright Star Catalogue) in their real places among each other,
// the Moon, the planets, and now and then a shooting star. The sky stays still behind the camera, as it does for a camera floating in space.
// Close to a place, the Moon and four planets wait in the free sky above the Earth, between the report card and the 24-hour dial.
// Far away, where the whole Earth shows, the solar system moves: the Moon goes round the Earth on its own orbit, lit by the real sun of the chosen hour,
// and seven planets drift along one line, the plane of the solar system (the solar system is flat, so from inside it every planet is seen on one line).
// The inner planets move faster than the outer ones, as they do. Sizes, distances and speeds are not to scale, or nothing would be seen.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

const rad = Math.PI / 180, FAR = 1900, NEAR = 1500, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const sky = (ra, dec) => new THREE.Vector3(Math.cos(dec * rad) * Math.cos(ra * rad), Math.sin(dec * rad), -Math.cos(dec * rad) * Math.sin(ra * rad));      // x: right ascension 0, y: north celestial pole
const CORE = sky(266.4, -28.94), POLE = sky(192.86, 27.13);       // the middle of the Milky Way (in Sagittarius) and the north pole of its disc

// close to a place: x: place across the free sky (0 left, 1 right; phone: only the Moon, at x2); y: place between the top of the screen (0) and the edge of the Earth (1)
// deg: size on the screen in degrees; phase: angle between the sun and us, seen from the body (0: fully lit, 90: half lit); spin: turns a second
// far away: at: where the planet starts on its line (0 left, 1 right); speed: degrees a second along the line; off: degrees above (+) or below the line; depth: a little nearer or farther, so planets that pass each other do not cut into each other
// Mercury has no picture of its own: it is grey and full of craters like the Moon, so the Moon's picture is used, a little warmer. Uranus and Neptune show almost no markings, only their colour.
const BODIES = [
  { name: "Mercury", map: "moon", tint: [1, 0.88, 0.74], deg: 0.44, phase: 70, gain: 1.35, at: 0.05, speed: 0.7, off: 0.9, depth: -90, spin: 0.004, orb: [0.32, -18, 0.8, 0.012, 40] },
  { name: "Venus", map: "venus", deg: 0.78, x: 0.05, y: 0.62, phase: 105, gain: 2.3, at: 0.2, speed: 0.52, off: -0.45, depth: -60, spin: -0.002, orb: [0.59, 44, 0.55, 0.023, 30] },
  { name: "Mars", map: "mars", deg: 0.64, x: 0.24, y: 0.52, phase: 35, at: 0.36, speed: 0.37, off: 0.35, depth: -30, spin: 0.03, orb: [1.16, -39, 0.3, 0.023, 60] },
  { name: "Jupiter", map: "jupiter", deg: 1.4, x: 0.43, y: 0.44, phase: 11, at: 0.56, speed: 0.24, off: -0.25, depth: 0, spin: 0.05, orb: [1.25, -30, 0.18, 0.068, 70] },
  { name: "Saturn", map: "saturn", deg: 1.02, x: 0.62, y: 0.4, phase: 6, ring: true, at: 0.76, speed: 0.17, off: 0.4, depth: 30, spin: 0.045, orb: [1.34, 34, 0.13, 0.048, 70] },
  { name: "Uranus", color: [0.62, 0.86, 0.9], deg: 0.5, phase: 4, at: 0.9, speed: 0.11, off: -0.6, depth: 60, spin: 0.02, orb: [1.42, -52, 0.09, 0.019, 70] },
  { name: "Neptune", color: [0.32, 0.5, 0.96], deg: 0.48, phase: 3, at: 0.66, speed: 0.08, off: 0.75, depth: 90, spin: 0.02, orb: [1.77, -49, 0.07, 0.017, 70] },
  { name: "Moon", map: "moon", deg: 2.2, x: 0.86, x2: 0.3, y: 0.5, phase: 62, gain: 2.05, moon: true },
];
// the Moon seen from far: orbit in Earth radii (the real one is 60), size in Earth widths (the real Moon is 0.27 Earths wide, but it passes much closer here), seconds for one trip round the Earth;
// lean: the orbit is tipped away from the camera's usual place above America, so it is seen almost from the side
const MOON = { orbit: 1.5, size: 0.2, trip: 90, lean: 17 };
const BAND = { tilt: -4, above: 1.42, below: -1.24 };
// the opening (mockup 1): the sun at the left edge, thin orbits round it, every planet on its own orbit, and the Earth large in front, on its orbit
// measured from the middle of the Earth on the screen, in units of the screen height (narrow screens: the width): the middle of the orbits, how flat and tilted they look,
// the size of the Earth's orbit, and the sun with its glow (sun: its middle; glow: radius of the whole picture of the sun, of which the disc is the inner 42%)
const ORRERY = { mid: [-0.767, -0.452], flat: 0.25, tilt: 15, earth: 1.282, sun: [-0.78, -0.29], glow: 0.6, rings: [0.32, 0.59, 1, 1.16, 1.25, 1.34, 1.42, 1.77] };      // the line of the planets: its slope in degrees, and how far above the middle of the Earth it runs (1: the top edge of the Earth); on a phone it runs below the Earth, clear of the dial

const BALL = {
  vertexShader: "varying vec3 vN; void main(){ vN = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `uniform sampler2D tMap; uniform vec3 uL, uTint; uniform float uMoon, uGain, uFade, uSpin, uFlat; varying vec3 vN;
    void main(){
      vec3 n = normalize(vN); vec2 uv = vec2(.5 + atan(n.x, n.z) / 6.28318 + uSpin, .5 + asin(clamp(n.y, -1., 1.)) / 3.14159);      // +z looks at the camera: the middle of the map faces us; uSpin turns the body
      vec4 t = texture2D(tMap, uv); vec3 m = n;
      t.rgb = uFlat > .5 ? uTint * (.93 + .07 * sin(n.y * 14.)) : t.rgb * uTint;      // Uranus and Neptune: their colour and faint bands
      if (uMoon > .5) {      // the Moon: NASA LOLA heights give craters and mountains their shadows near the line between day and night
        vec3 e = normalize(vec3(n.z, 0., -n.x) + vec3(1e-4, 0., 0.)), north = cross(n, e); vec2 d = vec2(1. / 512., 1. / 256.);
        float hx = texture2D(tMap, uv + vec2(d.x, 0.)).a - texture2D(tMap, uv - vec2(d.x, 0.)).a, hy = texture2D(tMap, uv + vec2(0., d.y)).a - texture2D(tMap, uv - vec2(0., d.y)).a;
        m = normalize(n - (e * hx / max(sqrt(1. - n.y * n.y), .25) + north * hy) * 1.3);
      }
      float i = max(dot(m, uL), 0.), lit = uMoon > .5 ? i / (i + max(n.z, 0.) + .04) * 2. : i;      // the Moon's dust shines back like this (Lommel-Seeliger), so the full Moon looks flat, as it does
      vec3 c = t.rgb * lit * uGain + uMoon * t.rgb * vec3(.5, .62, 1.) * .03 * smoothstep(.15, -.1, dot(n, uL));      // faint blue earthshine on the dark side of the Moon
      gl_FragColor = vec4(c, uFade);
    }` };

// a shooting star: bright at its head, a fading tail behind
const STREAK = {
  vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `uniform float uA; varying vec2 vU;
    void main(){ float a = pow(vU.x, 2.6) * (1. - pow(abs(vU.y - .5) * 2., 1.6)) * uA; gl_FragColor = vec4(mix(vec3(.6, .74, 1.), vec3(1., .97, .9), pow(vU.x, 8.)) * 1.7, a); }` };

export async function loadSpace(load) {
  const names = ["milkyway", ...new Set(BODIES.filter(b => b.map).map(b => b.map)), "saturn_ring"], maps = {};
  const [stars] = await Promise.all([fetch("assets/space/stars.bin").then(r => { if (!r.ok) throw new Error("assets/space/stars.bin is missing"); return r.arrayBuffer(); }),
    ...names.map(async n => { const t = await load(`assets/space/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; maps[n] = t; })]);
  const m = maps.milkyway; m.generateMipmaps = false; m.minFilter = THREE.LinearFilter;      // seen bigger than its pixels; without mipmaps there is no seam where right ascension wraps around
  maps.saturn_ring.wrapS = THREE.ClampToEdgeWrapping;
  for (const n of names) if (n !== "milkyway" && n !== "saturn_ring") maps[n].wrapS = THREE.RepeatWrapping;      // the planets turn: their pictures go round and round
  return { maps, stars };
}

export function createSpace({ maps, stars }, base, R) {
  const group = new THREE.Group(), heavens = new THREE.Group(), world = new THREE.Group(); group.add(heavens);      // group: goes with the camera; world: stands round the Earth

  // the Milky Way, on a ball around the camera
  const milky = new THREE.Mesh(new THREE.SphereGeometry(FAR, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { tMilky: { value: maps.milkyway }, uBase: { value: base }, uGain: { value: 0.034 } },
    vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `uniform sampler2D tMilky; uniform vec3 uBase; uniform float uGain; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); vec2 uv = vec2(.5 - atan(-d.z, d.x) / 6.28318, .5 + asin(clamp(d.y, -1., 1.)) / 3.14159);      // the NASA map: right ascension 0 in the middle, growing to the left
        vec3 t = texture2D(tMilky, uv).rgb; float y = dot(t, vec3(.25, .6, .15)); t = mix(vec3(y), t, .55);      // a little less colour: the dust lanes look brown only in long exposures
        gl_FragColor = vec4(uBase + t * smoothstep(.04, .5, y) * uGain, 1.);      // the faint glow between the bright parts stays black, as in a photo
      }` }));
  milky.frustumCulled = false; milky.renderOrder = 1; heavens.add(milky);      // after the Earth, so the hidden part of the sky is not drawn

  // the stars: brighter ones a little bigger, and coloured by their temperature (B-V colour index); each one flickers a little, at its own pace
  const n = stars.byteLength / 6, place = new Uint16Array(stars, 0, n * 2), tone = new Uint8Array(stars, n * 4, n * 2), at = new Float32Array(n * 3), info = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = sky(place[2 * i] / 65535 * 360, place[2 * i + 1] / 65535 * 180 - 90).multiplyScalar(FAR * 0.97); at.set([p.x, p.y, p.z], i * 3);
    info[2 * i] = tone[2 * i] / 30 - 2; info[2 * i + 1] = tone[2 * i + 1] / 100 - 0.4;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(at, 3)); geo.setAttribute("aLook", new THREE.BufferAttribute(info, 2));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 1 }, uShine: { value: 1 }, uTime: { value: 0 } },
    vertexShader: `uniform float uPx, uShine, uTime; attribute vec2 aLook; varying vec3 vC; varying float vA, vS;
      void main(){
        float f = pow(10., -.4 * aLook.x), b = aLook.y, k = fract(sin(dot(position.xy, vec2(12.99, 78.23))) * 43758.5);      // k: a number of its own for each star
        vC = b < 0. ? mix(vec3(.66, .76, 1.), vec3(.84, .9, 1.), b / .4 + 1.) : b < .6 ? mix(vec3(.84, .9, 1.), vec3(1., .96, .88), b / .6) : mix(vec3(1., .96, .88), vec3(1., .74, .5), clamp((b - .6) / 1., 0., 1.));
        vA = clamp(sqrt(f) * 2.4, .1, 2.2) * uShine * (.84 + .16 * sin(uTime * (1.1 + 2.6 * k) + k * 40.)); vS = 1.9 + 3.8 * smoothstep(3.5, -1.2, aLook.x);
        gl_PointSize = vS * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `varying vec3 vC; varying float vA, vS;
      void main(){ float r = length(gl_PointCoord - .5) * 2., a = smoothstep(1., .25, r) * .75 + smoothstep(.45, 0., r) * .5; gl_FragColor = vec4(vC * vA * a, 1.); }` }));
  points.frustumCulled = false; heavens.add(points);

  // the Moon and the planets
  const ball = new THREE.SphereGeometry(1, 48, 32);
  const paint = b => new THREE.ShaderMaterial({ ...BALL, transparent: true, uniforms: { tMap: { value: maps[b.map || "moon"] }, uL: { value: new THREE.Vector3(0, 0, 1) }, uTint: { value: new THREE.Vector3(...(b.color || b.tint || [1, 1, 1])) },
    uMoon: { value: b.moon ? 1 : 0 }, uGain: { value: b.gain ?? 1.5 }, uFade: { value: 1 }, uSpin: { value: 0 }, uFlat: { value: b.color ? 1 : 0 } } });
  const name = (text, parent) => { const div = document.createElement("div"); div.className = "body"; div.textContent = text; const label = new CSS2DObject(div); label.center.set(0.5, 0); parent.add(label); return label; };
  const bodies = BODIES.map(b => {
    const mesh = new THREE.Mesh(ball, paint(b)); group.add(mesh);
    if (b.ring) {      // Saturn's rings, tipped towards us
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.24, 2.27, 96, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { tRing: { value: maps.saturn_ring }, uFade: mesh.material.uniforms.uFade },
        vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader: "uniform sampler2D tRing; uniform float uFade; varying vec2 vP; void main(){ vec4 t = texture2D(tRing, vec2((length(vP) - 1.24) / 1.03, .5)); gl_FragColor = vec4(t.rgb * 1.3, t.a * .92 * uFade); }" }));
      ring.rotation.set(-Math.PI / 2 + 0.36, 0, -0.2, "ZXY"); mesh.add(ring);
    }
    return { ...b, mesh, label: name(b.name, group), near: null, shown: false, at2: [0, 0] };
  });
  const big = [...bodies].sort((a, b) => b.deg - a.deg);

  // the Moon on its orbit round the Earth, seen from far. It always shows the Earth the same face, and the real sun lights it, so its phase is the real one for that place in its orbit
  const luna = BODIES.find(b => b.moon), moon = new THREE.Mesh(ball, paint(luna)); moon.scale.setScalar(R * MOON.size); moon.material.uniforms.uGain.value = 0.6; world.add(moon);      // big on the screen, so less bright, or the glow would swallow it
  const east = new THREE.Vector3(Math.cos(5 * rad), 0, -Math.sin(5 * rad)), axis = sky(95, 90 - MOON.lean).addScaledVector(east, 0.2).normalize();      // sky() also works for the Earth: longitude 95 east is opposite America
  const ou = new THREE.Vector3().crossVectors(axis, east).normalize(), ov = new THREE.Vector3().crossVectors(axis, ou), orbit = (a, out) => out.copy(ou).multiplyScalar(Math.cos(a)).addScaledVector(ov, Math.sin(a)).multiplyScalar(R * MOON.orbit);
  const track = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 256 }, (_, i) => orbit(i / 256 * Math.PI * 2, new THREE.Vector3()))), new THREE.LineBasicMaterial({ color: "#9db6ff", transparent: true, opacity: 0, depthWrite: false }));
  world.add(track); const moonName = name("Moon", world);

  // from far, a faint blue glow all round the Earth; the Earth hides the middle of it. Kept faint: in NASA's photos the air is only a thin line (earth.js)
  const glow = document.createElement("canvas"); glow.width = glow.height = 256;
  { const x = glow.getContext("2d"), g = x.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [at, a] of [[0, 0], [0.7, 0], [0.755, 0.9], [0.8, 0.42], [0.88, 0.12], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(glow), color: "#3f7dff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })), sunSide = { value: new THREE.Vector3() };
  halo.material.onBeforeCompile = s => {      // only on the side of the sun: the air of the night side hardly glows (x, y: the sun's direction on the screen; z: how much it is to the side)
    s.uniforms.uSide = sunSide; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uSide;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= mix(1., smoothstep(-.3, .6, dot(normalize(vMapUv - .5 + 1e-5), uSide.xy)), clamp(uSide.z * 1.6, 0., 1.));");
  };
  halo.scale.setScalar(R * 2 / 0.755); world.add(halo);      // 0.755: where the edge of the Earth falls in the picture

  // the line of the planets, faint
  const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } },
    vertexShader: "attribute float aK; varying float vK; void main(){ vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "uniform float uA; varying float vK; void main(){ gl_FragColor = vec4(vec3(.62, .74, 1.) * uA * vK, 1.); }" }));
  line.frustumCulled = false; line.visible = false; group.add(line);

  // the opening: the orbits, the sun at the left edge, and a ring that goes out from the Earth (mockup 1)
  const orbits = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#d6deec", transparent: true, opacity: 0, depthWrite: false })); orbits.frustumCulled = false; orbits.visible = false; group.add(orbits);
  const sunPic = document.createElement("canvas"); sunPic.width = sunPic.height = 512;
  { const x = sunPic.getContext("2d"), c = 256, disc = 0.42 * 256, rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
    let g = x.createRadialGradient(c, c, disc * 0.9, c, c, 256); for (const [at, col] of [[0, "rgba(255,170,50,.75)"], [0.12, "rgba(255,140,30,.42)"], [0.35, "rgba(255,110,20,.16)"], [0.7, "rgba(255,90,10,.05)"], [1, "rgba(255,80,0,0)"]]) g.addColorStop(at, col); x.fillStyle = g; x.fillRect(0, 0, 512, 512);      // corona
    x.save(); x.translate(c, c); x.globalCompositeOperation = "lighter"; for (let i = 0; i < 90; i++) { const a = rnd() * Math.PI * 2, len = disc * (1.15 + rnd() * 0.55), w = 0.01 + rnd() * 0.025; x.rotate(a); const l = x.createLinearGradient(disc * 0.95, 0, len, 0); l.addColorStop(0, "rgba(255,190,80,.16)"); l.addColorStop(1, "rgba(255,150,40,0)"); x.fillStyle = l; x.beginPath(); x.moveTo(disc * 0.95, -disc * w); x.lineTo(len, 0); x.lineTo(disc * 0.95, disc * w); x.fill(); x.rotate(-a); } x.restore();      // faint rays
    g = x.createRadialGradient(c - disc * 0.12, c - disc * 0.1, 0, c, c, disc); for (const [at, col] of [[0, "#fffbe0"], [0.4, "#ffe680"], [0.75, "#ffc93d"], [0.93, "#ffa424"], [1, "#f58a1a"]]) g.addColorStop(at, col);
    x.beginPath(); x.arc(c, c, disc, 0, Math.PI * 2); x.fillStyle = g; x.fill(); x.save(); x.clip();      // the disc, darker at the edge
    for (let i = 0; i < 900; i++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * disc, s = 1.5 + rnd() * 4.5; x.fillStyle = rnd() < 0.55 ? `rgba(215,120,20,${0.04 + rnd() * 0.09})` : `rgba(255,250,210,${0.05 + rnd() * 0.1})`; x.beginPath(); x.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, s, 0, Math.PI * 2); x.fill(); }      // grains on the surface
    x.restore(); }
  const sunMap = new THREE.CanvasTexture(sunPic); sunMap.colorSpace = THREE.SRGBColorSpace; const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunMap, transparent: true, depthWrite: false, opacity: 0, toneMapped: false })); sunDisc.visible = false; group.add(sunDisc);
  const ringBox = document.createElement("div"); ringBox.className = "earth-ring"; ringBox.innerHTML = "<i></i>"; const earthRing = new CSS2DObject(ringBox); earthRing.visible = false; world.add(earthRing);
  const E = new THREE.Vector2(), P = new THREE.Vector3(); let drawn = "", openT = 0;      // openT: seconds since the opening began, so the planets start where they are meant to
  const opened = (cx, cy, a, t, out) => {               // a point of an orbit on the screen (t: angle on the orbit), as a direction from the camera
    const k = ORRERY.tilt * rad, ox = a * Math.cos(t), oy = ORRERY.flat * a * Math.sin(t);
    return out.copy(toCamera(look(cx + ox * Math.cos(k) - oy * Math.sin(k), cy + ox * Math.sin(k) + oy * Math.cos(k), screen.w, screen.h)));
  };

  // shooting stars: a few at most, each lives about a second
  const streaks = Array.from({ length: 3 }, () => { const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), new THREE.ShaderMaterial({ ...STREAK, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } } })); s.visible = false; s.frustumCulled = false; s.matrixAutoUpdate = false; group.add(s); return { s, life: 0, k: 1 }; });
  let wait = 2.5;

  const probe = new THREE.PerspectiveCamera(), ray = new THREE.Ray(), globe = new THREE.Sphere(new THREE.Vector3(), R * 1.045), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), tmp = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3();
  const look = (x, y, w, h) => v.set(x / w * 2 - 1, 1 - y / h * 2, 0.5).unproject(probe).sub(probe.position).normalize();       // screen point -> direction seen by the probe
  const toCamera = d => d.clone().transformDirection(probe.matrixWorldInverse);
  const screen = { w: 1, h: 1, left: 0, right: 1, top: 0, low: 1, px: 1, mid: new THREE.Vector2(), r: 0 };
  const band = { p: new THREE.Vector3(0, 0, -1), q: new THREE.Vector3(1, 0, 0), n: new THREE.Vector3(0, 1, 0), from: 0, span: 0 };
  const x = d => (v.copy(d).applyMatrix4(probe.projectionMatrix).x + 1) / 2 * screen.w;       // where a direction in front of the camera shows on the screen, across
  const along = (psi, out) => out.copy(band.p).multiplyScalar(Math.cos(psi)).addScaledVector(band.q, Math.sin(psi));
  return {
    group, world, points,
    // camera: the globe camera, already sized; the probe stands where the camera stands when it shows a place (distance dist, tilt), in a frame where the place is straight up
    // ball: size of the whole Earth seen from far (tangent of its radius); lift: how much the camera then looks down, so the Earth sits in the middle of the free space
    layout(camera, { w, h, side, right, top, low = 0, dist, tilt, phone, ball = 0.3, lift = 0 }) {
      probe.copy(camera); probe.position.set(0, -dist * Math.sin(tilt * rad), R + dist * Math.cos(tilt * rad)); probe.up.set(0, 1, 0); probe.lookAt(0, 0, R); probe.updateMatrixWorld(); probe.updateProjectionMatrix();
      const hits = (x, y) => { ray.set(probe.position, look(x, y, w, h)); return ray.intersectsSphere(globe); };
      const edge = x => { if (hits(x, top)) return top; if (!hits(x, h)) return h; let a = top, b = h; for (let i = 0; i < 14; i++) { const c = (a + b) / 2; if (hits(x, c)) b = c; else a = c; } return a; };      // where the air of the Earth begins, seen from above
      const L = side + (phone ? 12 : 36), W = Math.max(1, w - right - (phone ? 12 : 36) - L), px = h / (2 * Math.tan(camera.getEffectiveFOV() * rad / 2)) / camera.zoom;
      Object.assign(screen, { w, h, left: L, right: L + W, top, low: h - low, px });
      for (const b of bodies) {
        const x = L + W * (phone ? b.x2 ?? 0 : b.x), low = edge(x), r = Math.tan(b.deg * rad / 2) * px * (b.ring ? 2.3 : 1);
        let y = top + (low - top) * b.y; y = Math.min(Math.max(y, top + r + 4), low - r - 20);
        b.shown = b.x !== undefined && low - top > 2 * r + 26 && (!phone || b.moon);
        b.near = b.shown ? toCamera(look(x, y, w, h)) : null;
      }
      // the bright middle of the Milky Way at the upper left of the free sky, its band running down to the right behind the Earth
      const a = toCamera(look(L + W * 0.12, top + 10, w, h)), c = toCamera(look(L + W * 0.66, edge(L + W * 0.66) + 40, w, h)), pole = new THREE.Vector3().crossVectors(a, c).normalize();
      const from = new THREE.Matrix4().makeBasis(CORE, POLE, new THREE.Vector3().crossVectors(CORE, POLE)), to = new THREE.Matrix4().makeBasis(a, pole, new THREE.Vector3().crossVectors(a, pole));
      heavens.quaternion.setFromRotationMatrix(to.multiply(from.transpose()));

      // the line of the planets (seen from far): a straight line on the screen, just above the whole Earth; it starts and ends at the edges of the free space
      const mid = new THREE.Vector3(0, Math.sin(lift), -Math.cos(lift)), up = new THREE.Vector3(0, 1, 0).addScaledVector(mid, -mid.y).normalize(), above = Math.atan(ball) * (phone ? BAND.below : BAND.above);
      band.p.copy(mid).multiplyScalar(Math.cos(above)).addScaledVector(up, Math.sin(above));
      band.q.set(Math.cos(BAND.tilt * rad), Math.sin(BAND.tilt * rad), 0).addScaledVector(band.p, -band.p.dot(tmp.set(Math.cos(BAND.tilt * rad), Math.sin(BAND.tilt * rad), 0))).normalize();
      band.n.crossVectors(band.q, band.p).normalize();
      const end = (goal, sign) => { let a = 0, b = sign * 1.2; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if ((x(along(c, tmp)) - goal) * sign < 0) a = c; else b = c; } return a; };
      band.from = end(L, -1); band.span = Math.max(0, end(L + W, 1) - band.from);
      v.copy(mid).applyMatrix4(probe.projectionMatrix); screen.mid.set((v.x + 1) / 2 * w, (1 - v.y) / 2 * h); screen.r = ball * px;
      const pts = [], ks = [], k0 = band.from - 2 * rad, k1 = band.from + band.span + 2 * rad;
      for (let i = 0; i <= 96; i++) { const t = i / 96; along(k0 + (k1 - k0) * t, tmp).multiplyScalar(FAR * 0.9); pts.push(tmp.x, tmp.y, tmp.z); ks.push(Math.sin(Math.PI * t) ** 0.7); }
      line.geometry.dispose(); line.geometry = new THREE.BufferGeometry(); line.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); line.geometry.setAttribute("aK", new THREE.Float32BufferAttribute(ks, 1));
    },
    // every frame: the sky goes with the camera; each body is lit from the side of the screen where the sun is, at its own phase
    // (the outer planets are almost fully lit, as we always see them; the Moon is a bright gibbous Moon)
    // far: 0 close to a place, 1 when the whole Earth shows; still: no movement (for people who switched animations off)
    // open: 1 in the opening, where the planets stand on their orbits round the sun, 0 once the camera has flown to the Earth
    frame(camera, S, earth, { far = 0, t = 0, dt = 0, still = false, open = 0 } = {}) {
      group.position.copy(camera.position); group.quaternion.copy(camera.quaternion); group.updateMatrixWorld();
      const s = S.clone().applyQuaternion(q.copy(camera.quaternion).invert()), time = still ? 0 : t, span = Math.max(band.span, 1e-3);
      points.material.uniforms.uTime.value = time;
      // the opening: where the Earth is on the screen and how big; the orbits are drawn again only when that changes
      P.set(0, 0, 0).project(camera); E.set((P.x + 1) / 2 * screen.w, (1 - P.y) / 2 * screen.h); const unit = Math.min(screen.h, screen.w * 0.95), cx = E.x + ORRERY.mid[0] * unit, cy = E.y + ORRERY.mid[1] * unit;
      const earthPx = screen.px * Math.tan(Math.asin(Math.min(1, R / camera.position.length())));
      orbits.visible = sunDisc.visible = open > 0.01; earthRing.visible = open > 0.5; if (open > 0 && !still) openT += dt;
      if (open > 0.01) {
        const key = `${E.x.toFixed(1)}|${E.y.toFixed(1)}|${unit.toFixed(1)}`;
        if (key !== drawn) { drawn = key; const pts = []; for (const ring of ORRERY.rings) for (let i = 0; i < 120; i++) for (const j of [i, i + 1]) { opened(cx, cy, ring * ORRERY.earth * unit, j / 120 * Math.PI * 2, tmp).multiplyScalar(FAR * 0.9); pts.push(tmp.x, tmp.y, tmp.z); } orbits.geometry.dispose(); orbits.geometry = new THREE.BufferGeometry(); orbits.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); }
        orbits.material.opacity = 0.075 * open * open;      // thin and faint, so they do not take the eye
        const sx = E.x + ORRERY.sun[0] * unit, sy = E.y + ORRERY.sun[1] * unit; sunDisc.position.copy(toCamera(look(sx, sy, screen.w, screen.h))).multiplyScalar(FAR * 0.8); sunDisc.scale.setScalar(FAR * 0.8 * 2 * ORRERY.glow * unit / screen.px); sunDisc.material.opacity = open;
        ringBox.style.setProperty("--size", `${Math.round(earthPx * 2.04)}px`);
        s.lerp(w.copy(sunDisc.position).normalize(), open).normalize();      // in the opening the planets are lit from the sun at the left
      }
      for (const b of bodies) {
        const u = b.mesh.material.uniforms; let fade, d;
        if (b.moon) { fade = b.shown ? 1 - far : 0; d = b.near; }      // the Moon of the close picture makes way for the one on its orbit
        else {
          const psi = band.from + ((b.at * span + time * b.speed * rad) % span + span) % span, ends = smooth(0, 2.5 * rad, psi - band.from) * smooth(0, 2.5 * rad, band.from + span - psi);      // round and round: it fades out at one end and comes back at the other
          d = along(psi, w).addScaledVector(band.n, Math.tan(b.off * rad)).normalize();
          if (b.near) { d.lerp(b.near, 1 - far).normalize(); fade = 1 - far + far * ends; } else fade = far * ends;
          if (span < 4 * rad && !b.near) fade = 0;
          if (open > 0.001) { opened(cx, cy, b.orb[0] * ORRERY.earth * unit, (b.orb[1] + openT * b.orb[2]) * rad, tmp); d.lerp(tmp, open).normalize(); fade += (1 - fade) * open; }      // in the opening: on its own orbit
        }
        u.uFade.value = fade; b.mesh.visible = fade > 0.01;
        if (!b.mesh.visible) { b.label.visible = false; continue; }
        const deg = b.orb && open > 0 ? b.deg + (2 * Math.atan(b.orb[3] * unit / screen.px) / rad - b.deg) * open : b.deg, dist = NEAR + (b.depth || 0) * far, size = dist * Math.tan(deg * rad / 2);
        b.mesh.position.copy(d).multiplyScalar(dist); b.mesh.scale.setScalar(size); m.lookAt(O, b.mesh.position, UP); b.mesh.quaternion.setFromRotationMatrix(m);
        b.label.position.copy(b.mesh.position).addScaledVector(v.set(0, -1, 0).applyQuaternion(b.mesh.quaternion), size * (b.ring ? 1.25 : 1.35));
        u.uSpin.value = (time * b.spin) % 1;
        const ahead = w.copy(b.mesh.position).normalize(), side = v.copy(s).addScaledVector(ahead, -s.dot(ahead)); if (side.lengthSq() < 0.003) side.set(1, 0.25, 0);
        const phase = b.orb ? b.phase + (b.orb[4] - b.phase) * open : b.phase; u.uL.value.copy(side.normalize()).multiplyScalar(Math.sin(phase * rad)).addScaledVector(ahead, -Math.cos(phase * rad)).applyQuaternion(q.copy(b.mesh.quaternion).invert());
        v.copy(b.mesh.position).applyMatrix4(probe.projectionMatrix); b.at2 = [(v.x + 1) / 2 * screen.w, (1 - v.y) / 2 * screen.h];
        b.mesh.getWorldPosition(v); ray.set(camera.position, v.sub(camera.position).normalize());
        b.label.visible = open > 0.5 && fade > 0.6 && !ray.intersectsSphere(earth) && b.at2[0] > screen.left && b.at2[0] < screen.right && b.at2[1] > 0 && b.at2[1] < screen.h;      // names only in the opening; never over the Earth
      }
      const named = [];      // when planets pass each other, only the bigger one keeps its name
      for (const b of big) { if (!b.label.visible) continue; if (named.some(o => Math.abs(o[0] - b.at2[0]) < 74 && Math.abs(o[1] - b.at2[1]) < 30)) b.label.visible = false; else named.push(b.at2); }

      // the Moon on its orbit
      const on = far > 0.01; moon.visible = track.visible = halo.visible = on; halo.material.opacity = 0.1 * far; v.copy(S).transformDirection(camera.matrixWorldInverse); const aside = Math.hypot(v.x, v.y); sunSide.value.set(v.x / (aside || 1), v.y / (aside || 1), aside); moonName.visible = false; line.visible = on && span > 0 && open < 0.99; line.material.uniforms.uA.value = 0.05 * far * (1 - open);      // faint, and not in the opening
      if (on) {
        orbit(1.1 + time * Math.PI * 2 / MOON.trip, moon.position); moon.scale.setScalar(R * MOON.size * (1 - 0.4 * open)); moon.lookAt(O);      // smaller in the opening, beside the planets moon.updateMatrixWorld();
        moon.material.uniforms.uFade.value = far; moon.material.uniforms.uL.value.copy(S).applyQuaternion(q.copy(moon.quaternion).invert());
        track.material.opacity = 0.07 * far * (1 - open);
        moonName.position.copy(moon.position).addScaledVector(camera.up, -R * MOON.size * (1 - 0.4 * open) * 1.25);
        ray.set(camera.position, v.copy(moon.position).sub(camera.position).normalize()); const mx = (v.copy(moon.position).project(camera).x + 1) / 2 * screen.w; moonName.visible = open > 0.5 && far > 0.6 && !ray.intersectsSphere(earth) && mx > screen.left && mx < screen.right;
      }

      // shooting stars: now and then one crosses the free sky, aslant and downwards
      wait -= dt;
      if (!still && wait < 0) {
        wait = 2.2 + Math.random() * 4.5; const free = streaks.find(f => f.k >= 1);
        if (free) for (let tries = 0; tries < 8; tries++) {
          const x0 = screen.left + Math.random() * (screen.right - screen.left), y0 = screen.top + Math.random() * (screen.low - screen.top) * 0.62;
          if (Math.hypot(x0 - screen.mid.x, y0 - screen.mid.y) < screen.r * 1.25 + 40) continue;      // not over the Earth
          const a = (Math.random() < 0.5 ? 18 + Math.random() * 34 : 128 + Math.random() * 34) * rad, len = 150 + Math.random() * 190, x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
          if (x1 < screen.left || x1 > screen.right || y1 > screen.low - 40 || Math.hypot(x1 - screen.mid.x, y1 - screen.mid.y) < screen.r * 1.1) continue;      // it ends in the free sky too
          free.from = toCamera(look(x0, y0, screen.w, screen.h)).multiplyScalar(FAR * 0.9); free.to = toCamera(look(x1, y1, screen.w, screen.h)).multiplyScalar(FAR * 0.9);
          free.life = 0.55 + Math.random() * 0.5; free.k = 0; free.wide = 2.2 * FAR * 0.9 / screen.px; break;
        }
      }
      for (const f of streaks) {
        f.s.visible = f.k < 1; if (!f.s.visible) continue;
        f.k = Math.min(1, f.k + dt / f.life); const head = 1 - (1 - f.k) ** 2, tail = Math.max(0, head - 0.42);
        const A = w.copy(f.from).lerp(f.to, tail), B = v.copy(f.from).lerp(f.to, head), along = B.clone().sub(A), size = along.length();
        const X = along.normalize(), Z = A.clone().add(B).multiplyScalar(-0.5).normalize(), Y = new THREE.Vector3().crossVectors(Z, X).normalize(); Z.crossVectors(X, Y);
        f.s.matrix.makeBasis(X, Y, Z).scale(v.set(Math.max(size, 0.01), f.wide, 1)).setPosition(A); f.s.matrixWorldNeedsUpdate = true;
        f.s.material.uniforms.uA.value = Math.sin(Math.PI * f.k) ** 0.8;
      }
    },
    pixels(ratio) { points.material.uniforms.uPx.value = ratio; },
  };
}
