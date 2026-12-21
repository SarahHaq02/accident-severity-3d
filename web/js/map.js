// Puts the scene together: the map, the road at the chosen place, and the two models beside it.
import * as THREE from "three";
import { calm, project, unproject } from "./geo.js";
import { createWorld } from "./world.js";
import { createRoad } from "./road.js";
import { createModel } from "./models.js";
import { sound } from "./sound.js";

export async function createMap(box, { states, history, assets, onPick, onHover, onStop, onStory }) {
  const world = createWorld(box, states, history, assets);
  const { scene, camera, controls, land, columns, uniforms, cam, canvas } = world;

  // both models turn with the camera, so Model A is always on the left and Model B on the right; the road stays still, so you can look around it
  const spot = new THREE.Group(), road = createRoad(assets, {
    skid(weather, pan) { if (weather === "snow") sound.play("whoosh", 0.3, pan, 0.62); else sound.play("skid", ["rain", "storm"].includes(weather) ? 0.12 : 0.2, pan, 0.85 + Math.random() * 0.25); },
    crash(power, pan) { sound.play("crash", 1.25 * power, pan * 0.7, power === 1 ? 1 : 0.9 + Math.random() * 0.35); if (cam.blur) cam.shake = Math.max(cam.shake, 0.75 * power); },
    horn() { sound.horn(); }, treefall() { sound.play("thunder2", 0.4, 0.4, 1.5); sound.play("crash", 0.35, 0.4, 0.5); cam.shake = Math.max(cam.shake, 0.3); }, thunder: () => sound.thunder() });
  const models = { a: createModel("a", -7.7, -2.6), b: createModel("b", 7.7, -2.6) };
  spot.add(road.root, models.a.root, models.b.root);
  road.root.scale.setScalar(1.45); spot.visible = false; scene.add(spot);

  world.simpler(road.simpler);

  const view = { open: false, grow: 0, crash: 0, near: false, pass: 3 };
  world.onFrame((dt, t) => {
    view.grow += ((view.open ? 1 : 0) - view.grow) * (calm ? 1 : Math.min(1, dt * 4));
    uniforms.uFocus.value.z = view.grow;
    spot.visible = view.grow > 0.02;
    spot.scale.setScalar(Math.max(0.001, view.grow));
    const turn = controls.getAzimuthalAngle();
    spot.rotation.y = turn; road.root.rotation.y = -turn; world.sun.target.position.copy(spot.position); uniforms.uDir.value.set(Math.sin(turn), Math.cos(turn));
    const away = camera.position.distanceTo(spot.position), near = view.open && away < 60; cam.near = view.grow * (1 - Math.min(1, Math.max(0, (away - 38) / 40)));
    if (near !== view.near) { view.near = near; sound.scene({ close: near }); }
    world.labels.classList.toggle("away", cam.blur > 0);         // no labels in the close shots of the crash
    if (near && !road.stopped() && (view.pass -= dt) < 0) { view.pass = 5 + Math.random() * 8; sound.play("passby", 0.16 + Math.random() * 0.1, Math.random() * 1.6 - 0.8, 0.88 + Math.random() * 0.3); }      // now and then a car is heard driving past
    road.frame(dt, t); models.a.frame(dt, t); models.b.frame(dt, t);
  });

  const closeUp = (seconds = 1.6) => {
    // far enough away that both models and their labels fit beside the panel
    const p = spot.position, free = box.clientWidth - (cam.wide ? 340 : 0), label = cam.wide ? 112 : 66;
    const h = box.clientHeight, high = cam.wide ? Math.min(32, 6.8 * h / Math.max(1, h / 2 - 165) - 2.4) : 0;       // room above the pillars on low screens
    const far = Math.max(21, high, h * 7.7 / (0.7677 * (free / 2 - label)) - 2.4);
    cam.touched = true; cam.blur = 0;
    world.fly(new THREE.Vector3(p.x, 2.7 + far * 0.29, p.z + far * 0.957), new THREE.Vector3(p.x, 2.7, p.z), seconds);
  };

  let width = box.clientWidth;
  addEventListener("resize", () => {                      // fit again when the window changes, but not while a phone scrolls
    if (box.clientWidth === width) return;
    width = box.clientWidth; cam.wide = width > 860;
    if (view.open && camera.position.distanceTo(spot.position) < 60) closeUp();
  });

  // ---------- mouse: hover shows details, a click (not a drag) picks a place ----------
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const aim = e => {
    const r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(mouse, camera);
  };
  canvas.addEventListener("webglcontextlost", onStop);     // the graphics card was reset or ran out of memory
  let pressed = null, lit = null;
  const light = m => { if (lit === m) return; lit?.material[0].emissive.set("#000000"); lit = m; lit?.material[0].emissive.set("#16365c"); };
  canvas.addEventListener("pointerdown", e => { pressed = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", e => {
    if (!pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 5) return;
    aim(e);
    if (view.open && ray.intersectObjects([models.a.pillar, models.b.pillar, road.base])[0]) return;    // a click on the road scene is not a new place
    const hit = ray.intersectObjects(land.children)[0];
    if (hit) { const [lat, lng] = unproject(hit.point.x, -hit.point.z); onPick({ lat, lng, state: hit.object.userData.name }); }
  });
  canvas.addEventListener("pointermove", e => {
    if (e.buttons) return onHover(null);
    aim(e);
    const p = view.open && ray.intersectObjects([models.a.pillar, models.b.pillar])[0];
    light(ray.intersectObjects(land.children)[0]?.object || null);
    if (p) return onHover({ model: p.object.userData.model, x: e.clientX, y: e.clientY });
    const c = ray.intersectObject(columns)[0], cell = c && history[c.instanceId];
    if (!cell) return onHover(null);
    const [x, y] = project(cell[0], cell[1]);
    const dx = x - spot.position.x, dz = -y - spot.position.z, dir = uniforms.uDir.value;
    const cleared = view.open && (Math.hypot(dx, dz) < 13 || dx * dir.x + dz * dir.y > 4);       // columns lowered around the road
    onHover(cleared ? null : { cell, x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener("pointerleave", () => { light(null); onHover(null); });

  const straightDown = new THREE.Vector3(0, -1, 0), wait = ms => new Promise(done => setTimeout(done, ms));
  world.hold(true); spot.visible = road.root.visible = true; world.setLight(19, "clear"); road.set({ name: "California", road: "local", flags: "crossing,stop,railway,junction,station,amenity,give_way,no_exit,roundabout,traffic_calming,bump,traffic_signal" }); road.rehearse(); await world.compile(); spot.visible = false; await world.compile(); spot.visible = true;
  for (const weather of ["storm", "snow", "fog", "clear"]) { road.set({ weather, dark: weather === "clear" ? 0 : 1 }); world.look(new THREE.Vector3(-2, 4, 10), new THREE.Vector3(0, 1, 0)); await wait(0); }
  road.reset(); road.set({ road: "highway", flags: "" }); spot.visible = false; world.hold(false);
  return {
    start() {                                             // leaves the opening view
      world.showPanel(); const o = world.overview(); world.fly(o.to, o.look, 2.2);
    },
    whole() { cam.touched = true; const o = world.overview(); world.fly(o.to, o.look); },
    stateAt(lat, lng) {
      const [x, y] = project(lat, lng); ray.set(new THREE.Vector3(x, 20, -y), straightDown);
      return ray.intersectObjects(land.children)[0]?.object.userData.name || null;
    },
    setPlace(lat, lng, name, fly = true) {
      const [x, y] = project(lat, lng);
      spot.position.set(x, 0, -y); uniforms.uFocus.value.x = x; uniforms.uFocus.value.y = -y;
      road.set({ name }); road.root.visible = true;
      if (fly) { view.open = true; view.grow = Math.min(view.grow, 0.05); closeUp(); sound.play("whoosh", 0.35); }
    },
    setConditions({ weather, hour, road: type, flags }) {
      const { dark, night } = world.setLight(hour, weather);
      road.set({ weather, road: type, flags, dark }); sound.scene({ weather, night, road: type });
    },
    async accident() {                                    // a close shot of the crash, then back out while both models think
      if (!view.open || camera.position.distanceTo(spot.position) > 60) { view.open = true; closeUp(); }
      models.a.reset(); models.b.reset(); road.reset();
      const id = ++view.crash, info = road.prepare(); onStory(info.text); await world.arrived();      // nobody should miss the crash while the camera is still flying
      if (id !== view.crash) return;
      const p = spot.position, wide = cam.wide ? 1 : 1.5; let fx = info.x * 1.45; const from = fx < -1 ? -1 : 1, shot = (x, y, z, look, s) => world.fly(new THREE.Vector3(p.x + fx + x * wide, y * wide, p.z + z * wide), new THREE.Vector3(p.x + fx, look, p.z), s), far = Math.max(0, fx) * 0.75;      // looks at the place where the cars will meet
      if (!calm) { cam.blur = 1; shot(-3.1 * from, 2.6, 7.8, 1.0, 1.3); await wait(Math.max(0, 1600 - info.first * 1000)); if (id !== view.crash) return; }
      await road.accident(); if (id !== view.crash) return;
      uniforms.uWave.value.set(p.x, p.z, 0); cam.shake = 0.75; models.a.think(true); models.b.think(true);
      if (!calm) { fx = info.end * 1.45; shot((2.3 - far) * from, 2.4, 7.1, 0.9, info.hold / 1000 + 0.3); await wait(info.hold); if (id !== view.crash) return; }
      road.normalSpeed(); road.help(); sound.siren(true); sound.think(true); sound.play("whoosh", 0.3); closeUp(1.5);
      if (!calm) await world.arrived();
    },
    showAnswers(a, b) { sound.think(false); sound.answer(a.severity, b.severity); models.a.answer(a); models.b.answer(b); },
    clearAnswers() { view.crash++; onStory(""); if (cam.blur) closeUp(); sound.think(false); sound.siren(false); road.reset(); models.a.reset(); models.b.reset(); },
  };
}
