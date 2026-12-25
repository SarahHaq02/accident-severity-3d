// The Earth seen from space: NASA pictures of the land, the sea and the city lights, moving clouds, a blue veil of air that thickens towards the edge,
// the sun at its real position for the chosen hour, and the Milky Way, the stars, the Moon and the planets behind it (js/space.js).
import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { calm, ease } from "./geo.js";
import { drawn, flare } from "./assets.js";
import { ARC_COLOR, SEVERITY } from "./config.js";
import { createReal } from "./real.js";
import { createSpace } from "./space.js";

const R = 100, UP = new THREE.Vector3(0, 1, 0), rad = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const HOME = { lat: 33, lng: -90, dist: 88, tilt: 52 }, TICK = 4.2, DROP = 9;      // HOME: the close look at a place; TICK: height of one severity level above the ground; DROP: from far the camera looks this many degrees further south, so the Americas show whole
export const toDir = (lat, lng, out = new THREE.Vector3()) => out.set(Math.cos(lat * rad) * Math.cos(lng * rad), Math.sin(lat * rad), -Math.cos(lat * rad) * Math.sin(lng * rad));

// reads the pictures by longitude and latitude: a sharp one for North America, a small one for the rest. The road scene uses this too.
// gX and gY tell how fast longitude and latitude change from pixel to pixel; with them only the needed picture is read, which keeps small graphics chips fast
export const PICTURES = `
  uniform sampler2D tNight, tDay, tCloud, tNightW, tDayW, tCloudW, tGlow, tRelief, tSeason; uniform float uTime, uFlash, uData; uniform vec4 uWx, uKind; uniform vec3 uSeason; vec2 gX, gY;
  void measure(vec2 ll){ gX = dFdx(ll); gY = dFdy(ll); if (abs(gX.x) + abs(gY.x) > 90.) { gX = vec2(.2, 0.); gY = vec2(0., .2); } }
  vec2 whole(vec2 ll){ return vec2(fract((ll.x + 180.) / 360.), (ll.y + 90.) / 180.); }
  float inside(vec2 uv){ vec2 e = smoothstep(0., .07, uv) * smoothstep(0., .07, 1. - uv); return e.x * e.y; }
  vec3 read(sampler2D near, sampler2D far, vec2 ll, vec2 from, vec2 size){
    vec2 uv = (ll - from) / size; float k = inside(uv); vec3 c = vec3(0.);
    if (k > .001) c = textureGrad(near, uv, gX / size, gY / size).rgb * k;
    if (k < .999) c += textureGrad(far, whole(ll), gX / vec2(360., 180.), gY / vec2(360., 180.)).rgb * (1. - k);
    return c;
  }
  vec3 dayAt(vec2 ll){ return read(tDay, tDayW, ll, vec2(-140., 8.), vec2(90., 54.)); }
  float cloudAt(vec2 ll){
    vec2 m = ll + vec2(uTime * .035, 0.); float c = smoothstep(.1, .92, read(tCloud, tCloudW, m, vec2(-155., 5.), vec2(120., 70.)).r);
    float d = length((ll - uWx.xy) * vec2(cos(radians(uWx.y)), 1.)); if (d > uWx.w * 1.6) return c;                                        // the chosen weather around the chosen place
    if (uKind.z > 0.) { float a = uKind.z * (2.4 * exp(-d / (uWx.w * .5)) + uTime * .06), q = cos(radians(uWx.y)); vec2 o = (ll - uWx.xy) * vec2(q, 1.); o = mat2(cos(a), sin(a), -sin(a), cos(a)) * o; m = uWx.xy + o / vec2(q, 1.) + vec2(uTime * .035, 0.); }      // a storm turns around its middle
    float n = textureGrad(tCloud, m * vec2(.034, .05) + .37, gX * .034, gY * .05).r * .6 + textureGrad(tCloud, m * vec2(.085, .12), gX * .085, gY * .12).r * .4, near = smoothstep(uWx.w, uWx.w * .25, d + (n - .35) * uWx.w * .9);
    return uWx.z < 0. ? c * (1. + uWx.z * near) : max(c, near * uWx.z * (.55 + .6 * n));
  }
  // city lights as astronauts see them: every small town a sharp golden point, only the middle of big cities so bright that it glows.
  // From far away many towns fall into one pixel and their light is averaged, so faint light is then lifted a little
  vec3 lights(vec2 ll){
    float x = dot(read(tNight, tNightW, ll, vec2(-140., 8.), vec2(90., 54.)), vec3(.4, .4, .2)), l = smoothstep(.062, .9, x);
    float far = smoothstep(.03, .3, length(gX)); l = pow(l, mix(1.08, .74, far));
    return mix(vec3(1., .54, .2), vec3(1., .9, .74), smoothstep(.22, .8, l)) * (l * .42 + l * l * l * 1.15) * (1. + .6 * far);      // small and gold at the edge, warm white in the middle
  }
  vec3 cityGlow(vec2 ll){ return textureLod(tGlow, whole(ll), 0.).rgb; }
  // NASA MODIS: snow cover and resting plants of North America for every month (x: snow, y: how far the plants are from their greenest month)
  vec2 seasonAt(vec2 ll){
    vec2 uv = (ll - vec2(-170., 5.)) / vec2(130., 75.); float k = inside(uv); if (k < .001) return vec2(0.);
    uv = clamp(uv, vec2(1.5 / 390., 1.5 / 225.), 1. - vec2(1.5 / 390., 1.5 / 225.));
    vec2 a = vec2(mod(uSeason.x, 4.), floor(uSeason.x / 4.)), b = vec2(mod(uSeason.y, 4.), floor(uSeason.y / 4.));
    return mix(textureLod(tSeason, vec2(a.x + uv.x, 2. - a.y + uv.y) / vec2(4., 3.), 0.).rg, textureLod(tSeason, vec2(b.x + uv.x, 2. - b.y + uv.y) / vec2(4., 3.), 0.).rg, uSeason.z) * k;
  }
  // the ground in daylight: the NASA picture with the snow and the resting plants of the chosen month, and fresh snow or wet roads at the chosen place
  float gSea, gSnow, gWet;
  vec3 groundAt(vec2 ll){
    vec3 land = dayAt(ll); gSea = 1. - smoothstep(.006, .03, max(land.r, land.g));
    vec2 uv = (ll - vec2(-140., 8.)) / vec2(90., 54.); float k = inside(uv);
    if (k > .001) gSea = mix(gSea, textureGrad(tRelief, uv, gX / vec2(90., 54.), gY / vec2(90., 54.)).g, k);        // NASA land and water mask: coasts and lakes
    vec2 s = seasonAt(ll) * (1. - gSea); float g = dot(land, vec3(.3, .59, .11));
    land = mix(land, vec3(g) * vec3(1.16, 1., .76), s.y * .7);
    float d = length((ll - uWx.xy) * vec2(cos(radians(uWx.y)), 1.)), here = smoothstep(uWx.w * 1.05, uWx.w * .3, d + (textureGrad(tCloud, ll * vec2(.09, .13), gX * .09, gY * .13).r - .4) * uWx.w * .6) * (1. - gSea);
    gSnow = smoothstep(.12, .8, max(s.x, uKind.x * here)); gWet = uKind.y * here * (1. - gSnow);
    land = mix(land, vec3(.8, .84, .9) * (.88 + .3 * g), gSnow * .92) * (1. - .3 * gWet);
    return land;
  }`;

