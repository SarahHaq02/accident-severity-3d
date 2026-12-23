// The 24-hour dial: noon at the top, midnight at the bottom, the sun going round once a day.
// Outer band: the sky at the chosen place and month (night, dawn, day, dusk). Inside it, one band per model with its answer for every hour that is known,
// red marks where the two answers differ, and a knob that moves the hour. The middle shows the time and starts the time-lapse.
import { SEVERITY } from "./config.js";

const NS = "http://www.w3.org/2000/svg", S = 280, C = S / 2, BAND = { sky: [111, 121], b: [96, 107], a: [83, 94] }, MARK = 129, KNOB = 116;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const clock = h => { h = (Math.round(h) % 24 + 24) % 24; return `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`; };
export const time = h => { h = ((h % 24) + 24) % 24; const m = Math.round(h * 60) % 1440; return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`; };
const said = r => `${r.severity} ${SEVERITY[r.severity - 1].name}`;
const differ = r => r && r.model_a.severity !== r.model_b.severity;
const at = (h, r) => { const a = (h - 12) / 24 * 2 * Math.PI; return [C + r * Math.sin(a), C - r * Math.cos(a)]; };      // noon at the top, the hours go clockwise
const f = x => x.toFixed(2);
function sector(h0, h1, r0, r1) {                         // a piece of a ring between two hours
  const [x0, y0] = at(h0, r1), [x1, y1] = at(h1, r1), [x2, y2] = at(h1, r0), [x3, y3] = at(h0, r0), big = h1 - h0 > 12 ? 1 : 0;
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${big} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${big} 0 ${f(x3)} ${f(y3)}Z`;
}
// colour of the sky for a height of the sun in degrees: night, blue hour, sunrise, day
const SKY = [[-18, [10, 16, 40]], [-8, [26, 34, 84]], [-2, [120, 72, 110]], [2, [236, 132, 74]], [9, [246, 196, 120]], [20, [128, 182, 236]], [90, [150, 200, 248]]];
function skyColor(e) {
  for (let i = 1; i < SKY.length; i++) if (e <= SKY[i][0]) { const [a, p] = SKY[i - 1], [b, q] = SKY[i], k = clamp((e - a) / (b - a), 0, 1); return `rgb(${p.map((v, j) => Math.round(v + (q[j] - v) * k))})`; }
  return "rgb(10,16,40)";
}
const sunHeight = (h, month, lat) => {                    // degrees above the horizon at this local time
  const d = 23.44 * Math.sin(2 * Math.PI * (284 + month * 30.4 - 15) / 365) * Math.PI / 180, l = lat * Math.PI / 180, w = (h - 12) * 15 * Math.PI / 180;
  return Math.asin(Math.sin(l) * Math.sin(d) + Math.cos(l) * Math.cos(d) * Math.cos(w)) * 180 / Math.PI;
};

