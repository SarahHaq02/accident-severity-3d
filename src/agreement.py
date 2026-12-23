"""How often do the two models give different severities, and which one is right then?
Same tests as compare.py: the balanced test (1,000 accidents) and real traffic (3,000 random accidents).
The website marks these cases as "Models disagree". Writes results/agreement.json."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, torch
from safetensors.torch import load_file
from xgboost import XGBClassifier
from common import ROOT, THREADS, load
from marble import AGENTS, coordinate, reply_from
from model_b import CnnBiLstmAttention

torch.set_num_threads(THREADS)
d = load(); T = {"test": np.load(ROOT / "data/processed/shared_test.npy"), "real": np.load(ROOT / "data/processed/real_test.npy")}
X, Y = {k: d["X_test"][t] for k, t in T.items()}, {k: d["y_test"][t] for k, t in T.items()}

trees = XGBClassifier(); trees.load_model(ROOT / "models/model_a.ubj")
net = CnnBiLstmAttention(X["test"].shape[1]); net.load_state_dict(load_file(ROOT / "models/model_b.safetensors")); net.eval()
out = {}
for k in T:
    replies = [{a: reply_from(p[j]) for j, a in enumerate(AGENTS)} for p in np.load(ROOT / f"data/processed/slm_tuned_{k}.npy")]
    a = np.array([coordinate(m, r)["severity"] - 1 for m, r in zip(trees.predict_proba(X[k]), replies)])
    with torch.inference_mode():
        b = net(torch.from_numpy(X[k])).argmax(1).numpy()
    y, split = Y[k], a != b
    out[k] = {"accidents": len(y), "disagree": float(split.mean()),
              "agree_right": float((a[~split] == y[~split]).mean()),            # when both give the same answer, how often it is right
              "split_a_right": float((a[split] == y[split]).mean()), "split_b_right": float((b[split] == y[split]).mean()),
              "split_neither": float(((a[split] != y[split]) & (b[split] != y[split])).mean()),
              "split_one_level": float((np.abs(a - b)[split] == 1).mean()),     # share of the disagreements that are only one level apart
              "split_b_higher": float((b[split] > a[split]).mean())}            # share of the disagreements in which Model B says more severe
json.dump(out, open(ROOT / "results/agreement.json", "w"), indent=1)
for k, v in out.items():
    print(k, {n: round(x, 3) if isinstance(x, float) else x for n, x in v.items()})