const EARTH = {
  vertexShader: "varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }",
  fragmentShader: PICTURES + `uniform vec3 uSun; varying vec3 vP;
    void main(){
      vec3 n = normalize(vP), V = normalize(cameraPosition - vP), S = uSun; float s = dot(n, S), face = max(dot(n, V), 0.);
      vec2 ll = degrees(vec2(atan(-n.z, n.x), asin(clamp(n.y, -1., 1.))));
      measure(ll); vec3 land = groundAt(ll); float sea = gSea;
      float day = smoothstep(-.05, .2, s), dusk = exp(-pow((s - .01) / .065, 2.)); vec3 sunlight = mix(vec3(1., .5, .26), vec3(1., .96, .9), smoothstep(-.02, .2, s));      // a narrow warm band where the sun sets, soft on both sides
      vec3 city = cityGlow(ll), east = normalize(vec3(n.z, 0., -n.x)), north = cross(n, east);
      // hills and mountains: NASA SRTM heights, lit from the side of the real sun (eight times higher than real, or they would not show from space)
      vec2 uv = (ll - vec2(-140., 8.)) / vec2(90., 54.); float kr = inside(uv), lamb = s;
      if (kr > .001 && sea < .99) {
        vec2 st = max(vec2(1. / 1080., 1. / 648.), (abs(gX) + abs(gY)) / vec2(90., 54.)), dx = gX / vec2(90., 54.), dy = gY / vec2(90., 54.);
        float hx = textureGrad(tRelief, uv + vec2(st.x, 0.), dx, dy).r - textureGrad(tRelief, uv - vec2(st.x, 0.), dx, dy).r, hy = textureGrad(tRelief, uv + vec2(0., st.y), dx, dy).r - textureGrad(tRelief, uv - vec2(0., st.y), dx, dy).r;
        vec2 slope = vec2(hx / (st.x * 90. * cos(radians(ll.y))), hy / (st.y * 54.)) * 4.5 / 222. * 8.;
        lamb = dot(normalize(n - (east * slope.x + north * slope.y) * kr * (1. - sea)), S);
      }
      // the sea: small waves catch the sun, the coast is shallow and greener, and the water mirrors the sky at a flat angle
      vec3 nw = n; float fine = smoothstep(.1, .012, length(gX));
      if (sea > .01 && fine > 0.) { vec2 q = ll * vec2(14., 18.) + uTime * vec2(.09, .05); nw = normalize(n + (east * (sin(q.x + 1.7 * sin(q.y * .7)) + .5 * sin(q.y * 2.3 - q.x * .9)) + north * (sin(q.y * 1.3 + 1.3 * sin(q.x * .8)) + .5 * sin(q.x * 2.1 + q.y))) * .035 * fine); }
      float shallow = kr > .001 ? (1. - textureLod(tRelief, uv, 3.2).g) * kr : 0., fres = pow(1. - face, 5.);
      vec3 water = max(vec3(.0035, .013, .042), land * 1.15) + vec3(.003, .016, .016) * shallow + vec3(.05, .11, .24) * fres * .5;      // NASA Blue Marble holds the colour of the sea: deep navy, turquoise over banks and reefs
      float glint = pow(max(dot(reflect(-S, nw), V), 0.), 40.) * .45 + pow(max(dot(reflect(-S, n), V), 0.), 7.) * .1;      // a soft sun glint
      // ground: moonlight (brighter on snow) and city lights at night, sunlight and a shining sea by day
      vec3 dark = vec3(.001, .0022, .0055) + land * vec3(.018, .028, .06) + vec3(.016, .024, .05) * gSnow + (lights(ll) * (1. - day) + city * vec3(1., .66, .36) * .035) * (1. - .8 * uData);      // nearly black blue
      vec3 soil = mix(vec3(dot(land, vec3(.3, .59, .11))), land, .86);
      vec3 lit = mix(soil * 1.75 * max(lamb, 0.) * (1. + .5 * gWet * pow(max(dot(reflect(-S, n), V), 0.), 20.)), water * max(s, 0.), sea) * sunlight * 1.55 + sea * glint * sunlight * (.45 + .4 * fres);
      lit += land * vec3(1., .32, .1) * dusk * .14 * (1. - sea);
      vec3 c = mix(dark, lit * (1. - .45 * uData), day);
      // clouds: a little above the ground, lit from the side of the sun, and glowing over big cities
      vec3 up = normalize(n + V * .009 / max(face, .22)); vec2 lc = degrees(vec2(atan(-up.z, up.x), asin(clamp(up.y, -1., 1.))));
      vec2 to = vec2(dot(S, east), dot(S, north)); to = to / max(length(to), .001) * vec2(1. / max(.3, cos(radians(ll.y))), 1.);
      float k = cloudAt(lc), relief = (k - cloudAt(lc + to * .7)) * .8;
      vec3 moon = vec3(.02, .034, .07) * (.66 + 1.5 * relief) + city * vec3(1., .62, .3) * .32;
      vec3 sunny = sunlight * (max(s + .1, 0.) * 1.7 * (.76 + 1.5 * relief)) + vec3(1., .42, .3) * dusk * .12 * (.6 + 2. * relief);      // clear white clouds by day
      if (day > .01) c *= 1. - .5 * day * cloudAt(ll + to * .3);
      c = mix(c, mix(moon, sunny, smoothstep(-.16, .1, s)), k * .94);
      c += vec3(.75, .85, 1.) * uFlash * k * smoothstep(uWx.w, 0., length((ll - uWx.xy) * vec2(.75, 1.)));
      // air between the camera and the ground: a thin blue veil over the middle of the Earth that grows towards its edge and hides the ground there, as in NASA pictures
      float path = 1. - exp(-.055 / max(face, .03)), bright = smoothstep(-.2, .3, s), edge = pow(1. - face, 3.1);
      c = c * (1. - path * .5) + (vec3(.12, .3, .8) * .45 * bright + vec3(.001, .0025, .007) * (1. - bright)) * path;
      c += vec3(.012, .036, .12) * bright * (.35 + .65 * sea) * (1. - .7 * k);      // sunlit air over the sea gives the deep blue of NASA's whole-Earth photos
      c += vec3(1., .38, .16) * dusk * pow(max(dot(-V, S), 0.), 5.) * (edge * 1.3 + .03);
      gl_FragColor = vec4(c, 1.);
    }` };

