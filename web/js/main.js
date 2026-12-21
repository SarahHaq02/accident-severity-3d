import { SEVERITY, probRows } from "./config.js";
import { predict } from "./api.js";
import { createMap } from "./map.js";
import { showFindings } from "./findings.js";
import { loadAssets } from "./assets.js";
import { sound } from "./sound.js";

const $ = id => document.getElementById(id);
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
const cap = s => s[0].toUpperCase() + s.slice(1);
const pick = list => list[Math.floor(Math.random() * list.length)];
const radios = (name, items, chosen) => items.map(([v, text]) =>
  `<label><input type="radio" name="${name}" value="${v}" ${v === chosen ? "checked" : ""}><span>${text}</span></label>`).join("");
const value = name => document.querySelector(`input[name=${name}]:checked`).value;
const choose = (name, v) => { document.querySelector(`input[name=${name}][value=${v}]`).checked = true; };
const flags = () => [...document.querySelectorAll("#flags input:checked")].map(i => i.value);

const place = { lat: 34.05, lng: -118.24 };
let map, presets, cells, answers = null, run = 0;

function showPlace(state) {
  $("place-name").textContent = state;
  $("place-coords").textContent = `${place.lat.toFixed(2)}° N, ${Math.abs(place.lng).toFixed(2)}° W`;
}

function showSound() {
  $("sound").setAttribute("aria-pressed", sound.on); $("sound").title = sound.on ? "Turn the sound off" : "Turn the sound on";
}

function showTime() {
  const h = +$("hour").value, m = h % 1 ? "30" : "00";
  $("hour-text").textContent = `${Math.floor(h) % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}`;
}

function setBusy(on) { $("go").disabled = on; $("random").disabled = on; }

function forget() {            // the inputs changed, so the old answer no longer fits
  answers = null; run++;
  $("answers").hidden = true; $("status").textContent = ""; $("status").className = "";
  setBusy(false); map.clearAnswers();
}

function card(id, r) {
  const s = SEVERITY[r.severity - 1];
  return `<div class="answer"><h3><i class="dot ${id}"></i>Model ${id.toUpperCase()}</h3>
    <p class="big">${r.severity} <small>${s.name}</small></p>
    ${probRows(r.probabilities)}
  </div>`;
}

async function ask(e) {
  e?.preventDefault();
  const id = ++run;
  setBusy(true); $("answers").hidden = true; $("status").className = ""; $("status").textContent = "Asking both models…";
  try {
    const numbers = Object.keys(NUMBERS).map(k => Number($(k).value));
    const request = predict([place.lat, place.lng, +$("month").value, +$("weekday").value, +$("hour").value, value("weather"), value("road"), flags(), ...numbers]);
    const [r] = await Promise.all([request, map.accident()]);          // the crash plays while the API is working
    if (id !== run) return;                        // a newer request has replaced this one
    answers = { a: r.model_a, b: r.model_b };
    map.showAnswers(answers.a, answers.b);
    const same = answers.a.severity === answers.b.severity;
    $("answers").innerHTML = `<p class="verdict">${same ? `Both models say severity ${answers.a.severity}` : `The models disagree: A says ${answers.a.severity}, B says ${answers.b.severity}`}</p>` + card("a", answers.a) + card("b", answers.b);
    $("answers").hidden = false; $("status").textContent = "";
  } catch (err) {
    if (id !== run) return;
    map.clearAnswers(); $("answers").hidden = true;
    $("status").className = "error"; $("status").textContent = err.message;
  } finally {
    if (id === run) setBusy(false);
  }
}

function hover(h) {
  const tip = $("tip");
  if (!h || (h.model && !answers)) { tip.hidden = true; return; }
  if (h.cell) tip.textContent = `${h.cell[2].toLocaleString("en-US")} past accidents here, average severity ${h.cell[3].toFixed(2)}`;
  else tip.textContent = `Model ${h.model.toUpperCase()}: ` + answers[h.model].probabilities.map((p, i) => `${SEVERITY[i].name} ${(p * 100).toFixed(0)}%`).join(", ");
  tip.hidden = false;
  tip.style.left = `${Math.min(h.x + 14, innerWidth - 250)}px`; tip.style.top = `${h.y + 14}px`;
}

