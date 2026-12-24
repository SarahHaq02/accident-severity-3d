// Searches for a good accident in a thread of its own, so the page never waits for the up to 90 tries of the physics.
// It sends back only which try was best; the page repeats that one try (crash.js).
import { plan } from "./scenes.js";

onmessage = ({ data: { key, id, want } }) => {
  const best = plan(id, want);
  postMessage({ key, seed: best?.seed, wide: best?.wide });
};
