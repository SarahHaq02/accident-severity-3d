// Albers projection: turns latitude and longitude into flat map units, and back again.
const rad = Math.PI / 180, SCALE = 100;
const n = (Math.sin(29.5 * rad) + Math.sin(45.5 * rad)) / 2;
const C = Math.cos(29.5 * rad) ** 2 + 2 * n * Math.sin(29.5 * rad);
const rho = lat => Math.sqrt(C - 2 * n * Math.sin(lat * rad)) / n;
const rho0 = rho(38);

export function project(lat, lng) {
  const t = n * (lng + 96) * rad, r = rho(lat);
  return [SCALE * r * Math.sin(t), SCALE * (rho0 - r * Math.cos(t))];
}

export function unproject(x, y) {
  const a = x / SCALE, b = rho0 - y / SCALE, r2 = a * a + b * b;
  return [Math.asin((C - r2 * n * n) / (2 * n)) / rad, Math.atan2(a, b) / n / rad - 96];
}

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;   // some people switch animations off
export const ease = k => 1 - (1 - k) ** 3;
export const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
