import { API } from "./config.js";

// Gradio answers in two steps: first we send the input and get a ticket (event_id),
// then we read the result for that ticket.
export async function predict(values, seconds = 60) {
  if (!API) throw new Error("The Space address is not set yet. Add it in js/config.js.");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), seconds * 1000);
  try {
    const sent = await fetch(`${API}/gradio_api/call/predict`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: values }), signal: stop.signal,
    });
    if (!sent.ok) throw new Error(sent.status === 503 ? "The models are waking up. Try again in a minute." : `The server replied with error ${sent.status}.`);
    const { event_id } = await sent.json();
    const text = await (await fetch(`${API}/gradio_api/call/predict/${event_id}`, { signal: stop.signal })).text();
    return readResult(text);
  } catch (e) {
    if (e.name === "AbortError") throw new Error("The models took too long to answer. Please try again.");
    if (e instanceof TypeError) throw new Error("Could not reach the models. Check your connection, then try again.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function readResult(text) {
  for (const block of text.split("\n\n")) {
    const event = block.match(/^event: (.*)$/m)?.[1];
    const data = block.match(/^data: (.*)$/m)?.[1];
    if (event === "complete") return JSON.parse(data)[0];
    if (event === "error") {
      let info = null;
      try { info = JSON.parse(data); } catch { /* no details were sent */ }
      throw new Error(info?.error || (typeof info === "string" && info) || "The models could not answer this input.");
    }
  }
  throw new Error("The server sent an empty answer. Please try again.");
}
