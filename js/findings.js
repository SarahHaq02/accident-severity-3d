import { SEVERITY } from "./config.js";

const pct = v => `${(v * 100).toFixed(1)}%`;

// [label, value from results, how to print it, is bigger better?]
const ROWS = [
  ["Balanced test: accuracy", m => m.accuracy, pct, true],
  ["Balanced test: macro F1", m => m.macro_f1, v => v.toFixed(3), true],
  ["Balanced test: average error, in severity levels", m => m.mae, v => v.toFixed(3), false],
  ["Real traffic: accuracy", m => m.real_accuracy, pct, true],
  ["Real traffic: macro F1", m => m.real_macro_f1, v => v.toFixed(3), true],
  ["Real traffic: average error, in severity levels", m => m.real_mae, v => v.toFixed(3), false],
  ["Time for one prediction", m => m.ms_single, v => v < 1000 ? `${v < 10 ? v.toFixed(1) : Math.round(v)} ms` : `${(v / 1000).toFixed(1)} s`, false],
  ["Model file size", m => m.size_mb, v => `${v < 1 ? v.toFixed(2) : Math.round(v)} MB`, false],
];

const table = (id, head, rows) => {
  document.getElementById(id).innerHTML = `<thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody>`;
};

// two bars, one per model; the longest bar of the chart fills the track
const bars = (name, a, b, longest, title) => `<div class="group"><span>${name}</span><div class="bars">${[["a", a], ["b", b]].map(([id, v]) =>
  `<div class="line" title="Model ${id.toUpperCase()}: ${title} ${pct(v)}"><span class="bar ${id}" style="width:${v / longest * 82}%"></span>${pct(v)}</div>`).join("")}</div></div>`;

export function showFindings(d) {
  const a = d.model_a, b = d.model_b;
  document.getElementById("summary").textContent = d.summary;
  document.getElementById("recall").innerHTML = SEVERITY.map((s, i) => bars(`${i + 1} ${s.name}`, a.recall_per_severity[i], b.recall_per_severity[i], 1, `share of severity ${i + 1} accidents caught`)).join("");

  table("metrics", ["Measure", "Model A", "Model B"], ROWS.map(([name, get, show, up]) => {
    const x = get(a), y = get(b), best = x === y ? null : (x > y) === up ? 0 : 1;
    return `<tr><th scope="row">${name}</th><td class="${best === 0 ? "best" : ""}">${show(x)}</td><td class="${best === 1 ? "best" : ""}">${show(y)}</td></tr>`;
  }));

  table("claims", ["", "The paper says", "We measured"], d.claims.map(([what, paper, ours]) => `<tr><th scope="row">${what}</th><td>${paper}</td><td>${ours}</td></tr>`));
  document.getElementById("claims-note").textContent = d.claims_note;

  const other = Object.fromEntries(d.shap.model_b.map(([k, , v]) => [k, v])), top = d.shap.model_a.map(([k, name, v]) => [name, v, other[k]]).sort((p, q) => q[1] + q[2] - p[1] - p[2]).slice(0, 10);
  document.getElementById("shap").innerHTML = top.map(([name, x, y]) => bars(name, x, y, Math.max(...top.flatMap(t => [t[1], t[2]])), `${name} has a share of`)).join("");

  table("differences", ["", "Model A", "Model B"], d.differences.map(([k, x, y]) => `<tr><th scope="row">${k}</th><td>${x}</td><td>${y}</td></tr>`));
}
