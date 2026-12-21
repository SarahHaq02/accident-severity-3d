// Writes docs/slides/slides.pptx. The numbers come from web/data/metrics.json. Needs: npm install pptxgenjs
const fs = require("fs"), path = require("path"), pptxgen = require("pptxgenjs"), { applyTheme } = require(process.env.APPLY_THEME);
const root = path.resolve(__dirname, "../.."), m = JSON.parse(fs.readFileSync(path.join(root, "web/data/metrics.json"), "utf8"));
// text.json holds the titles, points and notes that depend on the results, with gaps such as {baseline.mae|f3}
const SHOW = { pct: v => `${(v * 100).toFixed(1)}%`, pct0: v => `${Math.round(v * 100)}%`, f3: v => v.toFixed(3) };
m.slides = JSON.parse(fs.readFileSync(path.join(__dirname, "text.json"), "utf8"), (_, v) => typeof v !== "string" ? v : v.replace(/\{([^|}]+)\|(\w+)\}/g, (_, key, how) => SHOW[how](key.split(".").reduce((o, k) => o[k], m))));
const names = fs.readFileSync(path.join(root, "docs/report/names.txt"), "utf8").trim();
const THEME = { name: "Night road", headFontFace: "Calibri", bodyFontFace: "Calibri", colors: { dk1: "17202E", lt1: "FFFFFF", dk2: "0E1626", lt2: "EEF2F7", accent1: "2A78D6", accent2: "D63D7C", accent3: "E0A100", accent4: "5B6675", accent5: "2F8F6B", accent6: "9AA5B4", hlink: "2A78D6", folHlink: "5B6675" } };
const pres = new pptxgen(); pres.layout = "LAYOUT_WIDE"; pres.title = "Two papers on road accident severity"; pres.author = names; pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor, X = 0.6, W = 12.13, pct = v => `${(v * 100).toFixed(1)}%`, a = m.model_a, b = m.model_b, c = m.comparison, xgb = c.all_data["XGBoost alone"], eq = c.equal_balance;

const num = color => ({ x: 12.3, y: 6.98, w: 0.6, h: 0.3, fontSize: 11, color, align: "right" });
pres.defineSlideMaster({ title: "DARK", background: { color: C.text2 }, objects: [
  { placeholder: { options: { name: "title", type: "title", x: X, y: 2.0, w: 7.2, h: 2.1, fontSize: 40, bold: true, align: "left", color: C.background1, valign: "bottom", margin: 0 }, text: "" } },
  { placeholder: { options: { name: "body", type: "body", x: X, y: 4.35, w: 7.2, h: 1.6, fontSize: 18, align: "left", color: C.accent6, valign: "top", margin: 0 }, text: "" } }] });
pres.defineSlideMaster({ title: "PLAIN", background: { color: C.background1 }, slideNumber: num(C.accent4), objects: [
  { placeholder: { options: { name: "title", type: "title", x: X, y: 0.42, w: W, h: 0.95, fontSize: 32, bold: true, align: "left", color: C.text1, valign: "middle", margin: 0 }, text: "" } }] });

let section; const start = t => { section = t; pres.addSection({ title: t }); };
const slide = (title, notes, layout = "PLAIN") => { const s = pres.addSlide({ masterName: layout, sectionTitle: section }); s.addText(title, { placeholder: "title" }); s.addNotes(notes); return s; };
const text = (s, t, x, y, w, h, o = {}) => s.addText(t, { isTextBox: true, x, y, w, h, fontSize: 16, color: C.text1, valign: "top", margin: 0, ...o });
const card = (s, x, y, w, h, color, name, soft = 90) => s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color, transparency: soft }, line: { color, width: 1 }, objectName: name });
const list = (s, items, x, y, w, h, o = {}) => text(s, items.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < items.length - 1, paraSpaceAfter: 7 } })), x, y, w, h, o);
const axis = { catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt", legendFontFace: "+mn-lt", catAxisLabelFontSize: 14, valAxisLabelFontSize: 12, dataLabelFontSize: 12, legendFontSize: 14, catAxisLabelColor: C.text1, valAxisLabelColor: C.accent4, dataLabelColor: C.text1, legendColor: C.text1,
  valGridLine: { color: "DDE3EA", size: 0.5 }, catGridLine: { style: "none" }, showValue: true, valAxisLineShow: false };