// the air seen from the side: a thin bright line along the sunlit edge, orange where the sun rises or sets, and on the night side only the faint green glow of the high air
const AIR = {
  vertexShader: EARTH.vertexShader,
  fragmentShader: `uniform vec3 uSun; varying vec3 vP;
    void main(){
      vec3 D = normalize(vP - cameraPosition), Q = cameraPosition + D * max(0., -dot(cameraPosition, D)); float b = length(Q), h = max(0., b / ${R}. - 1.), s = dot(Q / b, uSun), to = max(dot(D, uSun), 0.);
      float lit = smoothstep(-.12, .14, s), core = exp(-h * 330.), haze = exp(-h * 95.);
      vec3 c = (vec3(.36, .6, 1.) * core * 1.25 + vec3(.1, .26, .8) * haze * .22) * lit;      // thin and bright on the day side
      c += vec3(1., .42, .14) * core * exp(-pow((s + .03) / .09, 2.)) * (.22 + 2.2 * pow(to, 8.)) + vec3(1., .55, .25) * haze * pow(to, 30.) * .9;
      c += vec3(.2, .46, .26) * exp(-pow((h - .0145) / .0045, 2.)) * (1. - lit) * .018;      // almost nothing on the night side
      gl_FragColor = vec4(c * smoothstep(.058, .03, h), 1.);
    }` };

