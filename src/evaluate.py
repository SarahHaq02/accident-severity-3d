"""Time both models on this computer's processor and write the results file for the website and the report.
Run it last, after compare.py and explain.py, with nothing else running so the timing is fair."""
import json, statistics, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pandas as pd, torch
from safetensors.torch import load_file
from xgboost import XGBClassifier
from common import ROOT, THREADS, load, score
from marble import AGENTS, OUR_SLM, Slm, coordinate, describe, reply_from, short_prompt
from model_b import CnnBiLstmAttention, risk_value

VARIANTS = ["both_part", "both_equal", "mse_part", "mse_equal", "only_cnn", "only_bilstm", "cnn_bilstm", "global", "top15"]      # short tests of Model B, 12 rounds each
read = lambda name: json.load(open(ROOT / f"results/{name}.json", encoding="utf-8"))
size = lambda *files: sum(Path(f).stat().st_size for f in files) / 1e6
torch.set_num_threads(THREADS)
d = load(); t = np.load(ROOT / "data/processed/shared_test.npy"); X = d["X_test"][t]
rows = pd.read_parquet(ROOT / "data/processed/slm_test_rows.parquet").to_dict("records")
xgb = XGBClassifier(); xgb.load_model(ROOT / "models/model_a.ubj"); xgb.set_params(n_jobs=THREADS)
slm = Slm(OUR_SLM, ROOT / "models/slm_agents")
net = CnnBiLstmAttention(X.shape[1]); net.load_state_dict(load_file(ROOT / "models/model_b.safetensors")); net.eval()


def run_a(i):
    text = describe(rows[i])
    p = slm.judge([short_prompt(a, text[a]) for a in AGENTS])
    return coordinate(xgb.predict_proba(X[i:i + 1])[0], dict(zip(AGENTS, map(reply_from, p))))["severity"]


def run_b(i):
    with torch.inference_mode():
        return int(net(torch.from_numpy(X[i:i + 1])).argmax()) + 1


ms = {}
for name, f, n in (("model_a", run_a, 12), ("xgboost", lambda i: xgb.predict_proba(X[i:i + 1]), 300), ("model_b", run_b, 300)):
    [f(i) for i in range(2)]; took = []                                                  # the first calls are slower
    for i in range(n):
        s = time.perf_counter(); f(i); took.append((time.perf_counter() - s) * 1000)
    ms[name] = statistics.median(took); print(name, f"{ms[name]:.1f} ms")

with torch.inference_mode():                                                               # Paper B measures the risk value itself, before it is rounded to a severity
    risk = torch.cat([risk_value(net(x)) for x in torch.from_numpy(d["X_test"]).split(8192)]).numpy()
real = d["y_test"][np.load(ROOT / "data/processed/real_test.npy")]                         # the 3,000 random accidents of compare.py
c, low, train_b = read("comparison"), read("low_data"), read("model_b")
from huggingface_hub import hf_hub_download
size_a = size(ROOT / "models/model_a.ubj", ROOT / "models/slm_agents/adapter_model.safetensors", hf_hub_download(OUR_SLM, "model.safetensors"))
a, b = c["all_data"]["MARBLE, our fine-tuned agents"], c["all_data"]["CNN-BiLSTM-Attention"]
out = {"model_a": {**a, "ms_single": ms["model_a"], "size_mb": size_a}, "model_b": {**b, "ms_single": ms["model_b"], "size_mb": train_b["size_mb"], "parameters": train_b["parameters"], "epochs": train_b["epochs"], "train_minutes": train_b["train_seconds"] / 60, "risk_mae": float(np.abs(risk - d["y_test"] - 1).mean())},
       "ms_xgboost": ms["xgboost"], "size_xgboost": size(ROOT / "models/model_a.ubj"), "shares": (np.bincount(d["y_test"], minlength=4) / len(d["y_test"])).tolist(), "baseline": score(d["y_test"], np.ones_like(d["y_test"])), "baseline_real": score(real, np.ones_like(real)), "comparison": c, "low_data": low, "agent_limits": read("agent_limits"), "full_test": {"xgboost": read("model_a")["test"], "random_forest": read("model_a_rf")["test"], "model_b": train_b["test"]},
       "variants": {n: {**{k: r["test"][k] for k in ("accuracy", "macro_f1", "mae", "balanced_accuracy")}, "minutes": r["train_seconds"] / 60, "parameters": r["parameters"]} for n in VARIANTS for r in [read(f"b_{n}")]},
       "shap": read("shap")}


def fill(x):
    """docs/findings.json holds sentences with gaps such as {a[accuracy]:.1%}; the measured values go in here."""
    if isinstance(x, str):
        return x.format(a=out["model_a"], b=out["model_b"], c=c, eq=c["equal_balance"], low=low, full_b=train_b["test"], v=out["variants"], limits=out["agent_limits"], baseline=out["baseline"], base_real=out["baseline_real"], speed=round(ms["model_a"] / ms["model_b"], -2))
    return [fill(v) for v in x] if isinstance(x, list) else {k: fill(v) for k, v in x.items()}


out.update(fill(json.load(open(ROOT / "docs/findings.json", encoding="utf-8"))))
json.dump(out, open(ROOT / "web/data/metrics.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print("wrote web/data/metrics.json")
