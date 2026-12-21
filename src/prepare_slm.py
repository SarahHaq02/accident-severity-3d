"""Turn rows of the shared model input back into plain values, so the language model agents read exactly the same
accidents, with the same filled gaps, as the other models."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np, pandas as pd
from common import ROOT, load, pick
from features import FEATURES, ROAD_FLAGS, ROAD_TYPES, WEATHER_GROUPS, WEATHER_NUM, to_matrix

prep = json.load(open(ROOT / "models/prep.json"))


def plain(X, y):
    f = pd.DataFrame(X.astype("float64") * prep["std"] + prep["mean"], columns=FEATURES)
    turn = lambda n, period: np.round(np.arctan2(f[n + "_sin"], f[n + "_cos"]) / (2 * np.pi) * period % period * 60) / 60 % period
    out = f[["lat", "lng", *WEATHER_NUM.values()]].round(4) + 0.0
    out["hour"], out["day"] = turn("hour", 24), turn("day", 7).round().astype(int) % 7
    out["month"] = (turn("month", 12).round().astype(int) - 1) % 12 + 1
    out["night"] = f["night"].round().astype(int)
    out["weather"] = f[[f"weather_{g}" for g in WEATHER_GROUPS]].to_numpy().argmax(1)
    out["road"] = f[[f"road_{r}" for r in ROAD_TYPES]].to_numpy().argmax(1)
    for c in ROAD_FLAGS:
        out[c.lower()] = f[c.lower()].round().astype(int)
    out["severity"] = y + 1
    assert np.abs(to_matrix(out, prep) - X).max() < 0.02, "the rebuilt rows do not match the model input"
    return out.reset_index(drop=True)


d = load()
i, t = pick(d["y_train"], 500, 0), np.load(ROOT / "data/processed/shared_test.npy")      # the first run of low_data.py
plain(d["X_train"][i], d["y_train"][i]).to_parquet(ROOT / "data/processed/slm_train_rows.parquet")
v = pick(d["y_val"], 60, 0)
plain(d["X_val"][v], d["y_val"][v]).to_parquet(ROOT / "data/processed/slm_val_rows.parquet")
plain(d["X_test"][t], d["y_test"][t]).to_parquet(ROOT / "data/processed/slm_test_rows.parquet")
r = np.sort(np.random.default_rng(2025).choice(len(d["y_test"]), 3000, replace=False)); np.save(ROOT / "data/processed/real_test.npy", r)      # random accidents, as in real traffic
plain(d["X_test"][r], d["y_test"][r]).to_parquet(ROOT / "data/processed/slm_real_rows.parquet")
print("training accidents", len(i), "| balanced test", len(t), "| real traffic test", len(r))