const two = () => ({ chartColors: [C.accent1, C.accent2], showLegend: true, legendPos: "t" });

start("Problem and papers");
let s = slide("How serious will\nthis accident be?", "Good morning. We are Sarah and Armeen. Our project compares two IEEE papers that predict how serious a road accident will be. We rebuilt both, trained them on the same data, and put them on a 3D website.", "DARK");
s.addText([{ text: "Two IEEE papers, two approaches, one fair test", options: { breakLine: true } }, { text: names, options: {} }], { placeholder: "body" });
s.addImage({ path: path.join(__dirname, "night.jpg"), x: 8.35, y: 0, w: 4.983, h: 7.5, sizing: { type: "cover", w: 4.983, h: 7.5 }, altText: "3D scene of a crash at night from our website", objectName: "Scene" });

s = slide("Severe accidents are rare, so accuracy alone can fool us", `Severity here means the effect on traffic, from 1, a short delay, to 4, a long one. It does not count injuries. Look at the chart: most accidents are severity 2. A model that always says 2 would already be right ${pct(m.baseline.accuracy)} of the time and still miss every serious accident. So we also use a balanced test and macro F1.`);
s.addChart(pres.charts.BAR, [{ name: "Share of all accidents", labels: ["Severity 1", "Severity 2", "Severity 3", "Severity 4"], values: m.shares }], { x: X, y: 1.6, w: 7.4, h: 5.1, ...axis, chartColors: [C.accent1], showTitle: true, title: "Share of accidents in our data", titleFontFace: "+mn-lt", titleFontSize: 14, titleColor: C.accent4, dataLabelFormatCode: "0.0%", valAxisLabelFormatCode: "0%", barGapWidthPct: 60, showLegend: false, altText: "Bar chart of the share of each severity" });
text(s, pct(m.baseline.accuracy), 8.7, 1.9, 4, 1.1, { fontSize: 60, bold: true, color: C.accent1 });
text(s, "accuracy for a model that always answers \"severity 2\"", 8.7, 3.0, 3.9, 0.8);
text(s, "7.7 million", 8.7, 4.2, 4, 0.8, { fontSize: 40, bold: true });
text(s, "accidents in the US Accidents dataset, 2016 to 2023. Both papers name it as a source.", 8.7, 5.0, 3.9, 0.9);

s = slide("Same problem, two very different ideas", "Paper A is MARBLE from 2026. It does not trust one model. It asks five small experts and counts their votes. Paper B is from 2024. It is one neural network that learns everything itself. Both name the US Accidents dataset. Paper A reports 89.8 percent accuracy, Paper B a mean absolute error of 0.27.");
[["Paper A: MARBLE", "IEEE T-ITS, 2026", ["One decision tree model and four small language models each choose a severity", "Fixed rules count the votes", "Rare severities get extra weight in the vote", "Every agent can write its reason"], "89.8% accuracy", C.accent1], ["Paper B: CNN-BiLSTM-Attention", "IEEE Access, 2024", ["One network reads all the inputs", "Attention decides which inputs matter", "SMOTE makes extra examples of rare severities", "SHAP explains the answers afterwards"], "0.2683 mean absolute error", C.accent2]].forEach(([t, sub, items, claim, color], i) => {
  const x = X + i * 6.25; card(s, x, 1.65, 5.88, 5.0, color, t); text(s, t, x + 0.3, 1.9, 5.3, 0.45, { fontSize: 22, bold: true }); text(s, sub, x + 0.3, 2.35, 5.3, 0.35, { color: C.accent4 });
  list(s, items, x + 0.3, 2.9, 5.3, 2.35); text(s, claim, x + 0.3, 5.35, 5.3, 0.6, { fontSize: 28, bold: true, color }); text(s, "claimed on US data", x + 0.3, 5.95, 5.3, 0.4, { color: C.accent4 }); });

