// Which accident is shown, and how it starts. The weather, the road and what is nearby decide it.
// It is an example of such an accident: it does not come from the models and does not show their answer.
import { STEP, Sim, body, corners, speed } from "./physics.js";

export const SIZE = { hatch: [0.91, 0.4, 0.9], sedan: [1.02, 0.42, 1], suv: [1.07, 0.42, 1.5], pickup: [1.15, 0.45, 1.4] };      // length, width (without the mirrors), weight
const KINDS = Object.keys(SIZE), RED = "#b3202a", BLUE = "#2f6fc4", PAINT = ["#2f6fc4", "#f3f6fa", "#b3202a", "#20262e", "#c9ced6", "#1f7a5c", "#d98b1f", "#6d7885", "#8a1f3d", "#3d8fd1", "#e2d9c4"];
export const TREE = 2.75;                                 // the tree that can fall in a storm
export const TRACK = 2.2;                                 // the railway line crosses the road here
const JUNCTION = ["junction", "traffic_signal", "stop", "give_way", "roundabout"], SLOW = ["crossing", "bump", "traffic_calming", "station", "amenity", "no_exit"];
export const hasSideRoad = flags => JUNCTION.some(f => flags.has(f));

export function pickScene({ road, weather, flags }) {
  if (flags.has("railway")) return "train";
  if (weather === "snow") return "snow"; if (weather === "fog") return "fog"; if (weather === "storm") return "tree"; if (weather === "rain") return "aqua";
  if (hasSideRoad(flags)) return "side"; if (SLOW.some(f => flags.has(f))) return "rear";
  return road === "interstate" ? "roll" : "headon";
}
const WHY = { crossing: "for the crossing", bump: "for the speed bump", traffic_calming: "in a slow zone", station: "near a station", amenity: "near a shop", no_exit: "near a dead end" };
export function story(id, { flags, dark }) {
  return { train: "A car is stuck on the railway line and a train cannot stop in time.", snow: "A car skids on the snow and the cars behind it cannot stop.", fog: "A car has stopped in the fog. The next drivers see it too late.",
    tree: "The storm brings down a tree and two cars crash into it.", aqua: "A car slides on the wet road and turns into oncoming traffic.", side: "A car pulls out of a side road, right in front of another car.",
    rear: `A car brakes ${WHY[SLOW.find(f => flags.has(f))]} and the driver behind is too close.`, roll: "A fast lane change: two cars touch and one rolls over.", headon: dark > 0.3 ? "In the dark, a car drifts over the centre line." : "A car drifts over the centre line into oncoming traffic." }[id];
}

