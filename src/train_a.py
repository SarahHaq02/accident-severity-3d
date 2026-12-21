"""The machine learning agent of Model A (MARBLE uses tree ensembles for this agent): XGBoost, with Random Forest as a second check."""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from sklearn.ensemble import RandomForestClassifier
from xgboost import XGBClassifier
from common import ROOT, THREADS, class_weights, load, save, score

quick, equal = "--quick" in sys.argv, "--equal" in sys.argv         # --equal: every severity gets the same total weight
d = load(); n = 20_000 if quick else None
X, y, w = d["X_train"][:n], d["y_train"][:n], class_weights(d["y_train"], 1.0 if equal else 0.5)
t = time.perf_counter()
xgb = XGBClassifier(n_estimators=20 if quick else 800, max_depth=9, learning_rate=0.12, subsample=0.8, colsample_bytree=0.8,
                    min_child_weight=5, tree_method="hist", early_stopping_rounds=25, n_jobs=THREADS, random_state=42)
xgb.fit(X, y, sample_weight=w[y], eval_set=[(d["X_val"], d["y_val"])], sample_weight_eval_set=[w[d["y_val"]]], verbose=50)
t_xgb = time.perf_counter() - t
tag = "quick_" if quick else "equal_" if equal else ""
xgb.save_model(ROOT / f"models/{tag}model_a.ubj")
save(tag + "model_a", {"name": "XGBoost", "trees": int((xgb.best_iteration + 1) * 4), "train_seconds": t_xgb,
                       "size_mb": (ROOT / f"models/{tag}model_a.ubj").stat().st_size / 1e6,
                       "val": score(d["y_val"], xgb.predict(d["X_val"])), "test": score(d["y_test"], xgb.predict(d["X_test"]))})
if equal:
    sys.exit()
t = time.perf_counter()
rf = RandomForestClassifier(10 if quick else 120, max_depth=22, min_samples_leaf=3, class_weight=dict(enumerate(w.tolist())), n_jobs=THREADS, random_state=42).fit(X, y)
save(tag + "model_a_rf", {"name": "Random Forest", "train_seconds": time.perf_counter() - t, "test": score(d["y_test"], rf.predict(d["X_test"]))})