function fillNumbers() { for (const [k, v] of Object.entries(presets[value("weather")])) $(k).value = v; }
const conditions = () => map.setConditions({ weather: value("weather"), hour: +$("hour").value, road: value("road"), flags: flags().join(",") });

function goTo(lat, lng, state) {
  place.lat = lat; place.lng = lng; forget(); showPlace(state); map.setPlace(lat, lng, state);
}

function randomAccident() {
  let cell, state;
  do { cell = pick(cells); state = map.stateAt(cell[0], cell[1]); } while (!state);
  const month = 1 + Math.floor(Math.random() * 12), cold = month < 4 || month > 10;
  choose("weather", pick(Object.keys(presets).filter(w => w !== "snow" || cold))); choose("road", pick(Object.keys(ROADS)));      // no snow in summer
  $("month").value = month; $("weekday").value = Math.floor(Math.random() * 7); $("hour").value = Math.floor(Math.random() * 48) / 2;
  document.querySelectorAll("#flags input").forEach(i => { i.checked = Math.random() < 0.12; });
  fillNumbers(); showTime(); conditions(); goTo(cell[0], cell[1], state);
  ask();
}

async function start() {
  const [states, history, p, assets] = await Promise.all([load("states"), load("history"), load("presets"), loadAssets(k => { $("begin").textContent = `Loading ${Math.round(k * 100)}%`; }), document.fonts?.load("700 66px Overpass").catch(() => {})]);
  presets = p; cells = history;
  $("weather").innerHTML = radios("weather", Object.keys(presets).map(w => [w, icon(ICONS[w]) + cap(w)]), "clear");
  $("road").innerHTML = radios("road", Object.entries(ROADS), "highway");
  $("month").innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}" ${i === 5 ? "selected" : ""}>${m}</option>`).join("");
  $("weekday").innerHTML = DAYS.map((d, i) => `<option value="${i}" ${i === 4 ? "selected" : ""}>${d}</option>`).join("");
  $("flags").innerHTML = Object.entries(FLAGS).map(([k, t]) => `<label><input type="checkbox" value="${k}"><span>${t}</span></label>`).join("");
  $("numbers").innerHTML = Object.entries(NUMBERS).map(([k, [t, lo, hi]]) => `<label>${t}<input id="${k}" type="number" step="any" min="${lo}" max="${hi}" required></label>`).join("");
  $("severity-key").innerHTML = SEVERITY.map((s, i) => `<span><i style="background:${s.color}"></i>${i + 1} ${s.name}</span>`).join("");

  map = await createMap($("scene"), { states, history, assets, onHover: hover, onPick: p => { if (document.body.classList.contains("ready")) goTo(p.lat, p.lng, p.state); },
    onStory(text) { $("story").textContent = text; $("story").hidden = !text; },
    onStop() { $("status").className = "error"; $("status").textContent = $("intro-note").textContent = "The 3D picture stopped. Refresh the page to start it again."; } });
  fillNumbers(); showTime(); showPlace("California"); conditions(); map.setPlace(place.lat, place.lng, "California", false);

  $("panel").addEventListener("submit", ask);
  $("random").addEventListener("click", randomAccident);
  $("whole").addEventListener("click", () => { sound.play("whoosh", 0.3); map.whole(); });
  $("sound").addEventListener("click", () => { sound.toggle(); showSound(); sound.play("click", 0.6); }); showSound();
  $("panel").addEventListener("input", e => {
    if (e.target.name === "weather") fillNumbers();
    if (e.target.type !== "range" && e.target.type !== "number") sound.play("click", 0.5);
    showTime(); forget(); conditions();
  });
  $("begin").disabled = false; $("begin").textContent = "Start";
  $("begin").addEventListener("click", () => { document.body.classList.add("ready"); $("intro").inert = true; sound.start(); map.start(); $("go").focus({ preventScroll: true }); });
}

start().catch(err => { $("begin").hidden = true; $("intro-note").textContent = `The map could not load: ${err.message}`; });
load("metrics").then(showFindings).catch(() => { $("summary").textContent = "The comparison numbers could not be loaded."; });
