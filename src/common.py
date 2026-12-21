"""Things both models share: the data, the class weights, the metrics."""
import json
from pathlib import Path
import numpy as np
from sklearn.metrics import accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score, mean_absolute_error

ROOT = Path(__file__).resolve().parents[1]
THREADS = 6


def load():
    z = np.load(ROOT / "data/processed/splits.npz")
    return {k: z[k] for k in z.files}


def pick(y, n, seed):
    """n random rows of each severity."""
    rng = np.random.default_rng(seed)
    return np.concatenate([rng.choice(np.flatnonzero(y == k), n, replace=False) for k in range(4)])


def class_weights(y, power=0.5):
    """0.5: rare severities count more, without drowning the common one. 1.0: all four severities count the same."""
    w = 1 / (np.bincount(y, minlength=4) / len(y)) ** power
    return (w / (w[y].mean())).astype("float32")


def score(y, p):
    return {"accuracy": accuracy_score(y, p), "macro_f1": f1_score(y, p, average="macro"),
            "weighted_f1": f1_score(y, p, average="weighted"), "balanced_accuracy": balanced_accuracy_score(y, p),
            "mae": mean_absolute_error(y, p), "recall_per_severity": (np.diag(c := confusion_matrix(y, p, labels=range(4))) / c.sum(1)).tolist(),
            "confusion": c.tolist()}


def save(name, d):
    (ROOT / "results").mkdir(exist_ok=True)
    json.dump(d, open(ROOT / f"results/{name}.json", "w"), indent=1)
    print(name, {k: round(v, 4) for k, v in d["test"].items() if isinstance(v, float)}, "recall", [round(v, 3) for v in d["test"]["recall_per_severity"]], flush=True)
