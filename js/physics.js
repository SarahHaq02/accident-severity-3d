// Small 2D physics, seen from above: grip, spinning, rolling over, and collisions between rotated boxes. Nothing is drawn here.
// x goes right, z comes towards the viewer, a is the direction a car faces (0 = right).
export const STEP = 1 / 120;
const CRUSH = { front: 0.17, back: 0.14 };                // how much shorter a badly hit car gets

export function body(o) {
  const b = { x: 0, z: 0, a: 0, v: 0, w: 0, roll: 0, rollV: 0, long: 1, wide: 0.45, m: 1, fixed: false, loose: false, brake: 1, slide: 1, accel: 0, turn: 0, tips: false, tipping: false, hop: 0, hurt: { front: 0, back: 0, left: 0, right: 0 }, ...o };
  b.vx = Math.cos(b.a) * b.v; b.vz = Math.sin(b.a) * b.v; b.front = b.back = b.long / 2; b.side = b.wide / 2;
  b.im = b.fixed ? 0 : 1 / b.m; b.ii = b.fixed ? 0 : 12 / (b.m * (b.long ** 2 + b.wide ** 2)); return b;
}
export function corners(b) {
  const c = Math.cos(b.a), s = Math.sin(b.a);
  return [[b.front, b.side], [b.front, -b.side], [-b.back, -b.side], [-b.back, b.side]].map(([f, r]) => [b.x + c * f - s * r, b.z + s * f + c * r]);
}
export const speed = b => Math.hypot(b.vx, b.vz);

// overlap of two boxes: direction from a to b, depth, and the point where they touch
function touch(a, b) {
  const mid = o => { const k = (o.front - o.back) / 2; return [o.x + Math.cos(o.a) * k, o.z + Math.sin(o.a) * k]; }, half = o => (o.front + o.back) / 2;
  const [ax, az] = mid(a), [bx, bz] = mid(b), dx = bx - ax, dz = bz - az;
  if (Math.hypot(dx, dz) > Math.hypot(half(a), a.side) + Math.hypot(half(b), b.side)) return null;
  let depth = Infinity, nx = 0, nz = 0;
  for (const t of [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2]) {
    const x = Math.cos(t), z = Math.sin(t), wide = o => half(o) * Math.abs(Math.cos(o.a - t)) + o.side * Math.abs(Math.sin(o.a - t)), d = dx * x + dz * z, over = wide(a) + wide(b) - Math.abs(d);
    if (over <= 0) return null;
    if (over < depth) { depth = over; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; }
  }
  const inside = (o, [px, pz]) => { const u = px - o.x, v = pz - o.z, c = Math.cos(o.a), s = Math.sin(o.a), f = c * u + s * v, r = -s * u + c * v; return f < o.front + 0.01 && f > -o.back - 0.01 && Math.abs(r) < o.side + 0.01; };
  const pts = [...corners(a).filter(p => inside(b, p)), ...corners(b).filter(p => inside(a, p))]; if (!pts.length) pts.push([(ax + bx) / 2, (az + bz) / 2]);
  return { nx, nz, depth, x: pts.reduce((t, p) => t + p[0], 0) / pts.length, z: pts.reduce((t, p) => t + p[1], 0) / pts.length };
}

function damage(b, x, z, power) {                         // which side was hit, and how hard
  if (b.fixed) return;
  const u = x - b.x, v = z - b.z, c = Math.cos(b.a), s = Math.sin(b.a), f = c * u + s * v, r = -s * u + c * v, k = Math.min(1, power / 2.6);
  const where = Math.abs(f) / (b.long / 2) > Math.abs(r) / b.side - 0.12 ? (f > 0 ? "front" : "back") : r > 0 ? "right" : "left";
  b.hurt[where] = Math.min(1, b.hurt[where] + k);
  b.front = b.long / 2 - CRUSH.front * b.hurt.front; b.back = b.long / 2 - CRUSH.back * b.hurt.back;
}

