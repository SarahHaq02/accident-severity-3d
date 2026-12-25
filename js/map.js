// Directs the show: the Earth, the fall through the clouds, the road at the chosen place, and the two models beside it.
import * as THREE from "three";
import { calm } from "./geo.js";
import { createWorld } from "./world.js";
import { createRoad } from "./road.js";
import { createModel } from "./models.js";
import { createLand } from "./land.js";
import { createEye } from "./eye.js";
import { sound } from "./sound.js";

const wait = ms => new Promise(done => setTimeout(done, ms));
const HAZE = { clear: 0.032, cloudy: 0.038, rain: 0.052, storm: 0.06, snow: 0.068, fog: 0.095 };      // how thick the air is in the street view: it hides the far end of the road

export async function createMap(box, { states, real, assets, onPick, onHover, onStop, onStory, onView }) {
  const world = createWorld(box, { states, real, assets, onPick, onHover }), { scene, camera, controls, globe, cam, canvas } = world;

  // both models turn with the camera, so Model A is always on the left and Model B on the right; the road stays still, so you can look around it
  // in the street view a sound comes from where it happens, as you are turned
  const here = (pan, x, z) => (view.street && x !== undefined ? eye.hear(x, z)[0] : pan);
  const spot = new THREE.Group(), road = createRoad(assets, {
    skid(weather, pan, x, z) { if (view.street) eye.attend(); pan = here(pan, x, z); if (weather === "snow") sound.play("whoosh", 0.3, pan, 0.62); else sound.play("skid", ["rain", "storm"].includes(weather) ? 0.12 : 0.2, pan, 0.85 + Math.random() * 0.25); },
    crash(power, pan, x, z) { pan = here(pan * 0.7, x, z); sound.play("crash", 1.25 * power, pan, power === 1 ? 1 : 0.9 + Math.random() * 0.35); if (cam.blur || view.street) cam.shake = Math.max(cam.shake, 0.75 * power); if (view.street && power === 1) { eye.attend(2.5); view.onHit?.(onScreen(x, z)); } },
    passby(x, z, v) { if (!view.street) return; const [pan, near] = eye.hear(x, z); sound.play("passby", 0.05 + 0.32 * near, pan, 0.8 + v * 0.07 + Math.random() * 0.12); },
    horn() { sound.horn(); }, treefall() { sound.play("thunder2", 0.4, 0.4, 1.5); sound.play("crash", 0.35, 0.4, 0.5); cam.shake = Math.max(cam.shake, 0.3); }, thunder: () => sound.thunder() });
  const models = { a: createModel("a", -7.7, -2.6), b: createModel("b", 7.7, -2.6) };
  spot.add(road.root, models.a.root, models.b.root);
  road.root.scale.setScalar(1.45); scene.add(spot);
  world.simpler(road.simpler);

  const eye = createEye(world, { watch: () => road.watch() });
  const view = { down: false, crash: 0, pass: 3, moving: null, street: false, info: null, paused: false, clock: 0, timers: [], onHit: null }, place = { lat: 0, lng: 0 }, landAt = createLand(assets.earth), land = () => landAt(place.lat, place.lng, now?.month || 6);      // desert, forest, city... at the chosen place
  world.onFrame((dt, t) => {                              // runs only while the road is shown
    const turn = controls.getAzimuthalAngle(); spot.rotation.y = turn; road.root.rotation.y = -turn; world.sun.target.position.copy(spot.position);
    world.labels.classList.toggle("away", cam.blur > 0 || !!view.moving || view.street);      // no labels in the close shots of the crash, nor at the roadside
    if (view.paused) return;                              // paused at the roadside: the cars, the rain and the smoke stand still, and you can still look around
    view.clock += dt; if (view.timers.length) view.timers = view.timers.filter(w => (view.clock >= w.at ? (w.done(), false) : true));
    if (!view.street && !road.stopped() && (view.pass -= dt) < 0) { view.pass = 5 + Math.random() * 8; sound.play("passby", 0.16 + Math.random() * 0.1, Math.random() * 1.6 - 0.8, 0.88 + Math.random() * 0.3); }      // now and then a car is heard driving past
    road.frame(dt, t); models.a.frame(dt, t); models.b.frame(dt, t);
  });

  // far enough away that both models and their labels fit
  function seat() {
    const w = box.clientWidth - cam.side - cam.right, h = box.clientHeight + cam.low, label = cam.wide ? 118 : 66, high = cam.wide ? Math.min(36, 5.7 * h / Math.max(1, h / 2 - cam.low * 0.36 - 214)) : 0;
    const far = Math.max(22, high, h * 7.7 / (0.7677 * (w / 2 - label)) - 2.4);
    return { to: new THREE.Vector3(0, 2.7 + far * 0.25, far * 0.968), look: new THREE.Vector3(0, 2.7, 0) };
  }
  const later = s => new Promise(done => view.timers.push({ at: view.clock + s, done }));      // a wait on the clock of the scene, so a pause stops it too
  const onScreen = (x, z) => { const v = new THREE.Vector3(x * 1.45, 0.7 * 1.45, z * 1.45).project(camera); return { x: (v.x + 1) / 2 * box.clientWidth, y: (1 - v.y) / 2 * box.clientHeight, seen: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 }; };      // where a place on the road is on the screen
  const closeUp = (seconds = 1.6) => { if (view.street) return; cam.touched = true; cam.blur = 0; const s = seat(); world.fly(s.to, s.look, seconds); };
  let width = box.clientWidth;
  addEventListener("resize", () => { if (box.clientWidth === width) return; width = box.clientWidth; if (view.down) closeUp(); });      // fit again when the window changes, but not while a phone scrolls
  canvas.addEventListener("webglcontextlost", onStop);     // the graphics card was reset or ran out of memory

  // ---------- from space to the road, and back ----------
  const turnTo = async job => { while (view.moving) await view.moving; view.moving = job().finally(() => { view.moving = null; }); return view.moving; };
  const dive = under => turnTo(async () => {              // under: what to show instead of the whole road, set up behind the clouds
    if (view.down) return;
    world.hurry(); await (prepared ||= prepare());      // the road is wanted now: whatever is not prepared yet is prepared at full speed
    sound.play("whoosh", 0.45, 0, 0.7); onView("fall"); onHover(null);
    const fall = globe.move({ lat: place.lat - 0.2, lng: place.lng, dist: 7, tilt: 20, warp: 1 }, 1.7, k => k * k * (3 - 2 * k) * k); await wait(calm ? 0 : 1250); await world.veil(1, 0.42); await fall;
    view.down = true; world.show(false); cam.dive = calm ? 0 : 0.8; sound.scene({ close: true });
    if (under) under(); else { const s = seat(); camera.position.set(0, 74, 46); controls.target.set(0, 0, 0); world.fly(s.to, s.look, 1.7); onView("road"); }
    await world.settle();
    const still = setInterval(() => { cam.dive = Math.max(0, cam.dive - 0.05); if (!cam.dive) clearInterval(still); }, 30);
    await world.veil(0, 0.55); if (!under) await world.arrived();
  });
  function leave() {                                      // from the roadside back to the whole road, behind the clouds
    view.crash++; eye.stop(); view.street = false; Object.assign(view, { paused: false, timers: [], onHit: null }); world.street(false); road.reset(); road.street(false); models.a.root.visible = models.b.root.visible = true; sound.siren(false);
  }
  const rise = () => turnTo(async () => {
    if (!view.down) return;
    cam.blur = 0; sound.siren(false); sound.think(false); sound.play("whoosh", 0.4, 0, 0.8); onView("fall");
    if (view.street) { await world.veil(1, 0.4); leave(); } else { world.fly(new THREE.Vector3(0, 60, 40), new THREE.Vector3(0, 0, 0), 1); await wait(calm ? 0 : 480); await world.veil(1, 0.4); }
    view.down = false; Object.assign(globe.state, { lat: place.lat - 0.2, lng: place.lng, dist: 12, tilt: 30, warp: calm ? 0 : 0.8 }); world.show(true); sound.scene({ close: false }); onView("space");
    world.veil(0, 0.5); await globe.move(globe.view(), 1.9, k => 1 - (1 - k) ** 3);
  });

  // the Earth is shown first; the road is prepared behind it, so the first dive and the first crash do not freeze
  // while it is prepared, a change of place or road waits: rebuilding the road would remove materials the graphics card is still preparing
  let now = null, prepared = null, preparing = false;
  function apply() { const { weather, hour, month, road: type, flags } = now, { dark, night } = world.setLight(hour, weather); world.setAir(night ? "#0a1430" : weather === "clear" ? "#7fa6d8" : "#8494aa"); if (!preparing) road.set({ name: place.state, weather, road: type, flags, dark, land: land() }); return night; }
  async function prepare() {
    preparing = true; world.busy(true);
    try {
      // every kind of object once (also cacti, rocks and towers), so nothing has to be prepared later
      // in small steps with a frame between them, so the Earth keeps turning smoothly meanwhile
      const frame = async () => { await new Promise(requestAnimationFrame); await world.quiet(); };
      await road.bend(frame); await frame();
      road.set({ name: "New York", road: "local", flags: "crossing,stop,railway,junction,station,amenity,give_way,no_exit,roundabout,traffic_calming,bump,traffic_signal", land: { kind: "desert", city: true, snow: 0, rest: 0 } }); await frame();
      road.root.visible = true; road.rehearse(); await frame(); road.set({ weather: "storm", dark: 1 }); await frame(); await world.compile(); await world.warm();
      for (const weather of ["storm", "snow", "fog", "clear"]) { road.set({ weather, dark: weather === "clear" ? 0 : 1 }); world.look(); await wait(60); }
    } finally { preparing = false; world.busy(false); }
    road.reset(); apply();
  }
  await world.compile(true); await world.first([...Object.values(assets.earth), ...Object.values(assets.space.maps)]);

  return {
    globe, stateAt: globe.stateAt, down: () => view.down, dive, rise,
    async setPlace(lat, lng, state, code, { fly = true, hidden = false } = {}) {      // hidden: change the place behind the clouds while the road is shown
      Object.assign(place, { lat, lng, state });
      const change = () => { world.landAt(lat, lng); if (!preparing) road.set({ name: state, land: land() }); globe.setPlace(lat, lng, state, code, fly && !view.down); };
      if (hidden && view.down) { sound.play("whoosh", 0.35); await world.veil(1, 0.3); change(); world.veil(0, 0.5); } else { change(); if (fly) sound.play("whoosh", 0.2); }
    },
    setConditions(c) { now = c; const night = apply(); globe.setSun(c.hour, c.month, place.lng); globe.setWeather(c.weather); sound.scene({ weather: c.weather, night, road: c.road }); },
    async accident() {                                    // a close shot of the crash, then back out while both models think
      const id = ++view.crash; models.a.reset(); models.b.reset(); road.reset();
      if (!view.down) await dive(); else { while (view.moving) await view.moving; closeUp(0.8); await world.arrived(); }
      if (id !== view.crash) return;
      const info = road.prepare(); onStory(info.text); await wait(calm ? 0 : 250);
      if (id !== view.crash) return;
      const wide = cam.wide ? 1 : 1.5; let fx = info.x * 1.45; const from = fx < -1 ? -1 : 1, shot = (x, y, z, look, s) => world.fly(new THREE.Vector3(fx + x * wide, y * wide, z * wide), new THREE.Vector3(fx, look, 0), s), far = Math.max(0, fx) * 0.75;      // looks at the place where the cars will meet
      if (!calm) { cam.blur = 1; shot(-3.1 * from, 2.6, 7.8, 1.0, 1.3); await wait(Math.max(0, 1600 - info.first * 1000)); if (id !== view.crash) return; }
      await road.accident(); if (id !== view.crash) return;
      cam.shake = 0.75; models.a.think(true); models.b.think(true);
      if (!calm) { fx = info.end * 1.45; shot((2.3 - far) * from, 2.4, 7.1, 0.9, info.hold / 1000 + 0.3); await wait(info.hold); if (id !== view.crash) return; }
      road.normalSpeed(); road.help(); sound.siren(true); sound.think(true); sound.play("whoosh", 0.3); closeUp(1.5);
      if (!calm) await world.arrived();
    },
    async witness({ ready, hit: onHit } = {}) {          // you stand at the roadside: traffic drives past for a few seconds, then the accident happens in front of you
      const id = ++view.crash, again = view.street, lead = calm ? 0 : again ? 5.8 : 7; let hit = null;      // lead: seconds before the physics starts, while you come down and watch the traffic
      // ready(info, plan): the scene is set behind the clouds; plan says when the first hit and the arrival of help are due, in seconds on clock()
      // onHit(spot): the moment of the first hit, and where it is on the screen
      sound.siren(false); sound.think(false);
      const under = () => {                               // behind the clouds: the long road, the accident, and where you stand
        models.a.reset(); models.b.reset(); road.reset(); models.a.root.visible = models.b.root.visible = false; cam.blur = 0;
        view.street = true; road.street(true); world.street(true, HAZE[now?.weather] || 0.03);
        const info = road.prepare(), spot = road.stand(info); road.witness(lead, info); view.info = info; Object.assign(view, { paused: false, timers: [], onHit });
        ready?.(info, { from: view.clock, hit: lead + info.first, after: calm ? 0 : Math.max(2.6, info.hold / 1000), slow: calm ? 0 : 1.3 });
        hit = road.accident(lead); eye.start(spot, { x: info.x, y: 0.22, z: info.z }, calm ? 0.01 : again ? 1.4 : 2.6); onStory(""); onView("street");
      };
      if (!view.down) await dive(under);
      else await turnTo(async () => { sound.play("whoosh", 0.35); await world.veil(1, 0.35); if (id === view.crash) { under(); await world.settle(); } await world.veil(0, 0.6); });
      if (id !== view.crash || !hit) return null;
      await hit; if (id !== view.crash) return null;
      const info = view.info; await later(calm ? 0 : Math.max(2.6, info.hold / 1000)); if (id !== view.crash) return null;
      road.normalSpeed(); road.help(); const m = road.helpAt(); sound.siren(true, road.trip(), m ? eye.hear(m.from, m.lane)[0] : -0.6);      // the ambulance comes from far down the road
      return info;
    },
    showAnswers(a, b, cell) {                             // cell: the past accidents near this place, or nothing
      sound.think(false); sound.answer(a.severity, b.severity); globe.showAnswers(a, b);
      if (view.street) return;                            // at the roadside the answers are shown on the screen, not over the road
      models.a.answer(a); models.b.answer(b); road.showJam(a, b); models.a.showPast(cell?.[3]); models.b.showPast(cell?.[3]);
    },
    street: () => view.street,
    clock: () => view.clock, pause(on) { view.paused = on && view.street; },
    showArcs(a, b, opts) { globe.showAnswers(a, b, opts); },
    sunAt(hour) { if (now) globe.setSun(hour, now.month, place.lng); },      // the time-lapse moves the sun without changing the conditions
    opening() { globe.open(); if (now && !calm) globe.setSun(now.hour - 1, now.month, place.lng); setTimeout(() => { prepared ||= prepare(); }, 600); },      // the solar system; the sun stands an hour earlier, and the road is prepared behind it
    async arrive() {                                      // Fly to Earth: down to the whole Earth while the sun sets there and the city lights come on
      const v = globe.view(), hour = now?.hour, start = performance.now();
      const dusk = () => { const k = Math.min(1, (performance.now() - start) / 3400); if (now) globe.setSun(hour - 1 + k * k * (3 - 2 * k), now.month, place.lng); if (k < 1) requestAnimationFrame(dusk); };
      if (now && !calm) dusk();
      await globe.move({ ...v, open: 0 }, 3.4, k => k * k * (3 - 2 * k)); if (now) globe.setSun(now.hour, now.month, place.lng);
      await wait(300); prepared ||= prepare();
    },
    clearAnswers() { view.crash++; onStory(""); if (cam.blur && view.down) closeUp(); sound.think(false); sound.siren(false); road.reset(); models.a.reset(); models.b.reset(); globe.clear(); },
    zoom(f) { if (!view.down) return globe.zoom(f); if (view.street) return; const d = camera.position.clone().sub(controls.target); d.setLength(Math.min(cam.wide ? 48 : 100, Math.max(controls.minDistance, d.length() * f))); world.fly(controls.target.clone().add(d), controls.target.clone(), 0.4); },
    home() { return view.down ? closeUp(1) : globe.home(); },
  };
}
