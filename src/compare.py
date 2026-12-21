"""Put MARBLE together from its saved parts and compare everything on the same two tests:
the balanced test (1,000 accidents, 250 of each severity) and the real-traffic test (3,000 random accidents, so 78.5% have severity 2).
The paper's ready-made language model is slow on a small graphics card, so it is tested on 100 of the 1,000 (a random part)."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, torch
from safetensors.torch import load_file
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error
from xgboost import XGBClassifier
from common import ROOT, THREADS, load
from marble import AGENTS, coordinate, read_json_lines, reply_from
from model_b import CnnBiLstmAttention

torch.set_num_threads(THREADS)
d = load(); T = {"test": np.load(ROOT / "data/processed/shared_test.npy"), "real": np.load(ROOT / "data/processed/real_test.npy")}
X, Y = {k: d["X_test"][t] for k, t in T.items()}, {k: d["y_test"][t] for k, t in T.items()}


def spread(f, n):
    """95% range: the measure is taken again on 1,000 random draws of the test accidents."""
    rng = np.random.default_rng(0)
    return np.percentile([f(rng.integers(0, n, n)) for _ in range(1000)], [2.5, 97.5]).tolist()


def scores(p, on=None, part="test"):
    y = Y[part] if on is None else Y[part][on]; p = p if on is None else p[on]
    return {"accuracy": accuracy_score(y, p), "accuracy_95": spread(lambda i: (y[i] == p[i]).mean(), len(y)), "macro_f1": f1_score(y, p, average="macro"),
            "mae": mean_absolute_error(y, p), "recall_per_severity": [float((p[y == k] == k).mean()) for k in range(4)]}


def both(answers):
    """answers: {"test": ..., "real": ...} -> one flat table row; the real-traffic values start with real_."""
    return {**scores(answers["test"]), **{"real_" + k: v for k, v in scores(answers["real"], part="real").items()}}


def marble(ml, replies, without=()):
    """ml: probabilities of the machine learning agent. replies: one {agent: reply} per accident."""
    if "ml" in without:
        ml = np.tile([0, 1e-9, 0, 0], (len(ml), 1))      # an agent with no confidence has no weight in the vote
    return np.array([coordinate(m, {a: q for a, q in r.items() if a not in without})["severity"] - 1 for m, r in zip(ml, replies)])


def xgb(name):
    m = XGBClassifier(); m.load_model(ROOT / f"models/{name}.ubj"); return {k: m.predict_proba(x) for k, x in X.items()}


def model_b(name):
    net = CnnBiLstmAttention(X["test"].shape[1]); net.load_state_dict(load_file(ROOT / f"models/{name}.safetensors")); net.eval()
    with torch.inference_mode():
        return {k: net(torch.from_numpy(x)).argmax(1).numpy() for k, x in X.items()}


tuned = {k: [{a: reply_from(p[j]) for j, a in enumerate(AGENTS)} for p in np.load(ROOT / f"data/processed/slm_tuned_{k}.npy")] for k in T}
ready = [dict() for _ in Y["test"]]
for r in read_json_lines(ROOT / "results/agents.jsonl"):
    ready[r["row"]][r["agent"]] = r["read"]
some = np.array([i for i, r in enumerate(ready) if len(r) == 4]); assert len(some) == 100, "run_agents.py is not finished"
gb = np.load(ROOT / "data/processed/low_data_gb.npy")    # gradient boosting trained on 500 accidents per severity, five runs, balanced test

first = lambda ps: {k: p.argmax(1) for k, p in ps.items()}
voted = lambda ps: {k: marble(p, tuned[k]) for k, p in ps.items()}
mean = lambda runs: {k: np.mean([r[k] for r in runs], 0).tolist() for k in runs[0]}
part, equal = xgb("model_a"), xgb("equal_model_a"); b, b_equal, a = model_b("model_b"), model_b("equal_model_b"), voted(part)
out = {
    "ready_accidents": len(some),
    "small_data": {"Gradient Boosting alone": mean([scores(g.argmax(1)) for g in gb]), "MARBLE, our fine-tuned agents": mean([scores(marble(g, tuned["test"])) for g in gb]),
                   "Gradient Boosting alone, same 100": mean([scores(g.argmax(1), some) for g in gb]), "MARBLE, ready-made agents, same 100": mean([scores(marble(g, ready), some) for g in gb])},
    "all_data": {"XGBoost alone": both(first(part)), "MARBLE, our fine-tuned agents": both(a), "CNN-BiLSTM-Attention": both(b)},
    "equal_balance": {"XGBoost alone": both(first(equal)), "MARBLE, our fine-tuned agents": both(voted(equal)), "CNN-BiLSTM-Attention": both(b_equal)},
    "lead_of_a_95": {k: spread(lambda i: (a[k][i] == Y[k][i]).mean() - (b[k][i] == Y[k][i]).mean(), len(Y[k])) for k in T},     # accuracy of Model A minus Model B on the same accidents
    "agents": {"ready-made": {j: float(np.mean([(ready[i][j] or {"severity": 0})["severity"] - 1 == Y["test"][i] for i in some])) for j in AGENTS},
               "fine-tuned": {j: float(np.mean([r[j]["severity"] - 1 == y for r, y in zip(tuned["test"], Y["test"])])) for j in AGENTS}},
    "ready_made_answers": {j: np.bincount([(ready[i][j] or {"severity": 0})["severity"] for i in some], minlength=5).tolist() for j in AGENTS},       # first number: reply could not be read
    "without_one_agent": {w: mean([scores(marble(g, tuned["test"], {w})) for g in gb])["accuracy"] for w in ("ml", *AGENTS)},
    "decided_by_ml": {k: float(np.mean([coordinate(m, r)["decided_by"] == "ml" for m, r in zip(part[k], tuned[k])])) for k in T},
    "changed_by_agents": {k: float((a[k] != part[k].argmax(1)).mean()) for k in T},
}
json.dump(out, open(ROOT / "results/comparison.json", "w"), indent=1)
for g in ("small_data", "all_data", "equal_balance"):
    print("\n" + g)
    for n, s in out[g].items():
        show = lambda q: f"accuracy {s[q + 'accuracy']:.3f} ({s[q + 'accuracy_95'][0]:.3f}-{s[q + 'accuracy_95'][1]:.3f}) F1 {s[q + 'macro_f1']:.3f} MAE {s[q + 'mae']:.3f} recall {[round(v, 2) for v in s[q + 'recall_per_severity']]}"
        print(f"  {n:36} {show('')}" + (f"\n{'real traffic':>38} {show('real_')}" if "real_mae" in s else ""))
for k in list(out)[4:]:
    print(k, out[k])
