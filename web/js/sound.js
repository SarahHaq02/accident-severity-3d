// All sound: recordings for traffic, weather and the crash, and simple generated tones for the models.
// Browsers allow sound only after a click, so nothing plays before the Start button.
const LOOPS = ["traffic", "rain", "wind", "crickets", "birds", "siren"], SHOTS = ["crash", "skid", "thunder1", "thunder2", "passby", "whoosh", "click"], EDGE = 0.15, LOUD = 1.4;
const NOTE = [784, 659, 494, 370];                       // severity 1 to 4: a higher severity sounds lower
let ctx, master, meter, on = true, now = { weather: "clear", night: false, road: "highway", close: false }, blips = 0, sirenOff = 0;
const buffers = {}, loops = {};
try { on = localStorage.getItem("sound") !== "off"; } catch { /* private window: keep the default */ }

const level = (g, v, s = 0.8) => g.gain.setTargetAtTime(v, ctx.currentTime, s / 3);
function chain(gain, pan = 0) {
  const g = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = gain; p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(master); return { g, p };
}
function mix() {                                           // how loud each background sound is for the current scene
  if (!ctx) return;
  const { weather: w, night, road, close } = now, near = close ? 1 : 0.25, dry = ["clear", "cloudy"].includes(w);
  const want = { traffic: { local: 0.12, highway: 0.34, interstate: 0.5 }[road] * near, rain: ({ rain: 0.42, storm: 0.58 }[w] || 0) * near, wind: ({ storm: 0.4, snow: 0.45, fog: 0.18 }[w] || 0.05) * near,
    crickets: night && (dry || w === "fog") ? 0.4 * near : 0, birds: !night && dry ? 0.4 * near : 0 };
  for (const [k, v] of Object.entries(want)) if (loops[k]) level(loops[k].g, v, 1.6);
}
function tone(freq, at, length, gain, pan = 0) {
  const o = ctx.createOscillator(), { g } = chain(0, pan), t = ctx.currentTime + at; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + length); o.connect(g); o.start(t); o.stop(t + length + 0.05);
}

export const sound = {
  get on() { return on; },
  async start() {
    if (ctx) return;
    ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = on ? LOUD : 0; meter = ctx.createAnalyser();
    const squeeze = ctx.createDynamicsCompressor(); master.connect(squeeze).connect(meter).connect(ctx.destination);      // keeps the crash from being painfully loud
    document.addEventListener("visibilitychange", () => (document.hidden ? ctx.suspend() : ctx.resume()));
    await Promise.all([...LOOPS, ...SHOTS].map(async n => {
      try { buffers[n] = await ctx.decodeAudioData(await (await fetch(`assets/sound/${n}.mp3`)).arrayBuffer()); } catch { return; }      // a missing sound must not stop the page
      if (!LOOPS.includes(n)) return;
      const s = ctx.createBufferSource(), c = chain(0); s.buffer = buffers[n]; s.loop = true; s.loopStart = EDGE; s.loopEnd = s.buffer.duration - EDGE; s.connect(c.g); s.start(0, EDGE + Math.random() * 2); loops[n] = c;
    }));
    mix();
  },
  toggle() { on = !on; try { localStorage.setItem("sound", on ? "on" : "off"); } catch { /* not saved */ } if (ctx) level(master, on ? LOUD : 0, 0.15); return on; },
  scene(change) { Object.assign(now, change); mix(); },
  play(name, gain = 1, pan = 0, rate = 1) {
    if (!ctx || !buffers[name]) return;
    const s = ctx.createBufferSource(); s.buffer = buffers[name]; s.playbackRate.value = rate; s.connect(chain(gain, pan).g); s.start();
  },
  thunder() { setTimeout(() => sound.play(Math.random() < 0.65 ? "thunder1" : "thunder2", 0.42, Math.random() - 0.5), 250 + Math.random() * 700); },      // light arrives before sound
  horn() {                                                 // train horn: five notes together, two long blasts
    if (!ctx) return; const soft = ctx.createBiquadFilter(), { g } = chain(0, 0.35), t = ctx.currentTime; soft.type = "lowpass"; soft.frequency.value = 1500; soft.connect(g);
    for (const f of [311, 370, 415, 494, 622]) for (const d of [-3, 3]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = d; o.connect(soft); o.start(t); o.stop(t + 3.1); }
    for (const [at, v] of [[0, 0], [0.08, 0.055], [0.8, 0.055], [0.95, 0], [1.15, 0], [1.25, 0.065], [2.7, 0.065], [3, 0]]) g.gain.linearRampToValueAtTime(v, t + at);
  },
  siren(active, far = 0, from = -0.85) {                   // drives in from the left, then the driver switches it off; far: seconds it needs from far down the road
    if (!ctx || !loops.siren) return;
    const { g, p } = loops.siren, t = ctx.currentTime; clearTimeout(sirenOff); p.pan.cancelScheduledValues(t); g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
    if (!active) return level(g, 0, 0.5);
    if (far > 3) {                                        // faint at first, louder as it comes nearer
      g.gain.setValueAtTime(0.012, t); g.gain.exponentialRampToValueAtTime(0.3, t + far); p.pan.setValueAtTime(from, t); p.pan.linearRampToValueAtTime(from * 0.2, t + far);
      sirenOff = setTimeout(() => level(g, 0, 1.5), (far + 2.2) * 1000); return;
    }
    p.pan.setValueAtTime(-0.85, t); p.pan.linearRampToValueAtTime(-0.2, t + 3); level(g, 0.22, 1.8); sirenOff = setTimeout(() => level(g, 0, 1.2), 4200);
  },
  think(active) {
    clearInterval(blips); if (!active || !ctx) return;
    blips = setInterval(() => tone([523, 587, 659, 784, 880, 1047][Math.floor(Math.random() * 6)], 0, 0.12, 0.035, Math.random() < 0.5 ? -0.6 : 0.6), 85);
  },
  answer(a, b) { if (!ctx) return; for (const [s, at, pan] of [[a, 0, -0.5], [b, 0.32, 0.5]]) { tone(NOTE[s - 1], at, 1.5, 0.2, pan); tone(NOTE[s - 1] * 2, at, 0.8, 0.05, pan); } },
  loudness() {                                             // used by the tests
    if (!meter) return 0;
    const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
  },
  state: () => ({ context: ctx?.state, loaded: Object.keys(buffers).length, wanted: LOOPS.length + SHOTS.length }),
};
