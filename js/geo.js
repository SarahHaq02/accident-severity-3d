// Small helpers for movement, used by every part of the scene.
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;   // some people switch animations off
export const ease = k => 1 - (1 - k) ** 3;
export const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
