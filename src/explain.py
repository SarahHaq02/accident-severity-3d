"""SHAP: how much each input moves each model's answer, on the same 400 shared test accidents.
XGBoost has exact SHAP values built in. The neural network uses expected gradients (shap.GradientExplainer),
because DeepSHAP in the shap library does not support LSTM layers."""
import json, sys, warnings
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
warnings.filterwarnings("ignore")
import numpy as np, shap, torch
from safetensors.torch import load_file
from xgboost import Booster, DMatrix
from common import ROOT, THREADS, load
from features import FEATURES, factor
from model_b import CnnBiLstmAttention

NAMES = {"lat": "Latitude", "lng": "Longitude", "temperature": "Temperature", "humidity": "Humidity", "pressure": "Air pressure", "visibility": "Visibility",
         "wind_speed": "Wind", "precipitation": "Rain or snow amount", "weather": "Weather type", "hour": "Time of day", "month": "Month", "day": "Weekday",
         "weekend": "Weekend", "night": "Darkness", "road": "Road type", "amenity": "Shops or amenities", "bump": "Speed bump", "crossing": "Crossing",
         "give_way": "Give way sign", "junction": "Junction", "no_exit": "No exit", "railway": "Railway", "roundabout": "Roundabout", "station": "Station",
         "stop": "Stop sign", "traffic_calming": "Traffic calming", "traffic_signal": "Traffic signal"}


torch.set_num_threads(THREADS); torch.manual_seed(42)
d = load(); t = np.load(ROOT / "data/processed/shared_test.npy"); X = d["X_test"][np.random.default_rng(1).choice(t, 400, replace=False)]
back = d["X_train"][np.random.default_rng(0).choice(len(d["X_train"]), 300, replace=False)]
# Several columns can belong to one real input. SHAP values may be added up.
groups = list(dict.fromkeys(factor(f) for f in FEATURES)); G = np.stack([[factor(f) == g for f in FEATURES] for g in groups]).astype("float64")

a = Booster(); a.load_model(ROOT / "models/model_a.ubj")
margin = a.predict(DMatrix(X), output_margin=True); s = a.predict(DMatrix(X), pred_contribs=True)
print("XGBoost: SHAP values add up to the output, largest gap", float(np.abs(s.sum(2) - margin).max()), flush=True)
s_a = s[:, :, :-1]
b = CnnBiLstmAttention(X.shape[1]); b.load_state_dict(load_file(ROOT / "models/model_b.safetensors")); b.eval()
v = shap.GradientExplainer(b, torch.from_numpy(back)).shap_values(torch.from_numpy(X), nsamples=150, rseed=0)
s_b = np.moveaxis(np.asarray(v), -1, 1)
with torch.inference_mode():
    gap = (b(torch.from_numpy(X)) - b(torch.from_numpy(back)).mean(0)).numpy()
print("Neural network: how well the SHAP sums follow the output, correlation", round(float(np.corrcoef(s_b.sum(2).ravel(), gap.ravel())[0, 1]), 3))
out = {}
for name, sv in (("model_a", s_a), ("model_b", s_b)):
    share = np.abs(sv @ G.T).mean((0, 1)); share = share / share.sum()
    out[name] = sorted(([g, NAMES[g], round(float(x), 4)] for g, x in zip(groups, share)), key=lambda r: -r[2])
    print(name, [(r[1], f"{r[2]:.1%}") for r in out[name][:10]])
json.dump(out, open(ROOT / "results/shap.json", "w"), indent=1)
