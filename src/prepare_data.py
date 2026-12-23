"""Clean the 7.7M rows, take a 1,000,000-row sample and split it 80/10/10."""
import glob, json, sys
from pathlib import Path
import numpy as np, pandas as pd, pyarrow.parquet as pq
from sklearn.model_selection import train_test_split
sys.path.insert(0, str(Path(__file__).parent))
from features import RAW_COLUMNS, WEATHER_NUM, compact, to_matrix

ROOT = Path(__file__).resolve().parents[1]
N, SEED = 1_000_000, 42

parts = []
for f in sorted(glob.glob(str(ROOT / "data/raw/*.parquet"))):
    raw = pq.read_table(f, columns=RAW_COLUMNS).to_pandas()
    c = compact(raw)
    c["severity"] = raw["Severity"].astype("int8")
    # the same crash can be reported by two sources: same minute and same ~100 m spot
    c["key"] = pd.util.hash_pandas_object(pd.DataFrame({"t": raw["Start_Time"].str[:16], "a": raw["Start_Lat"].round(3),
                                                        "b": raw["Start_Lng"].round(3)}), index=False).to_numpy()
    parts.append(c); print(Path(f).name[:11], len(c), flush=True)
df = pd.concat(parts, ignore_index=True); total = len(df)
df = df.drop_duplicates("key").drop(columns="key").reset_index(drop=True)
print("rows", total, "-> after removing repeated reports", len(df))

# background layer for the 3D map and the crash scene: real history per 0.5 degree cell (number, mean severity, share of 1 to 4).
# src/make_history.py writes the same file on its own
h = df.assign(y=(df.lat * 2).round() / 2, x=(df.lng * 2).round() / 2)
g = h.groupby(["y", "x"]).severity.agg(["size", "mean"]).join(pd.crosstab([h.y, h.x], h.severity, normalize="index").reindex(columns=[1, 2, 3, 4], fill_value=0)).reset_index()
g = g[g["size"] >= 20]
json.dump([[float(r.y), float(r.x), int(r["size"]), round(float(r["mean"]), 3), *(round(float(r[k]), 3) for k in (1, 2, 3, 4))] for _, r in g.iterrows()],
          open(ROOT / "web/data/history.json", "w"), separators=(",", ":"))
print("map cells", len(g))

s, _ = train_test_split(df, train_size=N, stratify=df.severity, random_state=SEED)
tr, rest = train_test_split(s, train_size=0.8, stratify=s.severity, random_state=SEED)
va, te = train_test_split(rest, train_size=0.5, stratify=rest.severity, random_state=SEED)
prep = {"median": {n: float(tr[n].median()) for n in WEATHER_NUM.values()}}
X = to_matrix(tr, prep)
prep["mean"], prep["std"] = X.mean(0, dtype="float64").tolist(), (X.std(0, dtype="float64") + 1e-6).tolist()
json.dump(prep, open(ROOT / "models/prep.json", "w"))
np.savez(ROOT / "data/processed/splits.npz", **{f"X_{n}": to_matrix(d, prep) for n, d in (("train", tr), ("val", va), ("test", te))},
         **{f"y_{n}": (d.severity.to_numpy() - 1).astype("int64") for n, d in (("train", tr), ("val", va), ("test", te))})
te.to_parquet(ROOT / "data/processed/test_rows.parquet")
for n, d in (("train", tr), ("val", va), ("test", te)):
    print(n, len(d), d.severity.value_counts(normalize=True).sort_index().round(4).to_dict())
print("road types", df.road.value_counts(normalize=True).round(3).to_dict(), "| weather", df.weather.value_counts(normalize=True).round(3).to_dict())