const random = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// c: { road, half (half the road width), flags }, wide: may use every lane. Returns the starting positions and the drivers' behaviour.
function begin(id, c, seed, wide) {
  const r = random(seed), between = (a, b) => a + (b - a) * r(), side = () => (r() < 0.5 ? -1 : 1), kinds = [...KINDS].sort(() => r() - 0.5), first = r() < 0.5 ? [RED, BLUE] : [BLUE, RED], paints = [...first, ...PAINT.filter(p => !first.includes(p)).sort(() => r() - 0.5)]; let n = 0;      // the first two cars, the ones that crash, are red and blue, so they are easy to tell apart
  const car = o => { const kind = o.kind || kinds[n % kinds.length], [long, wideCar, m] = SIZE[kind]; return body({ ...o, kind, paint: paints[n++ % paints.length], long, wide: wideCar, m }); };
  const lose = (b, w, brake = 1, slide = 1) => Object.assign(b, { loose: true, w: b.w + w, brake, slide });
  const after = (test, wait, act) => { let at = null; return (b, s) => { if (at === null && test(b, s)) at = s.t + wait; if (at !== null && s.t >= at) { act(b, s); at = Infinity; } }; };      // a driver reacts a moment later
  const near = 0.42, far = -0.42, full = [-c.half, c.half], gaps = [...(hasSideRoad(c.flags) ? [[-0.6, 0.6]] : [])], rail = c.flags.has("railway") ? [[TRACK - 0.7, TRACK + 0.7]] : [], edge = c.half + (c.road === "local" ? 0.45 : 0.1);
  const median = c.road === "interstate" ? [-1, 1].filter(s => s < 0 || !rail.length).map(s => body({ x: s * 2.86, z: 0, long: 2.88, wide: 0.18, fixed: true, wall: true })) : [];      // concrete barrier with a gap in the middle
  const base = { median, walls: [{ z: edge, side: 1, gaps: [...gaps, ...rail] }, { z: -edge, side: -1, gaps: rail }], grip: 4, zone: wide ? full : [-0.74, 0.74], hits: 1, range: 1.1 };
  const line = (count, first, v, gap, drive) => { const out = [first]; for (let i = 1; i < count; i++) { const ahead = out[i - 1], b = car({ x: 0, z: near, v: v * between(0.97, 1.06) }); b.x = ahead.x - (ahead.long + b.long) / 2 - gap * between(0.85, 1.2); b.drive = drive(ahead, i); out.push(b); } return out; };

  if (id === "snow") {
    const v = between(2.5, 2.9), slip = between(-2.4, -1.5), s = side(), lead = car({ x: -5.2, z: near, v }), count = c.road === "local" ? 3 : 4;
    lead.drive = after(b => b.x > slip, 0, b => { lose(b, s * between(2.2, 3.8), 0.5, 1.5); b.vz += s * between(0, 0.2); });
    return { ...base, grip: 1.45, soft: 0.6, bodies: line(count, lead, v, 0.5, ahead => after(() => ahead.loose, between(0.3, 0.5), b => lose(b, side() * between(0.1, 0.7), 0.9, 0.62))), zone: wide ? full : [-0.74, c.half], hits: count - 1, done: () => Math.abs(lead.a) > 0.9 };
  }
  if (id === "fog") {
    const stop = between(0.5, 1.1), first = car({ x: -5.2, z: near, v: 2.6 }), v = between(3, 3.5), count = r() < 0.6 ? 3 : 2; first.hazard = true;
    first.drive = b => { b.accel = b.x > stop - 1.05 ? -3.2 : 0; };
    const cars = line(count, first, v, 0.6, (ahead, i) => after(b => (i === 1 ? ahead.x - b.x < between(1.7, 2.1) : ahead.loose), i === 1 ? 0 : between(0.2, 0.36), b => lose(b, side() * between(0.2, 1.1), 0.9)));
    cars.slice(1).forEach(b => { b.x -= 4.6; }); return { ...base, grip: 2.7, bodies: cars, zone: wide ? full : [-0.74, c.half], hits: count - 1 };
  }
  if (id === "aqua") {
    const a = car({ x: -5.2, z: near, v: between(2.9, 3.4) }), b = car({ x: between(5.2, 6.6), z: far, a: Math.PI, v: between(2.3, 2.8) }), slip = between(-2.6, -1.4), more = r() < 0.5;
    a.drive = after(o => o.x > slip, 0, o => { lose(o, -between(1, 2.8), 0.1, 0.55); o.vz -= between(0.5, 1.1); }); b.drive = after(() => a.loose, between(0.3, 0.5), o => lose(o, between(-0.4, 0.4), 0.9)); const bodies = [a, b];
    if (more) { const d = car({ x: b.x + 2.1, z: far, a: Math.PI, v: b.v }); d.drive = after(() => b.loose, between(0.3, 0.45), o => lose(o, between(-0.5, 0.5), 0.85)); bodies.push(d); }
    return { ...base, grip: 2.3, bodies, zone: full, hits: 1 };
  }
  if (id === "tree") {
    const x = TREE, from = -c.half - 0.5, to = Math.min(c.half + 0.25, from + 3.5), a = car({ x: -5.2, z: near, v: between(2.7, 3.1) }), start = between(-1.5, -1); let t0 = null;
    a.drive = after(b => b.x > start, between(0.55, 0.75), b => lose(b, side() * between(0, 0.5), 0.9));
    const script = s => {                                  // the tree falls across the road and then blocks it
      if (t0 === null && a.x > start) t0 = s.t; if (t0 === null) return; s.fall = Math.min(1, ((s.t - t0) / 0.95) ** 2.2);
      if (s.fall === 1 && !s.down) { s.down = body({ x, z: (from + to) / 2, long: 0.17, wide: to - from, fixed: true, tree: true }); s.bodies.push(s.down); }
    };
    return { ...base, grip: 2.3, script, bodies: line(2, a, a.v, 0.55, ahead => after(() => ahead.loose, between(0.3, 0.5), b => lose(b, side() * between(0.1, 0.7), 0.9))), zone: full, hits: 2, range: 2.9, first: h => h.b?.tree };
  }
  if (id === "train") {
    const v = 3.1, nose = -7.6, long = 4.9, a = car({ x: 5.4, z: far, a: Math.PI, v: 2.7 }), b = car({ x: -5.2 - between(0, 0.8), z: near, v: 2.6 }), train = body({ x: TRACK, z: nose - long / 2, a: Math.PI / 2, v, long, wide: 0.66, fixed: true, train: true });
    a.drive = o => { const left = o.x - TRACK - 0.05; o.accel = left < o.v * o.v / 5.2 ? -2.6 : 0; }; b.drive = o => { o.accel = o.x > -0.95 ? -2.9 : 0; };
    const script = (s, dt) => { if (s.hits.length) train.vz = Math.max(0, train.vz - 2.1 * dt); };
    return { ...base, bodies: [a, b, train], script, zone: full, hits: 1, range: 2.8, free: true, first: h => h.a === a && h.b?.train };
  }
  if (id === "side") {
    const other = r() < 0.4, a = car({ x: other ? between(5.2, 7) : -between(5.2, 7), z: other ? far : near, a: other ? Math.PI : 0, v: between(2.7, 3.2) }), b = car({ x: 0.21, z: 5, a: -Math.PI / 2, v: between(1.9, 2.3) });
    a.drive = after(() => b.z - b.front < c.half - 0.1, between(0.16, 0.3), o => lose(o, between(-0.6, 0.6), 0.9)); b.drive = () => {};
    const bodies = [a, b]; if (r() < 0.45) { const d = car({ x: a.x + (other ? 1 : -1) * between(1.6, 2), z: a.z, a: a.a, v: a.v }); d.drive = after(() => a.loose, between(0.25, 0.45), o => lose(o, between(-0.5, 0.5), 0.9)); bodies.push(d); }
    return { ...base, bodies, zone: full, hits: 1, first: h => a.hurt.front > 0.3 && b.hurt.left + b.hurt.right > 0.3 };
  }
  if (id === "rear") {
    const a = car({ x: -5.2, z: near, v: between(2.5, 2.9) }), stop = between(0.1, 0.4), count = r() < 0.5 ? 3 : 2; a.drive = b => { b.accel = b.x > stop - 0.95 ? -4 : 0; };
    return { ...base, bodies: line(count, a, a.v, 0.55, ahead => after(() => ahead.accel < -1 || ahead.loose, between(0.32, 0.5), b => lose(b, side() * between(0, 0.6), 0.75))), hits: count - 1 };
  }
  if (id === "roll") {
    const a = car({ x: -5.2, z: near, v: between(3.7, 4.2), kind: r() < 0.6 ? "suv" : undefined }), b = car({ x: -5.2 + between(0.5, 1), z: 1.05, v: between(3.1, 3.4) }), turn = between(-3.4, -2.7), spin = between(2.6, 4.6);
    a.drive = o => { o.turn = o.x > turn ? (o.a < 0.34 ? 1.5 : 0) : 0; }; b.drive = () => {}; let kicked = false;
    const script = s => { if (kicked || !s.hits.length) return; kicked = true; Object.assign(a, { tips: true, w: spin, brake: 0.2, slide: 0.85 }); b.w += -between(0.3, 1.2); };
    return { ...base, grip: 3.4, script, bodies: [a, b], zone: [0.02, c.half], hits: 1, range: 1.9, done: () => Math.abs(a.roll) > 2.5 };
  }
  const a = car({ x: -5.2, z: near, v: between(2.6, 3.1) }), b = car({ x: between(5.1, 6), z: far, a: Math.PI, v: between(2.5, 3) }), drift = between(-2.1, -1.2), curve = -between(0.35, 0.7); let seen = null;       // head-on
  a.drive = (o, s) => { o.turn = o.x > drift && o.a > -0.42 ? curve : 0; if (seen === null && Math.hypot(o.x - b.x, o.z - b.z) < 2) seen = s.t; if (seen !== null && s.t > seen + 0.08) lose(o, between(-0.3, 0.6), 0.8); };
  b.drive = (o, s) => { if (seen !== null && s.t > seen) lose(o, between(-0.6, 0.6), 0.85); };
  return { ...base, bodies: [a, b], hits: 1, first: () => a.hurt.front > 0.4 && b.hurt.front + b.hurt.left + b.hurt.right > 0.4 };
}

