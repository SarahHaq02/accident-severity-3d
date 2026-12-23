"""Hugging Face Space: one input, answers from both models.

API endpoint: /predict  (see README.md for an example call)
No token is needed here. If one is ever needed, store it as a Space secret, never in this file.
"""
import json
import math
import os
import threading
import time
from collections import OrderedDict
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

try:                    # free Spaces run on ZeroGPU, which needs this decorator
    if "SPACE_ID" in os.environ:            # ZeroGPU copies this process for each answer; a copy of running threads would hang
        os.environ["OMP_NUM_THREADS"] = "1"
    import spaces
    on_gpu = spaces.GPU(duration=10)      # seconds asked for per answer; a small number lets visitors ask more often
except ImportError:     # on a normal computer it does nothing
    def on_gpu(f):
        return f

import gradio as gr
import numpy as np
import pandas as pd
import torch
from safetensors.torch import load_file
from xgboost import XGBClassifier

from features import FEATURES, ROAD_FLAGS, ROAD_TYPES, WEATHER_GROUPS, to_matrix
from marble import AGENTS, OUR_SLM, Slm, coordinate, describe, reply_from, short_prompt
from model_b import CnnBiLstmAttention

HERE = Path(__file__).parent
FLAGS = [f.lower() for f in ROAD_FLAGS]


def model_file(name):
    """Use the local copy if there is one, otherwise download it from the model repo on the Hub."""
    local = HERE / "models" / name
    if local.exists():
        return str(local)
    from huggingface_hub import hf_hub_download
    return hf_hub_download(os.environ["MODEL_REPO"], name)


PREP = json.load(open(model_file("prep.json")))
MODEL_A = XGBClassifier()
MODEL_A.load_model(model_file("model_a.ubj"))
ADAPTER = [Path(model_file(f"slm_agents/adapter_{f}")).parent for f in ("config.json", "model.safetensors")][0]
SLM_CPU = Slm(OUR_SLM, adapter=ADAPTER)
SLM_GPU = Slm(OUR_SLM, adapter=ADAPTER, device="cuda") if torch.cuda.is_available() else None
MODEL_B = CnnBiLstmAttention(len(FEATURES))
MODEL_B.load_state_dict(load_file(model_file("model_b.safetensors")))
MODEL_B.eval()


def is_night(lat, month, hour):
    """True when the sun is below the horizon (good to about half an hour)."""
    tilt = math.radians(23.44) * math.sin(2 * math.pi * (284 + month * 30.4 - 15) / 365)
    angle = math.radians(15 * (hour - 12.5))
    la = math.radians(lat)
    return math.sin(la) * math.sin(tilt) + math.cos(la) * math.cos(tilt) * math.cos(angle) < 0


def ask_on_cpu(prompts):
    return SLM_CPU.judge(prompts)


@on_gpu
def ask_on_gpu(prompts):
    """Only the language model uses the graphics card. The trees and Model B are fast on the processor."""
    return SLM_GPU.judge(prompts)


# On ZeroGPU, an answer of the language model in this process blocks the graphics card for later answers.
# So a second process, started here, gives the answers of the processor.
HELPER = ProcessPoolExecutor(1, mp_context=get_context("fork")) if SLM_GPU else None
if HELPER:
    HELPER.submit(ask_on_cpu, [short_prompt(a, "Clear weather.") for a in AGENTS]).result()


def ask_marble(row, x, judge):
    """Model A: the decision trees and the four language model agents answer, then the rules decide."""
    trees = MODEL_A.predict_proba(x)[0]
    texts = describe(row)
    replies = dict(zip(AGENTS, map(reply_from, judge([short_prompt(a, texts[a]) for a in AGENTS]))))
    r = coordinate(trees, replies)
    total = sum(r["scores"])
    share = trees if r["decided_by"] == "ml" else [s / total for s in r["scores"]]      # the bars show whatever decided the answer
    return r, share


def answer(probabilities, ms):
    p = [round(float(v), 4) for v in probabilities]
    return {"severity": int(np.argmax(p)) + 1, "confidence": max(p), "probabilities": p,
            "expected_severity": round(sum((i + 1) * v for i, v in enumerate(p)), 3), "ms": round(ms, 2)}


def make_row(lat, lng, month, weekday, hour, weather, road, flags, temperature, humidity, pressure, visibility, wind_speed, precipitation):
    """The inputs as one row of the data, with the same columns as in training."""
    if not (24 <= lat <= 50 and -125 <= lng <= -66):
        raise gr.Error("Pick a location inside the mainland United States.")
    if weather not in WEATHER_GROUPS or road not in ROAD_TYPES:
        raise gr.Error("Unknown weather or road type.")
    row = {"lat": lat, "lng": lng, "month": month, "day": weekday, "hour": hour, "night": int(is_night(lat, month, hour)),
           "weather": WEATHER_GROUPS.index(weather), "road": ROAD_TYPES.index(road), "temperature": temperature,
           "humidity": humidity, "pressure": pressure, "visibility": visibility, "wind_speed": wind_speed, "precipitation": precipitation}
    chosen = {str(f).lower() for f in (flags or [])}
    row.update({f: int(f in chosen) for f in FLAGS})
    return row


