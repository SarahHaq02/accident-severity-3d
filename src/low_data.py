"""Repeat MARBLE's own setting: 500 training accidents per severity, a balanced test set, average of 5 runs.
Also writes the 1,000 test accidents (250 per severity) that every model is compared on."""
import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
import torch
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.svm import SVC
from torch import nn
from common import ROOT, THREADS, load, pick, score

RUNS, PER_CLASS, TEST_PER_CLASS = 5, 500, 250
torch.set_num_threads(THREADS)
d = load()


test = np.sort(pick(d["y_test"], TEST_PER_CLASS, 2024))
np.save(ROOT / "data/processed/shared_test.npy", test)
X, y = d["X_test"][test], d["y_test"][test]


class Lstm(nn.Module):
    """The features are read one after another, like the words of a sentence."""
    def __init__(self):
        super().__init__()
        self.lstm, self.out = nn.LSTM(1, 64, batch_first=True), nn.Linear(64, 4)

    def forward(self, x):
        return self.out(self.lstm(x.unsqueeze(2))[1][0][-1])


def lstm(X1, y1, seed):
    torch.manual_seed(seed)
    net, a, b = Lstm(), torch.from_numpy(X1), torch.from_numpy(y1)
    opt = torch.optim.Adam(net.parameters(), 3e-3)
    for _ in range(40):
        for i in torch.randperm(len(a)).split(64):
            loss = nn.functional.cross_entropy(net(a[i]), b[i]); opt.zero_grad(); loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0); opt.step()
    with torch.inference_mode():
        return net(torch.from_numpy(X)).argmax(1).numpy()


rows, gb_p = {}, []
for run in range(RUNS):
    i = pick(d["y_train"], PER_CLASS, run); X1, y1 = d["X_train"][i], d["y_train"][i]
    t = time.perf_counter()
    gb = GradientBoostingClassifier(random_state=run).fit(X1, y1); gb_p.append(gb.predict_proba(X))
    guess = {"Random Forest": RandomForestClassifier(300, random_state=run, n_jobs=THREADS).fit(X1, y1).predict(X),
             "Gradient Boosting": gb_p[-1].argmax(1), "Support Vector Machine": SVC(random_state=run).fit(X1, y1).predict(X), "LSTM": lstm(X1, y1, run)}
    for name, p in guess.items():
        rows.setdefault(name, []).append(score(y, p))
    print("run", run, {n: round(r[-1]["accuracy"], 3) for n, r in rows.items()}, f"{time.perf_counter() - t:.0f}s", flush=True)
np.save(ROOT / "data/processed/low_data_gb.npy", np.stack(gb_p))
out = {n: {k: {"mean": float(np.mean([r[k] for r in rs])), "std": float(np.std([r[k] for r in rs]))} for k in ("accuracy", "macro_f1", "mae")} for n, rs in rows.items()}
json.dump(out, open(ROOT / "results/low_data.json", "w"), indent=1)
for n, r in out.items():
    print(f"{n:24} accuracy {r['accuracy']['mean']:.3f} +- {r['accuracy']['std']:.3f}  macro F1 {r['macro_f1']['mean']:.3f}")