// sun seen through a camera: a hot middle, a wide halo and thin rays
const rays = drawn(512, (x, s) => {
  const m = s / 2, g = x.createRadialGradient(m, m, 0, m, m, m);
  for (const [at, a] of [[0, 1], [0.03, 0.95], [0.06, 0.42], [0.13, 0.16], [0.3, 0.05], [0.6, 0.012], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = g; x.fillRect(0, 0, s, s); x.globalCompositeOperation = "lighter"; x.translate(m, m);
  for (let i = 0; i < 14; i++) {
    x.rotate(Math.PI * 2 / 14 + (i % 3 - 1) * 0.05); const long = m * (i % 2 ? 0.94 : 0.55), r = x.createLinearGradient(0, 0, long, 0);
    r.addColorStop(0, "rgba(255,255,255,.5)"); r.addColorStop(0.3, "rgba(255,255,255,.1)"); r.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = r; x.beginPath(); x.moveTo(0, -2.6); x.lineTo(long, 0); x.lineTo(0, 2.6); x.fill();
  }
});

const boxes = new WeakMap(), boxOf = ring => { let b = boxes.get(ring); if (!b) { const x = ring.map(p => p[0]), y = ring.map(p => p[1]); boxes.set(ring, b = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]); } return b; };
const inRing = (ring, x, y) => { const q = boxOf(ring); if (x < q[0] || y < q[1] || x > q[2] || y > q[3]) return false; let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) hit = !hit; } return hit; };

