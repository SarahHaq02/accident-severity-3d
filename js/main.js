import { SEVERITY, STATE_CODES, probRows } from "./config.js";
import { predict, predictDay } from "./api.js";
import { createRing, clock, time } from "./ring.js";
import { loadReal } from "./real.js";
import { createMap } from "./map.js";
import { showFindings } from "./findings.js";
import { loadAssets } from "./assets.js";
import { sound } from "./sound.js";
import { calm } from "./geo.js";

const $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
const load = name => fetch(`data/${name}.json`).then(r => { if (!r.ok) throw new Error(`data/${name}.json is missing`); return r.json(); });

const ROADS = { local: "Street", highway: "Highway", interstate: "Interstate" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const FLAGS = { traffic_signal: "Traffic signal", crossing: "Crossing", stop: "Stop sign", railway: "Railway", junction: "Junction", station: "Station",
  amenity: "Shops or amenities", give_way: "Give way", no_exit: "No exit", roundabout: "Roundabout", traffic_calming: "Traffic calming", bump: "Speed bump" };
const NUMBERS = { temperature: ["Temperature (F)", -40, 125], humidity: ["Humidity (%)", 0, 100], pressure: ["Pressure (in)", 20, 32],
  visibility: ["Visibility (mi)", 0, 50], wind_speed: ["Wind (mph)", 0, 100], precipitation: ["Rain or snow (in)", 0, 5] };

const CLOUD = '<path d="M7 17h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.4 9 4 4 0 0 0 7 17Z"/>', HIGH_CLOUD = '<path d="M7 14h9.5a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 7.4 6 4 4 0 0 0 7 14Z"/>';
const ICONS = { clear: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>', cloudy: CLOUD, rain: HIGH_CLOUD + '<path d="m8 17-1 3M12 17l-1 3M16 17l-1 3"/>',
  storm: HIGH_CLOUD + '<path d="m13 12-3 5h4l-2 4"/>', snow: HIGH_CLOUD + '<path d="M8 18h.01M12 17h.01M16 18h.01M10 21h.01M14 21h.01"/>', fog: '<path d="M4 8h12M7 12h13M4 16h10M17 16h3"/>' };
const icon = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const cap = s => s[0].toUpperCase() + s.slice(1), sure = r => `${Math.round(r.probabilities[r.severity - 1] * 100)}%`;
const pick = list => list[Math.floor(Math.random() * list.length)];
const radios = (name, items, chosen) => items.map(([v, text]) =>
  `<label><input type="radio" name="${name}" value="${v}" ${v === chosen ? "checked" : ""}><span>${text}</span></label>`).join("");
const value = name => document.querySelector(`input[name=${name}]:checked`).value;
const choose = (name, v) => { document.querySelector(`input[name=${name}][value=${v}]`).checked = true; };
const flags = () => all("#flags input:checked").map(i => i.value);

const place = { lat: 40.75, lng: -73.98, state: "New York" }, touch = matchMedia("(pointer: coarse)").matches;
let map, presets, cells, ring, answers = null, run = 0, soon = 0, busy = false, realShown = "";

// ---------- small parts of the page ----------
function live(state, text) { $("live").className = `live ${state}`; $("live").lastElementChild.textContent = text; }
function say(text, error = false) { $("status").textContent = text; $("status").className = `toast${error ? " error" : ""}`; }
function showSound() { $("sound").setAttribute("aria-pressed", sound.on); $("sound").title = sound.on ? "Turn the sound off" : "Turn the sound on"; }
function menu(id) {                                       // opens one menu above the bar and closes the others
  for (const b of all("[data-menu]")) b.setAttribute("aria-expanded", b.dataset.menu === id);
  for (const m of all(".menu")) m.hidden = m.id !== id;
}
function showPlace(state) { place.state = state; $("place-name").textContent = state; }
function showConditions() {                               // the report card, the hour on the dial, and the sky of this place and month around it
  const h = +$("hour").value, t = time(h), w = value("weather"), list = flags(), road = ROADS[value("road")], wd = DAYS[+$("weekday").value].slice(0, 3), m = +$("month").value;
  $("hour-text").textContent = t;
  $("f-when").textContent = `${t}, ${wd}, ${MONTHS[m - 1]}`;
  $("f-weather").textContent = cap(w);
  $("f-road").innerHTML = `${road}${list.length ? `<small>, ${list.length} nearby</small>` : ""}`;      // what is marked nearby is chosen in the same menu as the road
  $("f-cond").textContent = `${cap(w)}, ${road}, ${t}`;
  ring.paintSky(m, place.lat); if (!day.on) { ring.set(h); $("ring-time").textContent = t; map?.globe.setClock(h, true); dayNote(); }
  showReal();
}
function showResult(state) {                              // the assessment on the report: both answers, or three dots while the models work
  const badge = (n, title) => `<b class="badge" style="background:${SEVERITY[n - 1].color}" title="${title}">${n}</b>`, none = title => `<b class="badge none" title="${title}">–</b>`;
  for (const id of ["a", "b"]) {
    const r = answers?.[id], box = $(`out-${id}`); box.parentElement.disabled = !r;
    box.innerHTML = r ? badge(r.severity, `${SEVERITY[r.severity - 1].name}, ${sure(r)} sure`) : state === "wait" ? '<span class="wait"><i></i><i></i><i></i></span>' : none("No answer yet");
  }
  const c = cellAt(place.lat, place.lng), most = c && [1, 2, 3].reduce((m, i) => (c[4 + i] > c[4 + m] ? i : m), 0);      // the past accidents of this part of the map: the most common severity
  $("out-past").innerHTML = c ? badge(most + 1, `${SEVERITY[most].name}, ${Math.round(c[4 + most] * 100)}% of ${c[2].toLocaleString("en-US")} accidents`) : none("Few accidents here"); $("out-past").parentElement.disabled = !answers || !c;
  if (!answers) { if (!$("model-menu").hidden) menu(""); return; }
  $("model-menu").innerHTML = ["a", "b"].map(id => { const r = answers[id]; return `<div class="answer"><h3><i class="sample ${id}"></i>Model ${id.toUpperCase()}</h3><p class="big">${r.severity} <small>${SEVERITY[r.severity - 1].name}</small></p>${probRows(r.probabilities)}<p class="muted">Average severity ${r.expected_severity.toFixed(2)}</p></div>`; }).join("")
    + (c ? `<div class="answer past"><h3><i class="sample past"></i>Past accidents here</h3><p class="big">${c[3].toFixed(2)} <small>average</small></p>${probRows(c.slice(4))}<p class="muted">${c[2].toLocaleString("en-US")} accidents, 2016–2023</p></div>` : "");
  $("model-menu").classList.toggle("three", !!c);
}
function showHint(view) {
  $("hint").innerHTML = view === "road" ? `<span class="key">${SEVERITY.map((s, i) => `<span><i style="background:${s.color}"></i>${i + 1} ${s.name}</span>`).join("")}</span>`
    : touch ? "Drag to rotate · Pinch to zoom · Tap a place" : "Drag to rotate · Scroll to zoom · Click a place";
}
function setBusy(on) { busy = on; $("go").disabled = $("random").disabled = $("witness").disabled = on; }

// ---------- asking the models ----------
const inputs = () => [place.lat, place.lng, +$("month").value, +$("weekday").value, +$("hour").value, value("weather"), value("road"), flags(), ...Object.keys(NUMBERS).map(k => Number($(k).value))];

// answers for whole hours are kept while the other conditions stay the same: they fill the dial, and dragging the sun back to them needs no new question
const keyOf = () => JSON.stringify(inputs().filter((_, i) => i !== 4));
const known = () => { const h = +$("hour").value; return h % 1 === 0 && day.key === keyOf() ? day.hours[h] : null; };
function remember(h, r) {
  if (h % 1 || day.on) return; if (day.key !== keyOf()) { day.key = keyOf(); day.hours = Array(24).fill(null); }
  day.hours[h] = { hour: h, model_a: r.model_a, model_b: r.model_b }; ring.draw(day.hours); dayNote();
}

function forget() {                                       // the inputs changed, so the old answer no longer fits
  answers = null; run++; clearTimeout(soon); setBusy(false); say(""); $("verdict").hidden = true; map.clearAnswers();
  if (day.key !== keyOf()) { day.key = keyOf(); day.hours = Array(24).fill(null); ring.draw(day.hours); dayNote(); }
  const above = !map.down(); showResult(above ? "wait" : ""); if (above) { if (known()) look(); else soon = setTimeout(look, 380); }
}

// on the globe the models answer by themselves after every change; if the Space was asleep, the page keeps trying while it wakes up
async function look(tries = 0) {
  const id = run, k = known(); if (k) { answers = { a: k.model_a, b: k.model_b }; map.showArcs(answers.a, answers.b); showResult(); return live("ready", "Models ready"); }
  showResult("wait"); live("ask", "Asking the models"); if (!$("panel").checkValidity()) { showResult(""); return live("off", "Check the exact values"); }
  try {
    const h = +$("hour").value, r = await predict(inputs()); if (id !== run) return;
    answers = { a: r.model_a, b: r.model_b }; map.showArcs(answers.a, answers.b); remember(h, r); showResult(); say(""); live("ready", "Models ready");
  } catch (err) {
    if (id !== run) return;
    if (tries < 14 && /waking|reach|too long|error 5/.test(err.message)) { live("ask", "Waking the models"); if (tries) say("The models are waking up. This can take two minutes."); soon = setTimeout(() => { if (id === run) look(tries + 1); }, 6000); return; }
    showResult(""); live("off", "No answer"); say(err.message, true);
  }
}

// ---------- Watch the crash: the accident on the round platform, then both models answer over the traffic jam ----------
async function ask(e) {                                   // fall down to the road, play the accident and ask both models again
  e?.preventDefault(); if (busy) return; closeDay();
  clearTimeout(soon); const id = ++run; menu(""); setBusy(true); say(""); $("verdict").hidden = true; live("ask", "Asking the models"); answers = null; showResult("wait");
  try {
    const h = +$("hour").value, [r] = await Promise.all([predict(inputs()), map.accident()]);      // the crash plays while the API is working
    if (id !== run) return;                               // a newer request has replaced this one
    answers = { a: r.model_a, b: r.model_b }; const c = cellAt(place.lat, place.lng); map.showAnswers(answers.a, answers.b, c); remember(h, r); showResult(); live("ready", "Models ready");
    $("verdict").innerHTML = `${answers.a.severity === answers.b.severity ? `Both models say severity ${answers.a.severity}` : `The models disagree: A says ${answers.a.severity}, B says ${answers.b.severity}`}<small>Lines over the queue: the delay each answer means, from 1 (short) to 4 (long).${c ? " White columns: past accidents here." : ""}</small>`;
    $("verdict").hidden = false; $("story").hidden = true;
  } catch (err) {
    if (id !== run) return;
    map.clearAnswers(); showResult(""); live("off", "No answer"); say(err.message, true);
  } finally {
    if (id === run) setBusy(false);
  }
}

// ---------- LIVE, the street view: you stand at the roadside, the accident happens in front of you, then both models answer ----------
const DELAY = ["Short delay expected", "Moderate delay expected", "Long delay expected", "Very long delay expected"];      // what each severity means in the data: how long the traffic is held up
const SKY = { clear: "clear sky", cloudy: "clouds", rain: "rain", storm: "a storm", snow: "snow", fog: "fog" };
const scene = { shown: -1 };      // the accident whose result is on the screen
async function witness(again = false) {                   // again: Replay, which may start while the last accident is still playing
  if ((busy && !again) || !$("panel").reportValidity()) return; closeDay();
  clearTimeout(soon); const id = ++run; menu(""); setBusy(true); say(""); $("verdict").hidden = $("story").hidden = true; live("ask", "Asking the models"); answers = null; showResult("wait"); street("watch");
  try {
    const h = +$("hour").value, asking = predict(inputs()).then(r => {      // the accident plays while the models work; their answer can be seen as soon as it comes
      if (id === run) { answers = { a: r.model_a, b: r.model_b }; remember(h, r); showResult(); live("ready", "Models ready"); $("street-see").disabled = false; }
    });
    asking.catch(() => {});                               // the accident goes on even if the models fail
    const info = await map.witness({ ready: info => street("play", { info }), hit: impact }); if (id !== run || !info) return;
    if (!answers) $("street-see").textContent = "Asking the models";
    await asking; reveal(id);
  } catch (err) {
    if (id !== run) return;
    showResult(""); live("off", "No answer"); street("error", { text: err.message });
  } finally {
    if (id === run) setBusy(false);
  }
}
function reveal(id) {                                     // the result: when help arrives, or earlier with "See the result"; once for each accident
  if (id !== run || !answers || scene.shown === id) return; scene.shown = id;
  const c = cellAt(place.lat, place.lng); map.showAnswers(answers.a, answers.b, c); street("done", { c });
}
function impact(spot) {                                   // the first hit: a short flash of light where the cars meet
  if (calm || !spot.seen) return; const f = $("flash"); f.style.left = `${spot.x}px`; f.style.top = `${spot.y}px`; f.classList.remove("on"); void f.offsetWidth; f.classList.add("on");
}
function street(state, { info = null, c = null, text = "" } = {}) {      // the screens of the street view: the accident with its caption, then the result
  const on = state !== "off"; document.body.classList.toggle("street", on); $("street").hidden = !on; clearTimeout(street.hint);
  if (!on) return;
  const card = $("street-card"), playing = $("street-play"), hint = $("street-hint");
  if (state === "watch") {                                // coming down through the clouds: only the way back shows
    playing.hidden = card.hidden = true; return;
  }
  if (state === "play") {                                 // set behind the clouds: what happens and where
    $("street-story").textContent = info.text;
    $("street-where").textContent = `${place.state}, ${time(+$("hour").value)}, ${SKY[value("weather")]} on the ${ROADS[value("road")].toLowerCase()}`;
    const see = $("street-see"); see.textContent = "See the result"; see.disabled = !answers;
    playing.hidden = false; card.hidden = true;
    hint.textContent = touch ? "Drag to look around" : "Drag to look around · W A S D to walk · Scroll to zoom"; hint.classList.add("on"); street.hint = setTimeout(() => hint.classList.remove("on"), 7000);
    return;
  }
  playing.hidden = true; hint.classList.remove("on");
  if (state === "error") { $("street-title").textContent = "The models did not answer"; $("street-note").textContent = text; $("street-answers").innerHTML = ""; card.hidden = false; return; }
  const { a, b } = answers, most = c && [1, 2, 3].reduce((m, i) => (c[4 + i] > c[4 + m] ? i : m), 0);
  const boxes = pick => `<div class="boxes" role="img" aria-label="${pick ? `Severity ${pick} of 4` : "No severity"}">${[1, 2, 3, 4].map(k => (k === pick ? `<span class="on" style="background:${SEVERITY[k - 1].color}">${k}</span>` : `<span>${k}</span>`)).join("")}</div>`;
  const group = (id, name, pick, note) => `<div class="pick ${id}"><h4><i></i>${name}</h4>${boxes(pick)}<p>${note}</p></div>`;
  $("street-title").textContent = a.severity === b.severity ? `Both models say ${a.severity}, ${SEVERITY[a.severity - 1].name.toLowerCase()}` : `The models disagree: ${a.severity} and ${b.severity}`;
  $("street-note").textContent = "Severity means the effect on traffic, not injuries.";
  $("street-answers").innerHTML = group("a", "Model A, MARBLE", a.severity, `${DELAY[a.severity - 1]}, ${sure(a)} sure`) + group("b", "Model B, CNN-BiLSTM", b.severity, `${DELAY[b.severity - 1]}, ${sure(b)} sure`)
    + group("past", "Past accidents here", c ? most + 1 : 0, c ? `${Math.round(c[4 + most] * 100)}% of ${c[2].toLocaleString("en-US")} accidents` : "Few accidents here");
  card.hidden = false;
}

async function goUp() {
  if (!map.down()) return;
  menu(""); say(""); if (busy) forget(); $("verdict").hidden = $("story").hidden = true; const id = run;
  if (answers) map.showArcs(answers.a, answers.b);
  const rising = map.rise(); setTimeout(() => street("off"), 420); await rising; street("off"); if (!answers && id === run) look();      // the street display goes once the clouds cover the picture
}

// ---------- the whole day: the sun goes round once while both models answer for every full hour ----------
const day = { on: false, id: 0, hours: Array(24).fill(null), key: "", start: 0, t: 0, playing: false, shown: -1, stop: null, prev: 0 }, HOUR = 0.7;      // HOUR: seconds per hour once every hour is known
const ready = () => { let n = 0; while (n < 24 && day.hours[(day.start + n) % 24]) n++; return n; };      // hours known in a row from the first one
function showPlay() { const on = day.on && day.playing, label = !day.on ? "Play every hour of the day" : on ? "Pause" : "Play"; $("day-play").dataset.playing = on; $("day-play").setAttribute("aria-label", label); $("day-play").title = label; }
function dayNote() {
  const known = day.hours.filter(Boolean).length, split = day.hours.filter(r => r && r.model_a.severity !== r.model_b.severity).length, n = ready();
  $("day-note").textContent = day.on && n < 24 ? `Asking the models about ${clock(day.start + n)}: ${n} of 24 hours`
    : known === 24 ? (split ? `The models disagree in ${split} of 24 hours` : "The models agree at every hour")
    : known ? `${known} of 24 hours known. Press play for all of them.` : "Drag the sun to change the hour";
}

async function openDay() {
  if (day.on) return closeDay();
  if (busy || map.down()) return;
  if (!$("panel").checkValidity()) return menu("cond-menu");
  menu(""); say(""); clearTimeout(soon); run++;            // an answer still on its way for one hour is no longer needed
  const id = ++day.id, stop = new AbortController(), start = Math.floor(+$("hour").value) % 24, values = inputs(), same = day.key === keyOf(); values[4] = start;
  Object.assign(day, { on: true, hours: same ? day.hours : Array(24).fill(null), key: keyOf(), start, t: start, playing: true, shown: -1, stop, prev: performance.now() });
  document.body.classList.add("day"); ring.mode(true); $("day-close").hidden = false; ring.draw(day.hours); showPlay(); dayNote();
  live("ask", "Asking about every hour"); sound.play("whoosh", 0.2); requestAnimationFrame(step);
  try {
    await predictDay(values, r => { if (id !== day.id) return; day.hours[r.hour] = r; ring.draw(day.hours); dayNote(); }, stop.signal);
    if (id === day.id) live("ready", "Models ready");
  } catch (err) {
    if (id !== day.id || err.name === "AbortError") return;
    live("off", "No answer"); say(err.message, true); $("day-note").textContent = "No answer. Close this and try again.";
  }
}

function closeDay() {                                     // the hour shown last stays chosen, with its answers
  if (!day.on) return;
  day.on = false; day.id++; day.stop.abort(); document.body.classList.remove("day"); ring.mode(false); ring.hover(null); $("day-close").hidden = true; showPlay();
  const r = day.hours[day.shown]; if (r) { answers = { a: r.model_a, b: r.model_b }; map.showArcs(answers.a, answers.b, { grow: false }); showResult(); }
  showConditions(); conditions(); if (answers) live("ready", "Models ready"); else if (!map.down()) look();
}

function step(time) {
  if (!day.on) return; requestAnimationFrame(step);
  const dt = Math.min(0.1, (time - day.prev) / 1000), n = ready(); day.prev = time; if (!n) return;
  if (day.playing) {                                      // while hours are still coming, the time-lapse slows down before the last known one and waits there
    const gone = (day.t - day.start + 24) % 24, speed = n === 24 ? 1 / HOUR : Math.min(1 / HOUR, Math.max(0, n - 1 - gone) * 2.5);
    day.t = (day.t + speed * dt) % 24;
  }
  showHour(day.t);
}

function showHour(t) {                                    // the sun and the beams move smoothly; the bar shows the nearest full hour
  const i = Math.floor(t) % 24, f = t - Math.floor(t), A = day.hours[i]; if (!A) return;
  const B = day.hours[(i + 1) % 24] || A, near = day.hours[Math.round(t) % 24] || A, mid = (p, q) => p + (q - p) * f;
  const ea = mid(A.model_a.expected_severity, B.model_a.expected_severity), eb = mid(A.model_b.expected_severity, B.model_b.expected_severity);
  map.sunAt(t); map.showArcs({ ...near.model_a, expected_severity: ea }, { ...near.model_b, expected_severity: eb }, { grow: false }); ring.set(t); $("ring-time").textContent = time(t); map.globe.setClock(t, false);
  if (Math.floor(t) !== Math.floor(day.prevT ?? -1)) { day.prevT = t; showReal(); }
  if (near.hour !== day.shown) { day.shown = near.hour; answers = { a: near.model_a, b: near.model_b }; $("hour").value = near.hour; showConditions(); showResult(); }
}

function setHour(t) {                                    // the sun dragged round the dial outside the time-lapse: the hour of the accident changes in half hours
  const h = (Math.round(t * 2) / 2) % 24; if (h === +$("hour").value) return;
  $("hour").value = h; sound.play("click", 0.2); showConditions(); forget(); conditions();
}
function showReal() {                                     // under the dial: how many real accidents happened in the hour shown
  if ($("real").hidden || !map) return;
  const h = day.on ? Math.floor(day.t) : +$("hour").value, y = +$("real-year").value, key = `${h}|${y}|${place.lat}|${place.lng}`; if (key === realShown) return;
  const c = map.globe.countAccidents(h, y); if (!c) return; realShown = key;
  $("real-count").innerHTML = `<b>${c.real.toLocaleString("en-US")}</b> real accidents in this hour across the US, ${y < 0 ? "2016 to 2023" : 2016 + y}<small>One dot for every ${Math.round(c.ratio)}, at its own place and time</small>`;
}

function seek(t) {                                        // a click or a drag on the strip, or the arrow keys: only hours that have an answer
  const n = ready(); if (!n) return;
  let gone = ((t - day.start) % 24 + 24) % 24; if (n < 24 && gone > n - 1) gone = 24 - gone < gone - (n - 1) ? 0 : n - 1;
  day.t = (day.start + gone) % 24; day.playing = false; showPlay(); showHour(day.t);
}

// ---------- choosing ----------
const cellAt = (lat, lng) => cells.find(c => Math.abs(c[0] - lat) <= 0.27 && Math.abs(c[1] - lng) <= 0.27);
function hover(h) {
  const tip = $("tip"); if (!h) { tip.hidden = true; return; }
  const c = cellAt(h.lat, h.lng); tip.innerHTML = `<b>${h.state}</b>${c ? `${c[2].toLocaleString("en-US")} past accidents here<br>Average severity ${c[3].toFixed(2)}` : "Few past accidents here"}`;
  tip.hidden = false; tip.style.left = `${Math.min(h.x + 16, innerWidth - 230)}px`; tip.style.top = `${h.y + 16}px`;
}
function fillNumbers() { for (const [k, v] of Object.entries(presets[value("weather")])) $(k).value = v; }
const conditions = () => map.setConditions({ weather: value("weather"), hour: +$("hour").value, month: +$("month").value, road: value("road"), flags: flags().join(",") });
async function goTo(lat, lng, state) {
  closeDay(); Object.assign(place, { lat, lng }); showPlace(state); forget(); await map.setPlace(lat, lng, state, STATE_CODES[state] || "", { hidden: true }); realShown = ""; showConditions(); conditions();
}
async function randomAccident() {
  closeDay(); let cell, state;
  do { cell = pick(cells); state = map.stateAt(cell[0], cell[1]); } while (!state);
  const month = 1 + Math.floor(Math.random() * 12), cold = month < 4 || month > 10;
  choose("weather", pick(Object.keys(presets).filter(w => w !== "snow" || cold))); choose("road", pick(Object.keys(ROADS)));      // no snow in summer
  $("month").value = month; $("weekday").value = Math.floor(Math.random() * 7); $("hour").value = Math.floor(Math.random() * 48) / 2;
  all("#flags input").forEach(i => { i.checked = Math.random() < 0.12; });
  menu(""); fillNumbers(); showConditions(); const down = map.down(); await goTo(cell[0], cell[1], state); if (down) { if (map.street()) witness(true); else ask(); }      // down on the road the new accident plays at once
}

// ---------- start ----------
async function start() {
  const [states, history, p, assets, real] = await Promise.all([load("states"), load("history"), load("presets"), loadAssets(k => { $("load").style.transform = `scaleX(${k})`; }),
    loadReal().catch(() => null), Promise.all(["700 66px Overpass", "600 16px Geist", "500 13px 'Geist Mono'"].map(f => document.fonts?.load(f).catch(() => {})))]);
  presets = p; cells = history; $("intro-note").textContent = "Preparing the scene";
  $("weather").innerHTML = radios("weather", Object.keys(presets).map(w => [w, icon(ICONS[w]) + cap(w)]), "clear");
  $("road").innerHTML = radios("road", Object.entries(ROADS), "highway");
  $("month").innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}" ${i === 11 ? "selected" : ""}>${m}</option>`).join("");      // the site opens on a December evening at 5:30 pm, so the sunset line crosses the United States on the first view
  $("weekday").innerHTML = DAYS.map((d, i) => `<option value="${i}" ${i === 5 ? "selected" : ""}>${d}</option>`).join("");
  $("flags").innerHTML = Object.entries(FLAGS).map(([k, t]) => `<label><input type="checkbox" value="${k}"><span>${t}</span></label>`).join("");
  $("numbers").innerHTML = Object.entries(NUMBERS).map(([k, [t, lo, hi]]) => `<label>${t}<input id="${k}" type="number" step="any" min="${lo}" max="${hi}" required></label>`).join("");

  ring = createRing($("day-ring"), { tip: $("day-tip"), table: $("day-table"), onSeek: t => (day.on ? seek(t) : setHour(t)) });
  $("real-year").innerHTML = `<option value="-1">All years</option>` + (real?.info.years || []).map((y, i) => `<option value="${i}">${y}${y === 2023 ? " (to March)" : ""}</option>`).join("");
  document.querySelector(".real-key").innerHTML = SEVERITY.map((s, i) => `<span><i style="background:${s.color}"></i>${i + 1} ${s.name}</span>`).join("");
  if (!real) $("past").hidden = true;
  map = await createMap($("scene"), { states, real, assets, onHover: hover,
    onPick: p => { if (!all(".menu").every(m => m.hidden)) return menu(""); if (busy) return; if (!p.state) return say("Choose a place inside the United States. The data has no accidents here."); hover(null); goTo(p.lat, p.lng, p.state); },
    onStory(text) { $("story").textContent = text; $("story").hidden = !text; },
    onView(v) { document.body.dataset.view = v; showHint(v); },
    onStop() { say("The 3D picture stopped. Refresh the page to start it again.", true); $("intro-note").textContent = "The 3D picture stopped. Refresh the page to start it again."; } });

  // states with their number of past accidents; a click goes to the busiest half-degree cell
  const total = {}, busiest = {};
  for (const c of cells) { const s = map.stateAt(c[0], c[1]); if (!s) continue; total[s] = (total[s] || 0) + c[2]; if (!busiest[s] || c[2] > busiest[s][2]) busiest[s] = c; }
  $("states").innerHTML = Object.keys(total).sort().map(s => `<button type="button" data-state="${s}"><b>${STATE_CODES[s] || ""}</b><span>${s}</span><small>${total[s].toLocaleString("en-US")}</small></button>`).join("");
  $("states").addEventListener("click", e => { const s = e.target.closest("button")?.dataset.state; if (!s) return; menu(""); goTo(busiest[s][0], busiest[s][1], s); });

  fillNumbers(); showConditions(); showPlace("New York"); await map.setPlace(place.lat, place.lng, "New York", "NY", { fly: false }); conditions(); showHint("space"); showResult("wait"); showSound();

  all("[data-day]").forEach(b => b.addEventListener("click", () => { menu(""); if (!day.on) openDay(); }));
  $("day-play").addEventListener("click", () => { sound.play("click", 0.4); if (!day.on) return openDay(); if (!ready()) return; day.playing = !day.playing; day.prev = performance.now(); showPlay(); });
  $("day-close").addEventListener("click", () => { sound.play("click", 0.4); closeDay(); });
  $("day-view").addEventListener("click", () => { const table = $("day-view").getAttribute("aria-pressed") !== "true"; $("day-view").setAttribute("aria-pressed", table); $("day-table").hidden = !table; ring.draw(); });
  $("real-year").addEventListener("change", () => { map.globe.accidentYear(+$("real-year").value); showReal(); });
  $("panel").addEventListener("submit", ask);
  $("panel").addEventListener("invalid", e => { menu("cond-menu"); e.target.closest("details").open = true; }, true);      // a wrong number may be inside a closed menu: open it
  $("random").addEventListener("click", randomAccident);
  $("street-again").addEventListener("click", () => witness(true)); $("street-leave").addEventListener("click", goUp); $("street-new").addEventListener("click", goUp);
  $("street-see").addEventListener("click", () => reveal(run)); $("witness").addEventListener("click", () => witness()); $("up").addEventListener("click", goUp);
  all("[data-go]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); goUp(); }));
  all("[data-menu]").forEach(b => b.addEventListener("click", () => { sound.play("click", 0.5); const open = b.getAttribute("aria-expanded") !== "true"; menu(open ? b.dataset.menu : ""); if (open && b.dataset.open) $(b.dataset.open).open = true; }));
  addEventListener("keydown", e => { if (e.key !== "Escape") return; if (map.street()) return goUp(); if (all(".menu").every(m => m.hidden)) closeDay(); else menu(""); });
  addEventListener("pointerdown", e => { sound.start(); if (!e.target.closest(".card") && e.target.tagName !== "CANVAS") menu(""); });      // browsers allow sound only after a click
  $("nearer").addEventListener("click", () => map.zoom(0.72)); $("farther").addEventListener("click", () => map.zoom(1.38)); $("centre").addEventListener("click", () => map.home());
  $("past").addEventListener("click", () => { const on = $("past").getAttribute("aria-pressed") !== "true"; $("past").setAttribute("aria-pressed", on); map.globe.accidents(on); $("real").hidden = !on; realShown = ""; showReal(); sound.play("whoosh", 0.25); });
  $("sound").addEventListener("click", () => { sound.toggle(); showSound(); sound.play("click", 0.6); });
  const clean = on => { document.body.classList.toggle("clean", on); const b = $("clean"); b.setAttribute("aria-pressed", on); b.setAttribute("aria-label", on ? "Show the panels" : "Hide the panels"); b.title = on ? "Show the panels (H)" : "Hide the panels (H)"; };      // a clean picture: the globe, the platform or the street without panels
  $("clean").addEventListener("click", () => { sound.play("click", 0.4); clean(!document.body.classList.contains("clean")); });
  addEventListener("keydown", e => { if (e.key.toLowerCase() !== "h" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, select, textarea")) return; clean(!document.body.classList.contains("clean")); });
  if (document.fullscreenEnabled) $("full").addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())); else $("full").hidden = true;
  addEventListener("scroll", () => {                      // marks the part of the page you are reading
    document.body.classList.toggle("scrolled", scrollY > innerHeight * 0.55); document.body.classList.toggle("lifted", scrollY > 2);
    const here = ["globe", "results", "method"].filter(id => $(id).getBoundingClientRect().top < innerHeight * 0.4).pop();
    all("nav a").forEach(a => { if (a.hash === `#${here}`) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  }, { passive: true });
  $("cond-menu").addEventListener("input", e => {
    closeDay();                                           // the day was asked for the old conditions
    if (e.target.name === "weather") fillNumbers();
    if (e.target.type !== "range" && e.target.type !== "number") sound.play("click", 0.5);
    showConditions(); forget(); conditions();
  });
  document.body.classList.add("ready"); look();
  if (calm) fly(); else { map.opening(); $("fly").hidden = false; }      // the opening waits for Fly to Earth; without animations the page starts on the Earth
  $("fly").addEventListener("click", fly);
  addEventListener("keydown", e => { if (!document.body.classList.contains("flown") && ["Enter", "Escape", " "].includes(e.key)) { e.preventDefault(); fly(e); } });
}

async function fly(e) {                                 // e: the click or key; without one (reduced motion) there is no sound, as a browser allows sound only after a click                                    // from the solar system to the Earth: the panels take their places first, so the camera flies to the right spot
  if (document.body.classList.contains("flown")) return;
  document.body.classList.add("flown"); $("intro").inert = true; if (e) { sound.start(); sound.play("whoosh", 0.45, 0, 0.8); }
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  await map.arrive();
}

start().catch(err => { $("intro-note").textContent = `The page could not load: ${err.message}`; $("intro").classList.add("stopped"); });
load("metrics").then(showFindings).catch(() => { $("summary").textContent = "The comparison numbers could not be loaded."; });
