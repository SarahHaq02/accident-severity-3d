// Real accidents from the data set on the globe: a random sample of 90,000 of the 7.7 million, each one lit at its own time of day.
// Every accident keeps its place, its local time, its year and its severity (made by src/make_globe_data.py).
import * as THREE from "three";
import { SEVERITY } from "./config.js";

export async function loadReal() {
  const get = (name, how) => fetch(`data/${name}`).then(r => { if (!r.ok) throw new Error(`data/${name} is missing`); return r[how](); });
  const [info, buf] = await Promise.all([get("accidents.json", "json"), get("accidents.bin", "arrayBuffer")]), n = info.sample;
  return { info, n, lat: new Uint16Array(buf, 0, n), lng: new Uint16Array(buf, 2 * n, n), bits: new Uint16Array(buf, 4 * n, n), time: new Uint8Array(buf, 6 * n, n) };
}

// Times are kept as Eastern time, so one clock lights the whole country at once: when it is 5 pm in New York it is 2 pm in Los Angeles.
// The four US time zones keep the same distance from each other all year, also with summer time.
export function createReal(data, R, toDir) {
  const { n, info } = data, pos = new Float32Array(n * 3), att = new Float32Array(n * 4), east = new Float32Array(n), year = new Uint8Array(n), zone = new Uint8Array(n), v = new THREE.Vector3();
  const lat = i => info.lat[0] + data.lat[i] / 65535 * (info.lat[1] - info.lat[0]), lng = i => info.lng[0] + data.lng[i] / 65535 * (info.lng[1] - info.lng[0]);
  for (let i = 0; i < n; i++) {
    const b = data.bits[i]; year[i] = b & 7; zone[i] = b >> 5 & 3;
    east[i] = (data.time[i] / 10 + ((i * 0.618034) % 1) * 0.1 + zone[i]) % 24;      // the file keeps the time in steps of six minutes: spread them inside the step
    toDir(lat(i), lng(i), v).multiplyScalar(R * 1.0016); pos.set([v.x, v.y, v.z], i * 3); att.set([east[i], (b >> 3 & 3) + 1, year[i], 0], i * 4);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("aInfo", new THREE.BufferAttribute(att, 4));
  const u = { uNow: { value: 0 }, uFrom: { value: 0 }, uStill: { value: 1 }, uYear: { value: -1 }, uOn: { value: 0 }, uPx: { value: 900 }, uSev: { value: SEVERITY.map(s => new THREE.Color(s.color)) } };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aInfo; uniform float uNow, uFrom, uStill, uYear, uOn, uPx; uniform vec3 uSev[4]; varying vec3 vC; varying float vA, vF, vCore, vEdge;
      void main(){
        vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p;
        float keep = uYear < 0. || abs(aInfo.z - uYear) < .5 ? uOn : 0.;
        float since = mod(uNow - aInfo.x, 24.), inHour = step(mod(aInfo.x - uFrom, 24.), 1.);        // hours since it happened; did it happen in the chosen hour?
        float flash = exp(-since * mix(4.5, 15., uStill)) * mix(1., inHour, uStill), lit = mix(exp(-since * 1.5), inHour, uStill);      // flash: 1 at the moment it happens
        int s = int(aInfo.y) - 1; vec3 sev = s == 0 ? uSev[0] : s == 1 ? uSev[1] : s == 2 ? uSev[2] : uSev[3];
        vC = mix(vec3(.42, .55, .82), sev, smoothstep(.04, .45, lit)); vF = flash; vA = keep * (.2 + .8 * lit);
        float base = uPx / -p.z, core = lit > .25 ? max(2.3, base * (1.1 + 1.5 * lit)) : max(1.3, base * .8), size = max(core * (lit > .25 ? 1.8 : 1.), flash > .02 ? min(26., base * (s > 1 ? 13. : 7.)) : 0.);      // a dark edge keeps the dot clear on bright land; a ring grows out of every new accident, wider for the serious ones
        vCore = core / size; vEdge = lit > .25 ? 1. : 0.; gl_PointSize = keep > 0. ? size : 0.;
      }`,
    fragmentShader: `varying vec3 vC; varying float vA, vF, vCore, vEdge;
      void main(){
        float r = length(gl_PointCoord * 2. - 1.), core = smoothstep(vCore, vCore * .45, r), edge = vEdge * smoothstep(vCore * 1.75, vCore * 1.05, r) * (1. - core);
        float ring = vF > .02 ? smoothstep(.1, 0., abs(r - mix(vCore, .95, 1. - vF))) * vF : 0., lit = max(core, ring);
        float a = max(lit, edge * .55) * vA; if (a < .01) discard;
        gl_FragColor = vec4(mix(vC, vec3(1.), vF * .45) * (1.15 + 1.6 * vF) * lit / max(lit, edge * .55 + .001), a);
      }` }));
  points.renderOrder = 2; points.visible = false;

  // how many accidents of the chosen year happened in one hour of Eastern time, and how many real ones each dot stands for
  const totals = info.hours.map(row => row.reduce((a, b) => a + b, 0)), inYear = Array(8).fill(0); year.forEach(y => { inYear[y]++; });
  return {
    points, uniforms: u, info,
    count(fromEast, y = -1) {
      let k = 0; for (let i = 0; i < n; i++) if ((y < 0 || year[i] === y) && ((east[i] - fromEast) % 24 + 24) % 24 < 1) k++;
      const ratio = y < 0 ? info.total / n : totals[y] / inYear[y]; return { dots: k, real: Math.round(k * ratio), ratio };
    },
    zoneAt(la, lo) { let best = 1e9, z = 0; const c = Math.cos(la * Math.PI / 180) ** 2; for (let i = 0; i < n; i += 3) { const d = (lat(i) - la) ** 2 + (lng(i) - lo) ** 2 * c; if (d < best) { best = d; z = zone[i]; } } return z; },
  };
}