export class Sim {
  constructor(scene) { Object.assign(this, { t: 0, hits: [], bodies: scene.bodies, grip: scene.grip, walls: scene.walls || [], script: scene.script }); }
  push(a, b, c, bounce = 0.12, rub = 0.35) {               // both bodies feel the same hit
    const ax = c.x - a.x, az = c.z - a.z, bx = c.x - b.x, bz = c.z - b.z, { nx, nz } = c;
    const rel = () => [b.vx - b.w * bz - a.vx + a.w * az, b.vz + b.w * bx - a.vz - a.w * ax]; let [vx, vz] = rel(); const vn = vx * nx + vz * nz; if (vn >= 0) return 0;
    const add = (px, pz) => { a.vx -= px * a.im; a.vz -= pz * a.im; a.w -= (ax * pz - az * px) * a.ii; b.vx += px * b.im; b.vz += pz * b.im; b.w += (bx * pz - bz * px) * b.ii; };
    const j = -(1 + bounce) * vn / (a.im + b.im + (ax * nz - az * nx) ** 2 * a.ii + (bx * nz - bz * nx) ** 2 * b.ii); add(nx * j, nz * j);
    [vx, vz] = rel(); const tx = -nz, tz = nx, vt = vx * tx + vz * tz, q = Math.max(-rub * j, Math.min(rub * j, -vt / (a.im + b.im + (ax * tz - az * tx) ** 2 * a.ii + (bx * tz - bz * tx) ** 2 * b.ii))); add(tx * q, tz * q);
    return -vn;
  }
  step(dt = STEP) {
    this.t += dt; this.script?.(this, dt);
    for (const b of this.bodies) {
      if (b.fixed) { b.x += b.vx * dt; b.z += b.vz * dt; continue; }
      if (!b.loose) {                                      // the driver is in control
        b.drive?.(b, this);
        if (!b.loose) { b.a += b.turn * dt; b.v = Math.max(0, b.v + b.accel * dt); b.vx = Math.cos(b.a) * b.v; b.vz = Math.sin(b.a) * b.v; b.w = b.turn; }
      } else {                                             // sliding: friction slows the car and its spin
        const sp = speed(b), side = -Math.sin(b.a) * b.vx + Math.cos(b.a) * b.vz, k = b.tipping ? 0.62 : Math.max(b.brake, 0.12 + 0.88 * (sp ? Math.abs(side) / sp : 0)), g = this.grip * b.slide;
        if (sp) { const d = Math.min(sp, g * k * dt) / sp; b.vx -= b.vx * d; b.vz -= b.vz * d; }
        b.w -= Math.sign(b.w) * Math.min(Math.abs(b.w), g * 1.35 * dt);
        if (b.tips && !b.tipping && Math.abs(side) > 1.5) b.tipping = true;
        if (b.tipping) { if (Math.abs(side) > 0.75) { b.rollV = side / 0.27; } else { const rest = Math.round(b.roll / Math.PI) * Math.PI; b.rollV += ((rest - b.roll) * 70 - b.rollV * 9) * dt; } b.roll += b.rollV * dt; }
        b.a += b.w * dt;
      }
      b.x += b.vx * dt; b.z += b.vz * dt;
    }
    const B = this.bodies;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j]; if (a.fixed && b.fixed) continue; const c = touch(a, b); if (!c) continue;
      const power = this.push(a, b, c); if (power > 0.12) for (const o of [a, b]) { o.loose = true; if (power > 0.3 && !o.tips) { o.brake = Math.max(o.brake, 0.9); o.slide = Math.max(o.slide, 0.8); } }      // after a hit the wheels lock
      const fix = Math.max(0, c.depth - 0.004) * 0.5 / (a.im + b.im); a.x -= c.nx * fix * a.im; a.z -= c.nz * fix * a.im; b.x += c.nx * fix * b.im; b.z += c.nz * fix * b.im;
      if (power > 0.3) { damage(a, c.x, c.z, power); damage(b, c.x, c.z, power); a.hop = Math.max(a.hop, power); b.hop = Math.max(b.hop, power); this.hits.push({ t: this.t, a, b, x: c.x, z: c.z, power }); }
    }
    for (const w of this.walls) for (const b of B) {       // guard rails: { z, side: 1 or -1, gaps: [[from, to]] }
      if (b.fixed) continue;
      for (const [x, z] of corners(b)) {
        const over = (z - w.z) * w.side; if (over <= 0 || over > 0.4 || w.gaps.some(([p, q]) => x > p && x < q)) continue;
        const power = this.push(b, { x, z, vx: 0, vz: 0, w: 0, im: 0, ii: 0 }, { x, z, nx: 0, nz: w.side }, 0.1, 0.2); b.z -= over * w.side * 0.6;
        if (power > 0.12) b.loose = true; if (power > 0.45) { damage(b, x, z, power * 0.7); this.hits.push({ t: this.t, a: b, b: null, x, z, power: power * 0.7 }); }
      }
    }
  }
}
