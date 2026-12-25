// The street view: you stand at the roadside and watch the accident happen in front of you.
// Drag to look around, W A S D to walk a few steps (the arrow keys walk and turn), the mouse wheel to zoom.
// Until you take over, and again after a few quiet seconds, your head follows the cars that are about to crash.
import * as THREE from "three";
import { calm } from "./geo.js";

const S = 1.45, TOP = 0.5, TALL = 0.385, QUIET = 6, LENS = 62, BELOW = 0.025;        // the road is drawn 1.45 times its size, its surface is 0.5 above the ground; eye height (1.77 m: a car is 1 unit, about 4.6 m; a little above head height, so the guard rail stays low in the picture); seconds before your head follows the cars again;
                                                          // the lens: 62 degrees from top to bottom; the eyes look a little below the crash, so the rail or kerb in front of you shows
const KEYS = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = k => 1 - (1 - k) ** 3;
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));      // the short way round
const deg = Math.PI / 180, across = (v, aspect) => 2 * Math.atan(Math.tan(v * deg / 2) * aspect) / deg, upright = (h, aspect) => 2 * Math.atan(Math.tan(h * deg / 2) / aspect) / deg;
const lensFor = aspect => clamp(aspect < 1 ? Math.max(LENS, upright(52, aspect)) : across(LENS, aspect) > 96 ? upright(96, aspect) : LENS, 40, 86);      // a very wide window would see more than 96 degrees from side to side, a phone held upright too little: both are kept in range

export function createEye(world, { watch }) {
  const { camera, cam, canvas, controls } = world, look = new THREE.Vector3(), to = new THREE.Vector3();
  const me = { on: false, x: 0, z: 0, near: 0, back: 9, yaw: 0, pitch: 0, idle: 99, keys: new Set(), step: 0, zoom: 60, land: null, drag: null, focus: 0 };      // focus: seconds left in which a sound has turned your head to the accident
  const place = (x, y, z, v) => v.set(x * S, (TOP + y) * S, z * S);      // from road units to the 3D scene
  const aim = p => { const dx = p.x - me.x, dz = p.z - me.z; return [Math.atan2(-dx, -dz), Math.atan2(p.y - TALL, Math.hypot(dx, dz)) - BELOW]; };
  const lens = fov => { camera.fov = fov; camera.updateProjectionMatrix(); };

  function drive(dt, t) {
    if (me.land) {                                        // coming down from the sky to the roadside, looking at the place of the accident
      const l = me.land, p = watch() || l.look; l.k = calm ? 1 : Math.min(1, l.k + dt / l.seconds);
      camera.position.lerpVectors(l.from, place(me.x, TALL, me.z, to), ease(l.k)); camera.lookAt(place(p.x, p.y, p.z, look));
      if (l.k === 1) { me.land = null; [me.yaw, me.pitch] = aim(p); }
      return;
    }
    const k = me.keys, has = (...n) => n.some(x => k.has(x)), ahead = has("w", "arrowup") - has("s", "arrowdown"), right = has("d") - has("a"), round = has("arrowleft") - has("arrowright");
    me.idle += dt;
    if (round) { me.yaw += round * dt * 1.5; me.idle = 0; }
    if (ahead || right) {                                 // walk along the roadside; the guard rail stops you before the road
      const step = (has("shift") ? 1.3 : 0.6) * dt / Math.hypot(ahead, right), sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
      me.x = clamp(me.x + (-sy * ahead + cy * right) * step, -16, 16); me.z = clamp(me.z + (-cy * ahead - sy * right) * step, me.near, me.back); me.step += step * 15; me.idle = 0;
    }
    if (me.focus > 0) me.focus -= dt;
    const p = (me.focus > 0 || me.idle > QUIET) && watch();      // a screech of tyres or the bang turns your head to the accident, even after you have looked away
    if (p) { const [y, x] = aim(p), f = 1 - Math.exp(-dt * (me.focus > 0 ? 2.6 : 1.8)); me.yaw += turn(me.yaw, y) * f; me.pitch += (x - me.pitch) * f; }
    const jolt = calm ? 0 : cam.shake, bob = ahead || right ? Math.sin(me.step) * 0.007 : 0;      // the shake of an impact: a short, quickly fading tremble, not random jumps
    place(me.x, TALL + bob + jolt * 0.006 * Math.sin(t * 53), me.z, camera.position); camera.rotation.set(me.pitch + jolt * 0.016 * Math.sin(t * 41 + 1.3), me.yaw + jolt * 0.022 * Math.sin(t * 37), 0, "YXZ");
  }

  // drag to look: the picture follows your finger or the mouse, as in a street photo
  canvas.addEventListener("pointerdown", e => { if (!me.on || me.land) return; me.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    const d = me.drag; if (!d || d.id !== e.pointerId) return; const k = 0.0042 * me.zoom / 60;
    me.yaw += (e.clientX - d.x) * k; me.pitch = clamp(me.pitch + (e.clientY - d.y) * k, -1.2, 0.85); d.x = e.clientX; d.y = e.clientY; me.idle = 0;
  });
  const drop = e => { if (me.drag?.id === e.pointerId) me.drag = null; };
  canvas.addEventListener("pointerup", drop); canvas.addEventListener("pointercancel", drop);
  canvas.addEventListener("wheel", e => { if (!me.on) return; e.preventDefault(); me.zoom = clamp(me.zoom + e.deltaY * 0.03, 22, 86); lens(me.zoom); }, { passive: false });
  addEventListener("keydown", e => { if (!me.on || e.target.closest?.("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (!KEYS.includes(k)) return; me.keys.add(k); if (k.startsWith("arrow")) e.preventDefault(); });
  addEventListener("keyup", e => { me.keys.delete(e.key.toLowerCase()); if (e.key === "Shift") me.keys.delete("shift"); });
  addEventListener("blur", () => me.keys.clear());

  return {
    get on() { return me.on; },
    start(spot, look, seconds = 2.6) {                    // spot and look in road units
      Object.assign(me, { on: true, x: spot.x, z: spot.z, near: spot.near, back: spot.back ?? spot.near + 9, idle: 99, step: 0, zoom: lensFor(camera.aspect), drag: null, focus: 0 }); me.keys.clear(); lens(me.zoom);      // a phone held upright gets a taller view, so the sides still fit
      me.land = { k: 0, seconds, look, from: place(spot.x + 0.6, 26, spot.z + 20, new THREE.Vector3()) }; cam.drive = drive; controls.enabled = false;
    },
    again(look) { me.idle = 99; me.land = null; me.focus = 0; [me.yaw, me.pitch] = aim(look); },      // a new accident at the same place: look at it at once
    attend(seconds = 2) { if (me.on && !me.land && !me.drag) { me.focus = Math.max(me.focus, seconds); me.idle = Math.max(me.idle, QUIET + 0.01); } },      // a sound from the accident: look at it (not at the car that made it: in a pile-up the cars behind skid too) and keep watching it until you look away yourself
    stop() {                                              // hands the camera back to the orbit controls, looking the same way
      if (!me.on) return; me.on = false; me.land = me.drag = null; me.keys.clear(); cam.drive = null;
      camera.getWorldDirection(look); controls.target.copy(camera.position).addScaledVector(look, 6); controls.target.y -= 1.2;
    },
    hear(x, z) {                                          // where a sound at this place comes from for you (-1 left to 1 right), and how near it is (0 to 1)
      const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz) || 1;
      return [clamp((dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw)) / d, -1, 1) * 0.85, 1 / (1 + d * 0.45)];
    },
  };
}