start("How the models work");
s = slide("Model A: five voters and a rule book", "One accident goes to five voters. The strongest is XGBoost, a decision tree model. It sees all 37 inputs and its vote counts three times. The other four are copies of a small language model that we fine-tuned. Each sees only its own topic, written as text. The coordinator is not a model, just rules: weight times confidence, and the highest score wins. If the trees are very sure, 75 or 80 percent, they decide alone.");
card(s, X, 3.2, 1.9, 1.3, C.accent4, "Accident"); text(s, "One accident", X, 3.2, 1.9, 1.3, { align: "center", valign: "middle", bold: true });
[["Decision trees (XGBoost)", "all 37 inputs", "3.0"], ["Environment agent", "weather and light", "1.5"], ["Infrastructure agent", "road and surroundings", "1.2"], ["Spatial agent", "latitude, longitude", "1.0"], ["Temporal agent", "day, month, hour", "1.0"]].forEach(([t, sub, w], i) => {
  const y = 1.6 + i * 0.94; card(s, 3.3, y, 4.7, 0.78, C.accent1, t, i ? 90 : 72); text(s, t, 3.5, y, 2.6, 0.78, { valign: "middle", bold: true }); text(s, sub, 6.05, y, 1.85, 0.78, { valign: "middle", align: "right", fontSize: 14, color: C.accent4 });
  s.addShape(pres.ShapeType.line, { x: 2.55, y: Math.min(3.85, y + 0.39), w: 0.7, h: Math.abs(3.85 - y - 0.39), flipV: y + 0.39 < 3.85, line: { color: C.accent6, width: 1 }, objectName: `To ${t}` });
  text(s, `x ${w}`, 8.12, y, 0.75, 0.78, { valign: "middle", bold: true, color: C.accent1, fontSize: 18 }); s.addShape(pres.ShapeType.line, { x: 8.85, y: Math.min(3.85, y + 0.39), w: 0.75, h: Math.abs(3.85 - y - 0.39), flipV: y + 0.39 > 3.85, line: { color: C.accent1, width: Number(w) * 1.3 }, objectName: `Vote of ${t}` }); });
card(s, 9.65, 2.75, 3.08, 2.2, C.accent1, "Coordinator"); text(s, [{ text: "Coordinator (rules)", options: { bold: true, breakLine: true, fontSize: 18 } }, { text: "weight x confidence, and 1.2 more for severity 1 and 4. The highest score wins.", options: {} }], 9.85, 2.9, 2.7, 1.9, { valign: "middle" });
text(s, "We fine-tuned SmolLM2-360M with LoRA. The paper's 1.7B model is too big to train on our 4 GB graphics card, so we tested it as it is.", X, 6.5, 11.4, 0.6, { fontSize: 14, color: C.accent4 });

s = slide("Model B: one network reads the accident like a sentence", "The 37 inputs go in like the words of a sentence. Spatial attention gives each input a weight. The CNN finds small patterns in neighbouring inputs. The BiLSTM reads them forwards and backwards. Temporal attention decides which steps matter most. Layers and settings follow Table 3 of the paper. Its balancing method, SMOTE, is used only on the training data.");
[["Inputs", "37 numbers"], ["Spatial attention", "a weight for each input"], ["CNN", "32 filters, size 3"], ["BiLSTM", "2 layers, 64 units, both directions"], ["Temporal attention", "a weight for each step"], ["Output", "severity 1 to 4"]].forEach(([t, sub], i) => {
  const w = 1.72, x = X + i * 2.082; card(s, x, 2.1, w, 1.75, C.accent2, t, i % 5 ? 82 : 93); text(s, [{ text: t, options: { bold: true, breakLine: true, fontSize: 18 } }, { text: sub, options: { fontSize: 14 } }], x + 0.1, 2.1, w - 0.2, 1.75, { align: "center", valign: "middle" });
  if (i < 5) s.addShape(pres.ShapeType.line, { x: x + w + 0.05, y: 2.975, w: 0.27, h: 0, line: { color: C.accent4, width: 1.75, endArrowType: "triangle" }, objectName: "Arrow" }); });
[[`${Math.round(b.parameters / 1000)} thousand`, "trained numbers in the whole network"], ["SMOTE", "mixes a rare accident with its nearest neighbours to make a new example"], ["Our change", "cross-entropy added to the paper's squared error; without it the F1 falls to " + m.variants.mse_part.macro_f1.toFixed(2)]].forEach(([t, sub], i) => { const x = X + i * 4.15; text(s, t, x, 4.6, 3.8, 0.55, { fontSize: 26, bold: true, color: C.accent2 }); text(s, sub, x, 5.2, 3.75, 1.0); });