export function createGlobe(box, { states, real, assets, onPick, onHover }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 0.5, 2200), el = document.createElement("div");
  scene.background = new THREE.Color("#02040b");
  const labels = new CSS2DRenderer({ element: el }); el.className = "labels space"; box.append(el);
  const S = new THREE.Vector3(1, 0, 0), wx = new THREE.Vector4(-74, 40.7, 0, 7);
  const shared = { ...Object.fromEntries(Object.entries({ tNight: "us_night", tDay: "us_day", tCloud: "us_clouds", tNightW: "world_night", tDayW: "world_day", tCloudW: "world_clouds", tGlow: "world_glow", tRelief: "us_relief", tSeason: "seasons" }).map(([k, n]) => [k, { value: assets.earth[n] }])),
    uTime: { value: 0 }, uFlash: { value: 0 }, uWx: { value: wx }, uSun: { value: S }, uKind: { value: new THREE.Vector4() }, uSeason: { value: new THREE.Vector3(5, 5, 1) }, uData: { value: 0 } };      // uData: the real accidents are shown, so the city lights step back

  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 192, 128), new THREE.ShaderMaterial({ ...EARTH, uniforms: shared }));
  const air = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 128, 96), new THREE.ShaderMaterial({ ...AIR, uniforms: shared, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(ball, air);

  // the Milky Way, the real stars, the Moon and the planets (js/space.js)
  const v = new THREE.Vector3(), w = new THREE.Vector3(), space = createSpace(assets.space, scene.background, R); scene.add(space.group, space.world);

  const glow = (map, color, w, h = w) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.set(w, h, 1); s.userData.color = new THREE.Color(color); scene.add(s); return s; };
  const sun = [glow(rays, "#fff3e2", 560), glow(flare, "#ff9a58", 900), glow(flare, "#ffb27e", 1700, 34)];

  // thin state borders; the state under the mouse is brighter
  const outline = list => { const p = []; for (const s of list) for (const ring of s.rings) ring.forEach(([lng, lat], i) => { const [l2, a2] = ring[(i + 1) % ring.length]; for (const q of [toDir(lat, lng, v), toDir(a2, l2, w)]) p.push(q.x * R * 1.0012, q.y * R * 1.0012, q.z * R * 1.0012); }); return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); };
  const line = (geo, color, opacity) => { const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); scene.add(l); return l; };
  const borders = line(outline(states), "#8db8ff", 0.09), shapes = Object.fromEntries(states.map(s => [s.name, null])), over = line(new THREE.BufferGeometry(), "#dcebff", 0.75); over.visible = false;
  const stateAt = (lat, lng) => states.find(s => s.rings.some(r => inRing(r, lng, lat)))?.name || null;
  const mark = name => { if (over.userData.name === name) return; over.userData.name = name; over.visible = !!name; if (name) over.geometry = shapes[name] ||= outline(states.filter(s => s.name === name)); };

  // real accidents of the data set, each one lit at its own time of day (js/real.js)
  const dots = real ? createReal(real, R, toDir) : null, clock = { hour: 1.5, zone: 0, still: true, on: 0 }; if (dots) scene.add(dots.points);
  const tint = new THREE.Color();

  // the chosen place, and one beam of light per model above it: the higher the beam, the higher the average severity (1 to 4 on the scale between them)
  const tag = (html, cls, x = 0.5, y = 0.5) => { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; const o = new CSS2DObject(d); o.center.set(x, y); scene.add(o); return o; };
  const dot = tag("<i></i>", "pin"), name = tag("", "place", 0, 0.5), spot = { lat: 0, lng: 0, on: false };
  const scale = line(new THREE.BufferGeometry(), "#cfe0ff", 0.5); scale.visible = false;
  const ticks = [1, 2, 3, 4].map(n => tag(n, "tick")); ticks.forEach(t => { t.visible = false; });
  const both = { element: document.createElement("div"), userData: {} }; both.element.className = "both"; both.element.hidden = true;      // under the name of the place: do the two models give the same severity?
  const beams = Object.fromEntries(["a", "b"].map(id => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(ARC_COLOR[id]) }, uDraw: { value: 0 }, uTime: shared.uTime, uLen: { value: 1 }, uDash: { value: id === "b" ? TICK / 4 : 0 } },
      vertexShader: "varying float y; varying vec3 n, e; void main(){ y = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -p.xyz; gl_Position = projectionMatrix * p; }",
      fragmentShader: `uniform vec3 uColor; uniform float uDraw, uTime, uLen, uDash; varying float y; varying vec3 n, e;
        void main(){
          if (y > uDraw || (uDash > 0. && fract(y * uLen / uDash) > .64)) discard;                  // Model B is drawn in pieces, Model A in one line
          float side = smoothstep(0., .85, abs(dot(normalize(n), normalize(e)))), run = exp(-pow((fract(uTime * .2) * 1.4 - .2 - y) * 8., 2.));      // soft edges, and light running upwards
          gl_FragColor = vec4(uColor * (1.15 + 1.5 * run + 1.6 * smoothstep(uDraw - .05, uDraw, y)) * (.75 + .5 * side), side * (.5 + .5 * smoothstep(0., .3, y)));
        }` }));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(ARC_COLOR[id]).multiplyScalar(2.2) }));
    for (const o of [m, cap]) { o.visible = false; o.renderOrder = 4; o.frustumCulled = false; scene.add(o); }
    const chip = tag("", `chip ${id}`, id === "a" ? 1 : 0, 0.5); chip.visible = false; return [id, { m, cap, chip, side: id === "a" ? -1 : 1, height: 0, draw: 0 }];
  }));
  // a soft wave on the ground around the place, like a signal
  // it turns red while the two models disagree
  const ping = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uSplit: { value: 0 } },
    vertexShader: "varying vec2 p; void main(){ p = position.xz / 4.2; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "uniform float uTime, uSplit; varying vec2 p; void main(){ float r = length(p), a = 0.; for (int i = 0; i < 2; i++) { float w = fract(uTime * .42 + float(i) * .5); a += smoothstep(.07 + .03 * uSplit, 0., abs(r - w)) * (1. - w); } a += smoothstep(.16, 0., r) * .5; gl_FragColor = vec4(mix(vec3(.62, .82, 1.), vec3(1., .26, .22), uSplit) * a * (.9 + .5 * uSplit), 1.); }" }));
  ping.renderOrder = 3; ping.frustumCulled = false; ping.visible = false; scene.add(ping);
  const parts = () => [scale, ping, ...ticks, ...Object.values(beams).flatMap(h => [h.m, h.cap, h.chip])];
  const U = new THREE.Vector3(), E = new THREE.Vector3(), ruler = [];
  function place() {                                       // keeps the beams and the scale the same size on the screen while the camera moves
    toDir(spot.lat, spot.lng, U); E.set(U.z, 0, -U.x).normalize(); const k = clamp(g.dist / fit(), 0.3, 2.2 + out(g.dist)) * (size.w < size.h ? 1.25 : 1), gap = 1.15 * k, wide = 0.32 * k, at = (h, x) => U.clone().multiplyScalar(R + h).addScaledVector(E, x);
    for (const h of Object.values(beams)) {
      const top = h.height * k * ease(h.draw), foot = at(0.05, h.side * gap);
      h.m.position.copy(foot); h.m.quaternion.setFromUnitVectors(UP, U); h.m.scale.set(wide, Math.max(top, 0.001), wide); h.m.material.uniforms.uLen.value = Math.max(top, 0.001);
      h.cap.position.copy(at(top + 0.05, h.side * gap)); h.cap.scale.setScalar(wide * 1.45); h.chip.position.copy(at(top + 0.05, h.side * gap * 2.1));
    }
    ruler.length = 0; ticks.forEach((t, i) => { const y = (i + 1) * TICK * k; t.position.copy(at(y, 0)); ruler.push(at(y, -gap * 0.72), at(y, -gap * 0.38), at(y, gap * 0.38), at(y, gap * 0.72)); });
    scale.geometry.setFromPoints(ruler);
    ping.position.copy(at(0.08, 0)); ping.quaternion.setFromUnitVectors(UP, U); ping.scale.setScalar(k);
  }

  // ---------- camera: always looks north; drag turns the Earth, the wheel changes the height ----------
  // two looks: the whole Earth hanging in space (far, the start), and the close look at a place (zoom in); the wheel and the buttons move smoothly between them
  const g = { ...HOME, vLat: 0, vLng: 0, goal: null, fly: null, sway: 0, warp: 0, active: true, touched: false, near: false }, F = new THREE.Vector3(), N = new THREE.Vector3(), size = { w: 1, h: 1, whole: 0, lift: 0 };
  const fit = () => HOME.dist * clamp(1.5 / (size.w / size.h), 1, 1.9);                            // the close look: narrow screens look from farther away
  const whole = () => size.whole || fit() * 5;                                                      // far enough to see the whole Earth, set by the size of the screen
  const out = dist => { const k = clamp((dist - fit()) / Math.max(1, whole() - fit()), 0, 1); return k * k * (3 - 2 * k); };      // 0: the close look, 1: the whole Earth
  function aim() {
    const sway = calm ? 0 : Math.sin(g.sway * 0.13) * 0.9; toDir(g.lat, g.lng + sway, F); N.set(0, 1, 0).addScaledVector(F, -F.y).normalize();
    camera.position.copy(F).multiplyScalar(R + g.dist * Math.cos(g.tilt * rad)).addScaledVector(N, -g.dist * Math.sin(g.tilt * rad)); camera.up.copy(N); camera.lookAt(F.multiplyScalar(R));
    camera.rotateX(-size.lift * out(g.dist)); camera.updateMatrixWorld();      // from far, look down a little, so the Earth sits in the middle of the free space
  }
  const tiltFor = dist => dist <= fit() ? clamp(30 + (dist - 30) * 0.4, 26, HOME.tilt) : HOME.tilt * (1 - out(dist));      // far away, the camera looks straight at the Earth, which then shows whole
  const move = (to, seconds, curve = ease) => new Promise(done => { if (g.fly) g.fly.done(); g.vLat = g.vLng = 0; g.fly = { k: 0, seconds: calm ? 0.01 : seconds, curve, from: { lat: g.lat, lng: g.lng, dist: g.dist, tilt: g.tilt, warp: g.warp }, to: { warp: 0, ...to }, done }; });
  const view = (far = !g.near) => { const lat = clamp(HOME.lat + (spot.lat - 38) * 0.5, 20, 46), lng = HOME.lng + (spot.lng + 90) * (size.w < size.h ? 0.95 : 0.62); return far ? { lat: lat - DROP, lng, dist: whole(), tilt: 0 } : { lat, lng, dist: fit(), tilt: HOME.tilt }; };

  const canvas = box.querySelector("canvas"), ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), sphere = new THREE.Sphere(new THREE.Vector3(), R), touch = new Map(); let pressed = null, apart = 0;
  const under = e => { const r = canvas.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(mouse, camera); const p = ray.ray.intersectSphere(sphere, v); if (!p) return null; p.normalize(); return { lat: Math.asin(p.y) / rad, lng: Math.atan2(-p.z, p.x) / rad }; };
  const zoom = f => { g.fly?.done(); g.fly = null; g.goal = clamp((g.goal ?? g.dist) * f, 26, whole() * 1.25); g.near = g.goal < (fit() + whole()) / 2; };
  canvas.addEventListener("pointerdown", e => { if (!g.active) return; touch.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); pressed = touch.size === 1 ? { x: e.clientX, y: e.clientY, moved: false } : null; apart = 0; if (g.fly) { g.fly.done(); g.fly = null; } g.touched = true; });
  canvas.addEventListener("pointermove", e => {
    if (!g.active) return;
    if (!touch.has(e.pointerId)) { const p = e.pointerType === "mouse" && under(e), s = p && stateAt(p.lat, p.lng); mark(s); canvas.style.cursor = s ? "pointer" : "grab"; return onHover(s ? { ...p, state: s, x: e.clientX, y: e.clientY } : null); }
    const [x, y] = touch.get(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); onHover(null);
    if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) zoom(apart / d); apart = d; return; }
    if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 5) { pressed.moved = true; mark(null); canvas.style.cursor = "grabbing"; }
    if (pressed?.moved) { const k = g.dist * Math.tan(18 * rad) * 2 / size.h / R / rad; g.vLng = -(e.clientX - x) * k / Math.cos(g.lat * rad); g.vLat = (e.clientY - y) * k * 1.25; g.lng += g.vLng; g.lat = clamp(g.lat + g.vLat, 4, 58); }
  });
  const release = e => { const click = pressed && !pressed.moved && touch.size === 1 && e.type === "pointerup"; touch.delete(e.pointerId); pressed = null; canvas.style.cursor = "grab"; if (!click || !g.active) return; const p = under(e); if (p) onPick({ ...p, state: stateAt(p.lat, p.lng) }); };
  canvas.addEventListener("pointerup", release); canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => { if (g.active) { mark(null); onHover(null); } });
  canvas.addEventListener("wheel", e => { if (!g.active) return; e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -240, 240) * 0.0011)); }, { passive: false });

  let last = null, split = 0, storm = false, flash = 3;
  const AGREE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>', DIFFER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 20h18.4L12 4Z"/><path d="M12 10v4.5M12 17.5h.01"/></svg>';
  const write = (o, html) => { if (o.userData.html !== html) { o.userData.html = html; o.element.innerHTML = html; } };      // the time-lapse calls this every frame
  return {
    scene, camera, labels, shared, stateAt, state: g, element: el,
    resize(w, h, { low, shift, side = 0, right = 0 }) {      // shift: moves the middle of the picture to the right (or left) of the free space between the panels; side, right: widths of the panels
      size.w = w; size.h = h; labels.setSize(w, h); const W = w + 2 * Math.abs(shift), H = h + low;
      camera.aspect = W / H; camera.setViewOffset(W, H, shift < 0 ? -2 * shift : 0, low * 0.55, w, h);
      // the whole Earth: about 3/5 of the free height across (on a phone, 3/4), and never wider than 9/10 of the free width
      const phone = w < 861, top = phone ? 60 : 76, bottom = h - (phone ? low : 48), f = H / (2 * Math.tan(18 * rad)), r = Math.min((bottom - top) * (phone ? 0.37 : 0.3), Math.max(120, w - side - right - (phone ? 0 : 72)) * 0.45);
      size.whole = R / Math.sin(Math.atan(r / f)) - R; size.lift = Math.atan((H / 2 - low * 0.55 - (top + bottom) / 2) / f);
      if (!g.touched && !g.fly) Object.assign(g, view()); aim();
      space.layout(camera, { w, h, side, right, top, low, dist: fit(), tilt: HOME.tilt, phone, ball: r / f, lift: size.lift });
    },
    setActive(on) { g.active = on; el.style.visibility = on ? "" : "hidden"; if (!on) { mark(null); touch.clear(); pressed = null; canvas.style.cursor = ""; } },
    setPlace(lat, lng, state, code, fly = true) {
      Object.assign(spot, { lat, lng, on: true }); toDir(lat, lng, v); dot.position.copy(v).multiplyScalar(R * 1.002); name.position.copy(dot.position); wx.x = lng; wx.y = lat;
      name.element.innerHTML = `<b>${code}</b><span>${state}</span>`; name.element.append(both.element); this.clear(); if (dots) clock.zone = dots.zoneAt(lat, lng);
      if (fly) move(view(), 1.25); else Object.assign(g, view());
    },
    setSun(hour, month, lng) {                            // where the sun really stands at this local time, and the snow and plants of this month
      const down = 23.44 * Math.sin(2 * Math.PI * (284 + month * 30.4 - 15) / 365); toDir(down, lng - 15 * (hour - 12), S);
      const m = (month - 1) % 12, k = shared.uSeason.value; if (m !== k.y) { k.x = k.z > 0.5 ? k.y : k.x; k.y = m; k.z = 0; }
    },
    setWeather(weather) { const [amount, wide] = { clear: [-0.85, 9], cloudy: [0.72, 7], rain: [0.86, 7.5], storm: [1, 8], snow: [0.82, 7.5], fog: [0.62, 5.5] }[weather]; wx.z = amount; wx.w = wide; storm = weather === "storm"; shared.uKind.value.set(weather === "snow" ? 1 : 0, ["rain", "storm"].includes(weather) ? 1 : 0, storm ? 1 : 0, 0); },
    showAnswers(a, b, { grow = true } = {}) {                // grow: false moves beams that are already shown, without drawing them again
      const again = !grow && last; last = { a, b }; split = a.severity !== b.severity ? 1 : 0;
      if (!again) { parts().forEach(o => { o.visible = true; }); both.element.hidden = false; }
      for (const [id, r] of [["a", a], ["b", b]]) {
        const h = beams[id]; h.height = r.expected_severity * TICK; write(h.chip, `Model ${id.toUpperCase()}<b>${r.expected_severity.toFixed(2)}</b>`);
        if (!again) { h.draw = calm ? 1 : 0; h.chip.element.classList.remove("on"); }
      }
      write(both, split ? `<b>${DIFFER}Models disagree</b><span>A says ${a.severity}, B says ${b.severity}</span>` : `<b>${AGREE}Both say ${a.severity}</b><span>${SEVERITY[a.severity - 1].name}</span>`);
      both.element.classList.toggle("split", !!split); if (!again) both.element.classList.remove("on");
      place();
    },
    clear() { last = null; parts().forEach(o => { o.visible = false; }); both.element.hidden = true; both.element.classList.remove("on"); },
    move, view, zoom, home: () => { g.near = false; return move(view(true), 1.1); },
    // the real accidents: on or off, one year or all, and the clock that lights them (still: the chosen hour plays again and again)
    accidents(on) { clock.on = on && dots ? 1 : 0; }, accidentYear(y) { if (dots) dots.uniforms.uYear.value = y; },
    setClock(hour, still) { clock.hour = hour; clock.still = still; },
    countAccidents(hour, year) { return dots ? dots.count(((hour + clock.zone) % 24 + 24) % 24, year) : null; },
    pixels(px) { if (dots) dots.uniforms.uPx.value = px * 0.12; space.pixels(px * 2 * Math.tan(18 * rad) / size.h); },
    frame(dt, t) {
      g.sway += dt; shared.uTime.value = calm ? 0 : t;
      if (g.fly) { const f = g.fly; f.k = Math.min(1, f.k + dt / f.seconds); const e = f.curve(f.k); for (const k in f.to) g[k] = f.from[k] + (f.to[k] - f.from[k]) * e; g.goal = null; if (f.k === 1) { g.fly = null; f.done(); } }
      else {
        if (g.goal !== null) { const was = out(g.dist); g.dist += (g.goal - g.dist) * Math.min(1, dt * 7); g.tilt = tiltFor(g.dist); g.lat = clamp(g.lat - DROP * (out(g.dist) - was), 4, 58); if (Math.abs(g.goal - g.dist) < 0.05) g.goal = null; }
        if (!touch.size) { g.lng += g.vLng; g.lat = clamp(g.lat + g.vLat, 4, 58); const slow = Math.exp(-dt * 4.2); g.vLng *= slow; g.vLat *= slow; }
      }
      aim(); space.frame(camera, S, sphere, { far: clamp((out(g.dist) - 0.3) / 0.55, 0, 1), t, dt, still: calm }); el.classList.toggle("away", g.warp > 0.12);
      // sun: fades out when it goes behind the Earth, and turns orange close to the edge
      const far = camera.position.length(), beside = Math.acos(clamp(camera.position.dot(S) / far, -1, 1)) / rad, above = 180 - Math.asin(R / far) / rad - beside, seen = clamp((above + 1.6) / 2.8, 0, 1);
      sun.forEach((s, i) => { s.position.copy(camera.position).addScaledVector(S, 1400); s.material.opacity = seen * [1, 0.34, 0.3][i]; s.visible = seen > 0.01; s.material.color.copy(s.userData.color).lerp(tint.set("#ff8a4a"), clamp(1 - above / 9, 0, 1) * 0.45); });
      flash -= dt; if (storm && !calm && flash < 0) flash = 1.6 + Math.random() * 4; const f = storm && flash < 0.42 && flash > 0 ? Math.abs(Math.sin(flash * 38)) * flash * 3.2 : 0; shared.uFlash.value = f;
      shared.uSeason.value.z = Math.min(1, shared.uSeason.value.z + dt / 0.8);
      if (dots) { const u = dots.uniforms, e = clock.hour + clock.zone; u.uOn.value += (clock.on - u.uOn.value) * Math.min(1, dt * 4); dots.points.visible = u.uOn.value > 0.01; shared.uData.value = u.uOn.value; u.uStill.value = clock.still ? 1 : 0; u.uFrom.value = e; u.uNow.value = clock.still ? e + (calm ? 0.999 : (t / 6) % 1) : e; }
      if (last) { for (const h of Object.values(beams)) { h.draw = Math.min(1, h.draw + dt / 1.2); h.m.material.uniforms.uDraw.value = 1; if (h.draw > 0.8) h.chip.element.classList.add("on"); } if (beams.a.draw > 0.8) both.element.classList.add("on"); place(); }
      const u = ping.material.uniforms.uSplit; u.value += ((last ? split : 0) - u.value) * Math.min(1, dt * 5);
      toDir(spot.lat, spot.lng, v); const front = v.dot(w.copy(camera.position).normalize()) > R / far; dot.visible = name.visible = spot.on && front; if (last) for (const o of [...ticks, beams.a.chip, beams.b.chip]) o.visible = front;      // hidden when the place is behind the edge
      return f;
    },
  };
}