class Remembered:
    """The answers of the language model agents, kept by their exact question. A question always gets the same answer
    (one pass through the model, no sampling; only the last of about seven digits can differ), so a kept answer is that answer. Each agent's question holds only its own facts:
    when only the hour changes, only the time agent reads again, and the answer comes about four times sooner."""

    def __init__(self, ask, size=20000):
        self.ask, self.size, self.kept, self.lock = ask, size, OrderedDict(), threading.Lock()

    def __call__(self, prompts):
        keys = [json.dumps(p) for p in prompts]
        with self.lock:
            known = {k: self.kept[k] for k in keys if k in self.kept}
        new = [i for i, k in enumerate(keys) if k not in known]
        if new:
            known.update(zip((keys[i] for i in new), self.ask([prompts[i] for i in new])))
        with self.lock:
            for k in keys:
                self.kept[k] = known[k]
                self.kept.move_to_end(k)
            while len(self.kept) > self.size:
                self.kept.popitem(last=False)
        return [known[k] for k in keys]


cpu_judge = Remembered(lambda prompts: HELPER.submit(ask_on_cpu, prompts).result() if HELPER else ask_on_cpu(prompts))
gpu_judge = Remembered(ask_on_gpu)      # the graphics card calculates with fewer digits, so it keeps its own answers


def predict(lat, lng, month, weekday, hour, weather, road, flags, temperature, humidity, pressure, visibility, wind_speed, precipitation, judge=None):
    """Return the severity (1 to 4) predicted by Model A and Model B for one situation."""
    row = make_row(lat, lng, month, weekday, hour, weather, road, flags, temperature, humidity, pressure, visibility, wind_speed, precipitation)
    x = to_matrix(pd.DataFrame([row]).astype("float64"), PREP)

    t = time.perf_counter()
    a, share = ask_marble(row, x, judge or cpu_judge)
    ms_a = (time.perf_counter() - t) * 1000
    t = time.perf_counter()
    with torch.inference_mode():
        b = torch.softmax(MODEL_B(torch.from_numpy(x)), dim=1)[0].numpy()
    ms_b = (time.perf_counter() - t) * 1000
    return {"model_a": {**answer(share, ms_a), "severity": a["severity"], "confidence": round(a["confidence"], 4), "votes": a["votes"], "decided_by": a["decided_by"]}, "model_b": answer(b, ms_b), "night": bool(row["night"])}


def predict_day(lat, lng, month, weekday, hour, weather, road, flags, temperature, humidity, pressure, visibility, wind_speed, precipitation):
    """The same situation at every full hour of the day, sent hour by hour as soon as each one is ready.
    The day starts at the given hour and goes round to the hour before it. Only the time agent of Model A reads a new
    text each hour; the texts of the other agents repeat, and their kept answers are used (see Remembered)."""
    inputs = [lat, lng, month, weekday, hour, weather, road, flags, temperature, humidity, pressure, visibility, wind_speed, precipitation]
    start = int(hour) % 24
    for i in range(24):
        inputs[4] = (start + i) % 24
        yield {"hour": inputs[4], **predict(*inputs)}


def predict_gpu(*situation):
    """Like predict, with the language model on the graphics card. Free visitors may have to wait for one, so the website uses /predict.
    The card calculates with fewer digits, so a vote can change when two severities are almost equal."""
    return predict(*situation, judge=gpu_judge)


page = gr.Interface(
    predict,
    [gr.Number(34.05, label="Latitude"), gr.Number(-118.24, label="Longitude"), gr.Slider(1, 12, 6, step=1, label="Month"),
     gr.Slider(0, 6, 4, step=1, label="Weekday (0 = Monday)"), gr.Slider(0, 23.5, 17, step=0.5, label="Hour"),
     gr.Radio(WEATHER_GROUPS, value="clear", label="Weather"), gr.Radio(ROAD_TYPES, value="highway", label="Road type"),
     gr.CheckboxGroup(FLAGS, label="Nearby"), gr.Number(64, label="Temperature (F)"), gr.Number(67, label="Humidity (%)"),
     gr.Number(29.8, label="Pressure (in)"), gr.Number(10, label="Visibility (mi)"), gr.Number(7, label="Wind (mph)"),
     gr.Number(0, label="Precipitation (in)")],
    gr.JSON(label="Both models"),
    title="Road Accident Severity: two models compared",
    description="### [Open the 3D website](https://sarahhaq02.github.io/accident-severity-3d/)\n\nThis page is the plain form behind it. Model A is MARBLE: gradient boosting and four language model agents that vote. Model B is a CNN-BiLSTM-Attention network. Trained on US Accidents (2016-2023). For study only, not for real safety decisions.",
    api_name="predict",
)

with gr.Blocks(title="Road Accident Severity") as demo:
    page.render()
    day = gr.JSON(visible=False)        # for the time-lapse of the website: no part of the form
    gr.Button("Every hour of the day", visible=False).click(predict_day, page.input_components, day, api_name="predict_day")
    if SLM_GPU:
        gr.Button("Ask on the graphics card (may have to wait)").click(predict_gpu, page.input_components, page.output_components, api_name="predict_gpu")

if __name__ == "__main__":
    demo.launch()