start("Fair test and results");
s = slide("Both models get the same data and the same test", "To be fair, both models get the same rows, the same 37 inputs and the same balance between severities. We removed repeated reports of one accident, so a test accident is never in the training data. We also left out facts that are only known afterwards, like the length of the traffic jam. That would be data leakage.");
[["7,728,394", "rows in the dataset"], ["633,143", "repeated reports removed"], ["800,000", "accidents for training"], ["1,000", "balanced test accidents; real traffic: 3,000"]].forEach(([n, t], i) => { const x = X + i * 3.11; card(s, x, 1.75, 2.8, 1.9, C.accent4, t, 92); text(s, n, x + 0.2, 1.95, 2.4, 0.7, { fontSize: 32, bold: true }); text(s, t, x + 0.2, 2.7, 2.4, 0.8, { fontSize: 15 }); });
text(s, "Not used, because it is only known afterwards", X, 4.2, 5.7, 0.4, { fontSize: 20, bold: true }); list(s, ["Length of the traffic jam", "End time", "Written description"], X, 4.7, 5.5, 1.6);
text(s, "The same for both", 6.85, 4.2, 5.7, 0.4, { fontSize: 20, bold: true }); list(s, ["Training rows, 37 inputs and scaling", "Balance: 6, 57, 27 and 10% for severity 1 to 4", "Test accidents and measures"], 6.85, 4.7, 5.8, 1.6);

s = slide(m.slides.main_title, m.slides.main_notes);
const groups = ["Balanced test: accuracy", "Real traffic: accuracy", "Real traffic: macro F1"];
s.addChart(pres.charts.BAR, [{ name: "Model A: MARBLE", labels: groups, values: [a.accuracy, a.real_accuracy, a.real_macro_f1] }, { name: "Decision trees alone", labels: groups, values: [xgb.accuracy, xgb.real_accuracy, xgb.real_macro_f1] }, { name: "Model B: CNN-BiLSTM-Attention", labels: groups, values: [b.accuracy, b.real_accuracy, b.real_macro_f1] }],
  { x: X, y: 1.5, w: 7.6, h: 5.3, ...axis, chartColors: [C.accent1, C.accent6, C.accent2], showLegend: true, legendPos: "t", valAxisMinVal: 0, valAxisMaxVal: 1, valAxisLabelFormatCode: "0%", dataLabelFormatCode: "0.0%", barGapWidthPct: 45, altText: "Accuracy and macro F1 of the models on the balanced test and in real traffic" });
s.addTable([["", "Model A", "Model B"], ["Real traffic: average error", a.real_mae.toFixed(2), b.real_mae.toFixed(2)], ["Balanced test, trained with equal shares", pct(eq["MARBLE, our fine-tuned agents"].accuracy), pct(eq["CNN-BiLSTM-Attention"].accuracy)], ["Time for one answer", a.ms_single > 999 ? `${(a.ms_single / 1000).toFixed(1)} s` : `${Math.round(a.ms_single)} ms`, `${b.ms_single.toFixed(1)} ms`], ["Size", `${Math.round(a.size_mb)} MB`, `${b.size_mb.toFixed(2)} MB`]].map((r, i) => r.map((t, j) => ({ text: t, options: { bold: !i || !j, align: j ? "right" : "left", color: i || !j ? C.text1 : j === 1 ? C.accent1 : C.accent2 } }))),
  { x: 8.6, y: 1.95, w: 4.13, colW: [2.23, 0.95, 0.95], rowH: 0.66, fontSize: 14, valign: "middle", border: { type: "none" }, objectName: "More measures" });
text(s, `To compare: a guess gets 25% on the balanced test. Always answering "2" gets ${pct(m.baseline_real.accuracy)} in real traffic, but a macro F1 of only ${pct(m.baseline_real.macro_f1)}.`, 8.6, 5.6, 4.1, 1.0, { fontSize: 14, color: C.accent4 });

s = slide(m.slides.recall_title, m.slides.recall_notes);
s.addChart(pres.charts.BAR, [{ name: "Model A", labels: [1, 2, 3, 4].map(k => `Severity ${k}`), values: a.recall_per_severity }, { name: "Model B", labels: [1, 2, 3, 4].map(k => `Severity ${k}`), values: b.recall_per_severity }], { x: X, y: 1.5, w: 7.6, h: 5.3, ...axis, ...two(), valAxisMinVal: 0, valAxisMaxVal: 1, valAxisLabelFormatCode: "0%", dataLabelFormatCode: "0%", barGapWidthPct: 55, showTitle: true, title: "Share of the accidents of each severity that the model finds (balanced test)", titleFontFace: "+mn-lt", titleFontSize: 14, titleColor: C.accent4, altText: "Share of the accidents of each severity found by each model" });
text(s, "Do the language models help?", 8.6, 1.95, 4.1, 0.4, { fontSize: 20, bold: true }); list(s, m.slides.agents, 8.6, 2.5, 4.1, 4.0);

