"""How much can each language model agent know at best? XGBoost gets only the columns that one agent sees, learns from 7,000 accidents of
each severity (far more than the paper's 500), and is tested on the 1,000 shared accidents. Average of 3 runs. A guess is right 25% of the time."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from xgboost import XGBClassifier
from common import ROOT, THREADS, load, pick
from features import FEATURES, ROAD_FLAGS, factor

SEES = {"environment": ["temperature", "humidity", "pressure", "visibility", "wind_speed", "precipitation", "weather", "night"], "infrastructure": ["road", *map(str.lower, ROAD_FLAGS)],
        "spatial": ["lat", "lng"], "temporal": ["hour", "month", "day", "weekend"]}
d = load(); t = np.load(ROOT / "data/processed/shared_test.npy"); out = {}
for agent, factors in {**SEES, "all together": sum(SEES.values(), [])}.items():
    use = [i for i, f in enumerate(FEATURES) if factor(f) in factors]; hits = []
    for seed in range(3):
        i = pick(d["y_train"], 7000, seed)
        model = XGBClassifier(n_estimators=300, max_depth=6, learning_rate=0.05, subsample=0.8, n_jobs=THREADS, random_state=seed).fit(d["X_train"][i][:, use], d["y_train"][i])
        hits.append(float((model.predict(d["X_test"][t][:, use]) == d["y_test"][t]).mean()))
    out[agent] = float(np.mean(hits)); print(f"{agent:15} {len(use):2} columns  accuracy {out[agent]:.3f}", flush=True)
json.dump(out, open(ROOT / "results/agent_limits.json", "w"), indent=1)
