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
export const MODEL_COLOR = { a: "#338ced", b: "#e24d8b" }, ARC_COLOR = { a: "#6db8ff", b: "#ff7eb6" };      // ARC_COLOR: lighter, for thin lines on the dark globe

// the voters inside Model A: name in the API, name on the page, weight in the vote (from the MARBLE paper)
export const AGENTS = [["ml", "Trees", 3], ["environment", "Weather", 1.5], ["infrastructure", "Road", 1.2], ["spatial", "Place", 1], ["temporal", "Time", 1]];

// the four probability bars, used in the 3D labels and in the cards on a phone
export const probRows = list => list.map((p, i) => `<div class="prob"><span>${i + 1}</span><span class="track"><i style="width:${p * 100}%;background:${SEVERITY[i].color}"></i></span><span>${(p * 100).toFixed(1)}%</span></div>`).join("");

export const STATE_CODES = Object.fromEntries("Alabama AL,Arizona AZ,Arkansas AR,California CA,Colorado CO,Connecticut CT,Delaware DE,District of Columbia DC,Florida FL,Georgia GA,Idaho ID,Illinois IL,Indiana IN,Iowa IA,Kansas KS,Kentucky KY,Louisiana LA,Maine ME,Maryland MD,Massachusetts MA,Michigan MI,Minnesota MN,Mississippi MS,Missouri MO,Montana MT,Nebraska NE,Nevada NV,New Hampshire NH,New Jersey NJ,New Mexico NM,New York NY,North Carolina NC,North Dakota ND,Ohio OH,Oklahoma OK,Oregon OR,Pennsylvania PA,Rhode Island RI,South Carolina SC,South Dakota SD,Tennessee TN,Texas TX,Utah UT,Vermont VT,Virginia VA,Washington WA,West Virginia WV,Wisconsin WI,Wyoming WY"
  .split(",").map(s => [s.slice(0, -3), s.slice(-2)]));