s = slide("We could not reach the numbers in the papers", m.slides.claims_notes);
const claim = (x, color, t, big, small, items) => { card(s, x, 1.65, 5.88, 5.0, color, t); text(s, t, x + 0.3, 1.85, 5.3, 0.4, { fontSize: 20, bold: true }); text(s, big[0], x + 0.3, 2.35, 2.5, 0.75, { fontSize: 38, bold: true, color }); text(s, small[0], x + 0.3, 3.1, 2.5, 0.35, { fontSize: 14, color: C.accent4 }); text(s, big[1], x + 3.1, 2.35, 2.5, 0.75, { fontSize: 38, bold: true }); text(s, small[1], x + 3.1, 3.1, 2.6, 0.35, { fontSize: 14, color: C.accent4 }); list(s, items, x + 0.3, 3.75, 5.3, 2.8, { fontSize: 15 }); };
claim(X, C.accent1, "Paper A: accuracy", ["89.8%", pct(a.accuracy)], ["in the paper", "ours, balanced test"], m.slides.why_a);
claim(X + 6.25, C.accent2, "Paper B: mean absolute error", ["0.268", m.full_test.model_b.mae.toFixed(3)], ["in the paper", "ours, 100,000 accidents"], m.slides.why_b);

s = slide(m.slides.shap_title, m.slides.shap_notes);
const other = Object.fromEntries(m.shap.model_b.map(([k, , v]) => [k, v])), top = m.shap.model_a.map(([k, n, v]) => [n, v, other[k]]).sort((p, q) => q[1] + q[2] - p[1] - p[2]).slice(0, 8);
s.addChart(pres.charts.BAR, [{ name: "Model A (decision trees)", labels: top.map(t => t[0]), values: top.map(t => t[1]) }, { name: "Model B", labels: top.map(t => t[0]), values: top.map(t => t[2]) }], { x: X, y: 1.5, w: 7.6, h: 5.3, ...axis, ...two(), barDir: "bar", catAxisOrientation: "maxMin", valAxisHidden: true, dataLabelFormatCode: "0%", barGapWidthPct: 45, altText: "Share of the influence of the eight strongest inputs" });
text(s, "SHAP measures how much each input moves the answer", 8.6, 1.95, 4.1, 0.8, { fontSize: 20, bold: true }); list(s, m.slides.shap, 8.6, 2.95, 4.1, 3.6);

start("Website and conclusion");
s = slide("The website asks both models live", "Now a live demo. [Open the website.] We choose a place on the map, the weather, the road and the time. The website sends this to our API, both models answer, and the pillars show the live result. The five balls above Model A are its five voters. The crash follows the chosen conditions. It is an example, not part of the answer.");
s.addImage({ path: path.join(root, "docs/report/website.png"), x: X, y: 1.6, w: 8.2, h: 4.9, sizing: { type: "cover", w: 8.2, h: 4.9 }, altText: "The website with the live answers of both models", objectName: "Website" });
list(s, ["Three.js scene of the real US map with 7 million past accidents", "The API is a Gradio Space that runs both models", "Nine kinds of crash, calculated by a small physics simulation", "Shows a loading state and clear errors"], 9.15, 1.75, 3.6, 4.7);

s = slide("What we learned", m.slides.end_notes, "DARK"); s.addText(m.slides.end.map((t, i) => ({ text: t, options: { breakLine: i < m.slides.end.length - 1, paraSpaceAfter: 8, color: C.background1 } })), { placeholder: "body" });
s.addImage({ path: path.join(__dirname, "answer.jpg"), x: 8.35, y: 0, w: 4.983, h: 7.5, sizing: { type: "cover", w: 4.983, h: 7.5 }, altText: "Both models' answers as pillars", objectName: "Answer" });

(async () => { const f = path.join(__dirname, "slides.pptx"); await pres.writeFile({ fileName: f }); await applyTheme(f, THEME); console.log("wrote", f); })();
