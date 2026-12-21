// Address of the Hugging Face Space that runs both models.
// If you publish your own copy of the Space, put its address here.
const LIVE_SPACE = "https://gojosatoru135-accident-severity.hf.space";

// While testing on your own computer, the page talks to the local copy of the Space.
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
export const API = isLocal ? "http://127.0.0.1:7860" : LIVE_SPACE;

export const SEVERITY = [
  { name: "Minor", color: "#0aac23" },
  { name: "Moderate", color: "#fbb315" },
  { name: "Serious", color: "#f18a59" },
  { name: "Severe", color: "#dc3c3d" },
];
export const MODEL_COLOR = { a: "#338ced", b: "#e24d8b" };

// the voters inside Model A: name in the API, name on the page, weight in the vote (from the MARBLE paper)
export const AGENTS = [["ml", "Trees", 3], ["environment", "Weather", 1.5], ["infrastructure", "Road", 1.2], ["spatial", "Place", 1], ["temporal", "Time", 1]];

// the four probability bars, used in the 3D labels and in the cards on a phone
export const probRows = list => list.map((p, i) => `<div class="prob"><span>${i + 1}</span><span class="track"><i style="width:${p * 100}%;background:${SEVERITY[i].color}"></i></span><span>${(p * 100).toFixed(1)}%</span></div>`).join("");