export function createRing(box, { tip, table, onSeek, onDrop }) {
  const make = (name, attrs, parent) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };
  const svg = make("svg", { class: "ring-svg", viewBox: `0 0 ${S} ${S}`, "aria-hidden": "true" }, box);
  const sky = make("g", {}, svg), bands = make("g", {}, svg), marks = make("g", {}, svg), scale = make("g", { class: "ring-scale" }, svg);
  const hand = make("line", { class: "ring-hand" }, svg), cross = make("line", { class: "ring-cross" }, svg), knob = make("g", { class: "ring-knob" }, svg);
  make("circle", { r: 12.5, class: "halo" }, knob); make("circle", { r: 8.5, class: "body" }, knob); make("path", { class: "moon", d: "M2.6 -6.2a7 7 0 1 0 3.9 9.6a5.6 5.6 0 0 1 -3.9 -9.6Z" }, knob);

  // hour ticks, and the names of four hours inside the bands
  let s = "";
  for (let h = 0; h < 24; h++) { const long = h % 6 === 0, [x0, y0] = at(h, BAND.sky[1] + 1.5), [x1, y1] = at(h, BAND.sky[1] + (long ? 7 : 4)); s += `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"${long ? ' class="long"' : ""}/>`; }
  for (const [h, name] of [[12, "noon"], [18, "6 pm"], [0, "midnight"], [6, "6 am"]]) { const [x, y] = at(h, 71); s += `<text x="${f(x)}" y="${f(y + 3.5)}" text-anchor="middle">${name}</text>`; }
  for (const [id, r] of [["A", (BAND.a[0] + BAND.a[1]) / 2], ["B", (BAND.b[0] + BAND.b[1]) / 2]]) { const [x, y] = at(23.5, r); s += `<text class="band-id" x="${f(x)}" y="${f(y + 3)}" text-anchor="middle">${id}</text>`; }
  scale.innerHTML = s;

  let hours = Array(24).fill(null), now = 0, pressed = false, over = null, still = true, place = { month: 6, lat: 40 };
  const hourAt = e => { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * S - C, y = (e.clientY - r.top) / r.height * S - C; return { h: ((Math.atan2(x, -y) / (2 * Math.PI)) * 24 + 12 + 24) % 24, r: Math.hypot(x, y) }; };

  function paintSky(month, lat) {
    if (place.month === month && place.lat === lat && sky.firstChild) return; place = { month, lat }; let p = ""; for (let q = 0; q < 96; q++) { const h = q / 4; p += `<path d="${sector(h, h + 0.26, ...BAND.sky)}" fill="${skyColor(sunHeight(h + 0.125, month, lat))}"/>`; }
    sky.innerHTML = p; set(now);
  }

  function draw(list = hours) {
    hours = list; if (!table.hidden) fill();
    let p = "", m = "";
    for (let h = 0; h < 24; h++) {
      const r = hours[h];
      for (const id of ["a", "b"]) { const v = r?.[`model_${id}`]; p += `<path class="seg ${id}${v ? "" : " none"}" d="${sector(h - 0.47, h + 0.47, ...BAND[id])}"${v ? ` fill="${SEVERITY[v.severity - 1].color}"` : ""}/>`; }
      if (differ(r)) { const [x, y] = at(h, MARK); m += `<circle cx="${f(x)}" cy="${f(y)}" r="3.4"/>`; }
    }
    bands.innerHTML = p; marks.innerHTML = m; set(now); if (over !== null) hover(over);
  }

  // the hour shown now: the knob on the sky band, and a hand across both answers
  function set(t) {
    now = ((t % 24) + 24) % 24; const [x, y] = at(now, KNOB), [x0, y0] = at(now, BAND.a[0] - 3), [x1, y1] = at(now, BAND.sky[0]);
    knob.setAttribute("transform", `translate(${f(x)} ${f(y)})`); knob.classList.toggle("night", sunHeight(now, place.month, place.lat) < -3); hand.setAttribute("x1", f(x0)); hand.setAttribute("y1", f(y0)); hand.setAttribute("x2", f(x1)); hand.setAttribute("y2", f(y1));
    const h = Math.round(now) % 24, r = hours[h]; box.setAttribute("aria-valuenow", still ? now : h);
    box.setAttribute("aria-valuetext", `${time(still ? now : h)}.` + (r ? ` Model A: ${said(r.model_a)}. Model B: ${said(r.model_b)}.${differ(r) ? " The models disagree." : ""}` : ""));
  }

  // the readout under the mouse: the hour, then both models at that hour
  function hover(h) {
    over = h; cross.style.display = h === null ? "none" : ""; tip.hidden = h === null; if (h === null) return;
    const [x0, y0] = at(h, BAND.a[0] - 3), [x1, y1] = at(h, MARK + 4); cross.setAttribute("x1", f(x0)); cross.setAttribute("y1", f(y0)); cross.setAttribute("x2", f(x1)); cross.setAttribute("y2", f(y1));
    const r = hours[h % 24];
    tip.innerHTML = `<p class="when">${clock(h)}</p>` + (r ? ["a", "b"].map(id => { const v = r[`model_${id}`]; return `<p><b>${said(v)}</b><span><i class="swatch ${id}"></i>Model ${id.toUpperCase()}, average ${v.expected_severity.toFixed(2)}</span></p>`; }).join("")
      + (differ(r) ? '<p class="differ"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 20h18.4L12 4Z"/><path d="M12 10v4.5M12 17.5h.01"/></svg>The models disagree</p>' : "") : "<p>No answer for this hour yet</p>");
  }

  // the same numbers as a table, for reading without the dial
  function fill() {
    const rows = hours.map((r, h) => r ? `<tr${differ(r) ? ' class="differ"' : ""}><th>${clock(h)}</th><td>${said(r.model_a)}</td><td>${r.model_a.expected_severity.toFixed(2)}</td><td>${said(r.model_b)}</td><td>${r.model_b.expected_severity.toFixed(2)}</td><td>${differ(r) ? "Disagree" : "Agree"}</td></tr>` : "").join("");
    table.querySelector("tbody").innerHTML = rows || '<tr><td colspan="6">No hours yet. Press play to ask both models about every hour.</td></tr>';
  }

  box.addEventListener("pointerdown", e => { const p = hourAt(e); if (p.r < 60) return; pressed = true; box.setPointerCapture(e.pointerId); box.classList.add("held"); onSeek(p.h); });      // the middle has its own buttons
  box.addEventListener("pointermove", e => { const p = hourAt(e); if (pressed) return onSeek(p.h); hover(p.r >= 60 && p.r <= 140 ? Math.round(p.h) % 24 : null); });
  for (const end of ["pointerup", "pointercancel"]) box.addEventListener(end, () => { if (!pressed) return; pressed = false; box.classList.remove("held"); onDrop?.(); });
  box.addEventListener("pointerleave", () => { if (!pressed) hover(null); });
  box.addEventListener("keydown", e => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -3, PageUp: 3 }[e.key]; if (!by && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault(); const step = still ? 0.5 : 1, h = e.key === "Home" ? 0 : e.key === "End" ? 24 - step : ((still ? now : Math.round(now)) + by * step + 24) % 24; onSeek(h); onDrop?.();
  });
  box.addEventListener("blur", () => hover(null));
  return {
    draw, set, fill, hover, paintSky,
    mode(day) { still = !day; box.classList.toggle("playing", day); },
  };
}
