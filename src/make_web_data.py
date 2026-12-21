"""Make the small data files the website needs: state borders and typical weather values."""
import json, urllib.request
from pathlib import Path
import pandas as pd
from features import WEATHER_GROUPS, WEATHER_NUM

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/data"

# state borders from us-atlas (US Census Bureau), stored as shared "arcs" that we join into rings
topo = json.load(urllib.request.urlopen("https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json", timeout=60))
(sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
arcs = []
for arc in topo["arcs"]:
    x = y = 0; pts = []
    for dx, dy in arc:
        x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
    arcs.append(pts)


def ring(ids):
    pts = []
    for i in ids:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        pts += a[1:] if pts else a
    keep = [pts[0]]                                   # drop points closer than ~3 km: smaller file, same look
    for p in pts[1:]:
        if abs(p[0] - keep[-1][0]) + abs(p[1] - keep[-1][1]) > 0.03: keep.append(p)
    return [[round(a, 3), round(b, 3)] for a, b in keep]


def area(r):
    return abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(r, r[1:] + r[:1]))) / 2


states = []
for g in topo["objects"]["states"]["geometries"]:
    if g["id"] in {"02", "15", "60", "66", "69", "72", "78"}: continue      # the data covers the mainland only
    polys = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
    rings = [r for r in (ring(p[0]) for p in polys) if len(r) > 3 and area(r) > 0.01]
    states.append({"name": g["properties"]["name"], "rings": rings})
json.dump(states, open(OUT / "states.json", "w"), separators=(",", ":"))

# typical (median) weather values for each weather group, from the real accident rows
rows = pd.read_parquet(ROOT / "data/processed/test_rows.parquet")
presets = {w: {c: round(float(rows.loc[rows.weather == i, c].median()), 2) for c in WEATHER_NUM.values()} for i, w in enumerate(WEATHER_GROUPS)}
json.dump(presets, open(OUT / "presets.json", "w"), indent=1)
print("states", len(states), "| borders KB", (OUT / "states.json").stat().st_size // 1024, "|", presets)