const LAST = 9;
function run(scene) {                                     // the whole accident, calculated in a few milliseconds
  const s = new Sim(scene); let still = 0; while (s.t < LAST && still < 0.25) { s.step(); still = s.hits.length && s.bodies.every(b => speed(b) < 0.04 && Math.abs(b.rollV) < 0.1) ? still + STEP : 0; } return s;
}
export const begins = (id, c, seed, wide) => { const s = begin(id, c, seed, wide); s.bodies.push(...s.median); return s; };
function judge(id, c, seed, wide, tries) {                // one try: the whole accident from one random start, and how badly it can be seen
  const scene = begins(id, c, seed, wide), s = run(scene), cars = s.bodies.filter(b => !b.fixed), real = s.hits.filter(h => h.power > 0.45), first = real[0]; if (!first) return null;
  const pairs = new Set(real.filter(h => h.b && !h.a.wall && !h.b.wall).map(h => s.bodies.indexOf(h.a) + "-" + s.bodies.indexOf(h.b))).size, [low, high] = scene.zone;
  const out = scene.free ? 0 : Math.max(0, ...cars.flatMap(b => corners(b).map(([, z]) => Math.max(low - 0.04 - z, z - high - 0.06)))), off = Math.max(0, ...cars.map(b => Math.hypot(b.x, b.z) - 3.55)), away = Math.max(0, Math.abs(first.x) - scene.range);
  const faults = out * 6 + off * 4 + away * 3 + Math.max(0, scene.hits - pairs) * 1.2 + (scene.first && !scene.first(first) ? 2 : 0) + (scene.done && !scene.done() ? 2 : 0) + (s.t >= LAST ? 3 : 0) + (first.power < (scene.soft || 1) ? 0.6 : 0);
  return { why: [out, off, away, pairs, s.t].map(x => +x.toFixed(2)), faults, tries, id, seed, wide, zone: scene.zone, start: () => begins(id, c, seed, wide), first: { t: first.t, x: first.x, z: first.z }, last: real[real.length - 1].t, end: s.t, bodies: s.bodies, hits: real };
}
// tries random starts until one gives a clear crash that stays on the road and in view
export function plan(id, c, seed = Math.floor(Math.random() * 1e9)) {
  let best = null;
  for (let i = 0; i < 90 && !(best?.faults < 0.02); i++) { const t = judge(id, c, seed + i, i >= 45, i + 1); if (t && (!best || t.faults < best.faults)) best = t; }
  return best;
}
export const replay = (id, c, seed, wide) => judge(id, c, seed, wide, 1);      // the try that planner.js found best, repeated here in a few milliseconds
