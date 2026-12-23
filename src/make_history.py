"""web/data/history.json: the real accidents of every 0.5 degree cell (about 50 km), for the map and the crash scene.
Each cell: [lat, lng, number of accidents, mean severity, share of severity 1, 2, 3, 4].
Same rows as src/prepare_data.py (all years, a crash reported twice counted once), so it can be made again without new training splits.
python src/make_history.py"""
import glob, json
from pathlib import Path
import pandas as pd, pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[1]
parts = []
for f in sorted(glob.glob(str(ROOT / "data/raw/*.parquet"))):
    raw = pq.read_table(f, columns=["Start_Time", "Start_Lat", "Start_Lng", "Severity"]).to_pandas()
    c = pd.DataFrame({"lat": raw["Start_Lat"].astype("float32"), "lng": raw["Start_Lng"].astype("float32"), "severity": raw["Severity"].astype("int8")})
    # the same crash can be reported by two sources: same minute and same ~100 m spot (as in prepare_data.py)
    c["key"] = pd.util.hash_pandas_object(pd.DataFrame({"t": raw["Start_Time"].str[:16], "a": raw["Start_Lat"].round(3), "b": raw["Start_Lng"].round(3)}), index=False).to_numpy()
    parts.append(c)
df = pd.concat(parts, ignore_index=True).drop_duplicates("key")
df = df.assign(y=(df.lat * 2).round() / 2, x=(df.lng * 2).round() / 2)
g = df.groupby(["y", "x"]).severity.agg(["size", "mean"])
share = pd.crosstab([df.y, df.x], df.severity, normalize="index").reindex(columns=[1, 2, 3, 4], fill_value=0)
g = g.join(share).reset_index(); g = g[g["size"] >= 20]
cells = [[float(r.y), float(r.x), int(r["size"]), round(float(r["mean"]), 3), *(round(float(r[k]), 3) for k in (1, 2, 3, 4))] for _, r in g.iterrows()]
json.dump(cells, open(ROOT / "web/data/history.json", "w"), separators=(",", ":"))
print("cells", len(cells), "accidents", int(g["size"].sum()))
