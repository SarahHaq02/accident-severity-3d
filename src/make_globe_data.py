"""Data for the globe that is not part of the models:
1. web/data/accidents.bin and accidents.json: a random sample of real accidents (place, local time, year, month, severity), for the
   layer that lights each accident at its own hour, and the real number of accidents for each year and hour.
2. web/assets/earth/seasons.webp: snow cover and resting vegetation for every month of 2021, from NASA MODIS (GIBS).
3. web/assets/earth/us_relief.webp: height of the land (NASA SRTM, GIBS) and where the water is, for hill shading and the shine of the sea.
python src/make_globe_data.py   (needs the raw US Accidents files in data/raw and an internet connection for NASA GIBS)"""
import io, json, re, urllib.request
from pathlib import Path
import numpy as np, pandas as pd
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data/gibs"; CACHE.mkdir(parents=True, exist_ok=True)
WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&FORMAT=image/png&TRANSPARENT=TRUE"
SAMPLE, SEED, YEAR = 90_000, 2025, 2021


def fetch(name, url):
    f = CACHE / name
    if not f.exists(): f.write_bytes(urllib.request.urlopen(url, timeout=120).read())
    return np.asarray(Image.open(f).convert("RGBA"))


def scale(name):
    """NASA colour scale: colour -> value. Values are written like [a,b) or [a]."""
    x = (urllib.request.urlopen(f"https://gibs.earthdata.nasa.gov/colormaps/v1.3/{name}.xml", timeout=60).read().decode())
    table = {}
    for rgb, v in re.findall(r'rgb="([\d,]+)"[^>]*?value="\[([^\]\)]*)[\]\)]"', x):
        lo = [float(s) for s in v.split(",")]; table[tuple(map(int, rgb.split(",")))] = sum(lo) / len(lo)
    return table


def values(img, table):
    """Picture in a NASA colour scale -> numbers; transparent or unknown colours -> NaN."""
    out = np.full(img.shape[:2], np.nan, "float32"); keys = np.array(list(table)); vals = np.array(list(table.values()), "float32")
    rgb, seen = img[..., :3].reshape(-1, 3).astype(int), img[..., 3].reshape(-1) > 0
    code = (rgb[:, 0] << 16) | (rgb[:, 1] << 8) | rgb[:, 2]; kcode = (keys[:, 0] << 16) | (keys[:, 1] << 8) | keys[:, 2]
    order = np.argsort(kcode); pos = np.clip(np.searchsorted(kcode[order], code), 0, len(kcode) - 1); hit = kcode[order][pos] == code
    flat = out.reshape(-1); flat[seen & hit] = vals[order][pos][seen & hit]
    return out


def fill(a, where):
    """Fills the missing cells inside `where` with the nearest known value."""
    miss = np.isnan(a); idx = ndimage.distance_transform_edt(miss, return_distances=False, return_indices=True)
    b = a[tuple(idx)]; b[~where] = 0; return np.nan_to_num(b)


# ---------- 1. real accidents: where, at what local time, which year, how severe ----------
raw = sorted((ROOT / "data/raw").glob("*.parquet"))
d = pd.concat([pd.read_parquet(f, columns=["Start_Time", "Timezone", "Start_Lat", "Start_Lng", "Severity"]) for f in raw], ignore_index=True)
t = pd.to_datetime(d["Start_Time"].astype(str).str.slice(0, 19), errors="coerce"); ok = t.dt.year.between(2016, 2023) & d["Start_Lat"].between(24, 50) & d["Start_Lng"].between(-125, -66.5)
d, t = d[ok], t[ok]
zone = d["Timezone"].map({"US/Eastern": 0, "US/Central": 1, "US/Mountain": 2, "US/Pacific": 3})
zone = zone.fillna(np.clip(np.round((-d["Start_Lng"] - 75) / 15), 0, 3)).astype(int)      # a few rows have no time zone: guess it from the longitude
hours = np.zeros((8, 24), int); np.add.at(hours, (t.dt.year.values - 2016, t.dt.hour.values), 1)
pick = np.random.default_rng(SEED).choice(len(d), SAMPLE, replace=False); pick.sort()
s, ts = d.iloc[pick], t.iloc[pick]
lat = np.round((s["Start_Lat"].values - 24) / 26 * 65535).astype("<u2"); lng = np.round((s["Start_Lng"].values + 125) / 58.5 * 65535).astype("<u2")
minute = ((ts.dt.hour.values * 60 + ts.dt.minute.values) // 6).astype("u1")                     # time of day in steps of 6 minutes
info = ((ts.dt.year.values - 2016) | (s["Severity"].values - 1) << 3 | zone.iloc[pick].values << 5 | (ts.dt.month.values - 1) << 7).astype("<u2")
(ROOT / "web/data/accidents.bin").write_bytes(lat.tobytes() + lng.tobytes() + info.tobytes() + minute.tobytes())
json.dump({"sample": SAMPLE, "total": int(len(d)), "years": list(range(2016, 2024)), "hours": hours.tolist(),
           "layout": "uint16 lat[n], uint16 lng[n], uint16 info[n] (bits 0-2 year-2016, 3-4 severity-1, 5-6 zone east..pacific, 7-10 month-1), uint8 time[n] (6-minute steps)",
           "lat": [24, 50], "lng": [-125, -66.5]}, open(ROOT / "web/data/accidents.json", "w"))
print("accidents:", len(d), "sample", SAMPLE, "per year", hours.sum(1).tolist())

# ---------- 2. seasons: snow cover and resting plants, month by month ----------
BOX, PX = (-170, 5, -40, 80), 3          # degrees of the area, pixels per degree
w, h = (BOX[2] - BOX[0]) * PX, (BOX[3] - BOX[1]) * PX
snow_scale, green_scale = scale("MODIS_NDSI_Snow_Cover"), scale("MODIS_L3_NDVI")
get = lambda layer, m: fetch(f"{layer}_{YEAR}{m:02d}.png", f"{WMS}&LAYERS={layer}&BBOX={','.join(map(str, BOX))}&WIDTH={w}&HEIGHT={h}&TIME={YEAR}-{m:02d}-01")
snow = np.stack([values(get("MODIS_Terra_L3_Snow_Cover_Monthly_Average_Pct", m), snow_scale) for m in range(1, 13)])
green = np.stack([values(get("MODIS_Terra_L3_NDVI_Monthly", m), green_scale) for m in range(1, 13)])
land = np.isfinite(green).any(0) | np.isfinite(snow).any(0)
most = np.nanmax(np.where(np.isfinite(green), green, -1), 0)
atlas = np.zeros((3 * h, 4 * w, 3), "u1")
lat_rows = BOX[3] - (np.arange(h) + 0.5) / PX
for m in range(12):
    # NASA leaves the places without snow empty, so empty means no snow; only the dark Arctic winter has no picture at all, and its land is under snow
    sn = np.nan_to_num(snow[m] / 100); sn[(lat_rows[:, None] > 58) & np.isnan(snow[m]) & land & (m in (0, 1, 10, 11))] = 1
    rest = np.clip(1 - np.where(np.isfinite(green[m]), green[m], most) / np.maximum(most, 0.05), 0, 1) * np.clip((most - 0.25) / 0.3, 0, 1)      # how far the plants are from their greenest month; no picture: no change
    y, x = divmod(m, 4); atlas[y * h:(y + 1) * h, x * w:(x + 1) * w, 0] = np.round(sn * 255); atlas[y * h:(y + 1) * h, x * w:(x + 1) * w, 1] = np.round(rest * 255)
Image.fromarray(atlas).save(ROOT / "web/assets/earth/seasons.webp", lossless=True, method=6)
print("seasons:", atlas.shape, "January snow on land", round(float(atlas[:h, :w, 0][land].mean() / 2.55), 1), "%")

# ---------- 3. height of the land and the water, for North America ----------
EBOX, EPX = (-140, 8, -50, 62), 12
ew, eh = (EBOX[2] - EBOX[0]) * EPX, (EBOX[3] - EBOX[1]) * EPX
img = fetch("SRTM_Color_Index.png", f"{WMS}&LAYERS=SRTM_Color_Index&BBOX={','.join(map(str, EBOX))}&WIDTH={ew}&HEIGHT={eh}")
height = values(img, scale("SRTM_Color_Index")); height[height < 0] = 0
mask = fetch("MODIS_Land_Water_Mask.png", f"{WMS}&LAYERS=MODIS_Terra_L3_Land_Water_Mask&BBOX={','.join(map(str, EBOX))}&WIDTH={ew}&HEIGHT={eh}")
water = mask[..., 3] > 0                                                                  # NASA MODIS: sea, the Great Lakes and the other lakes
height = fill(np.where(water, 0, height), ~water)                                         # SRTM has no data above 60 degrees north and a few holes: the nearest known height
relief = np.zeros((eh, ew, 3), "u1"); relief[..., 0] = np.round(np.clip(height / 4500, 0, 1) * 255); relief[..., 1] = water * 255
Image.fromarray(relief).save(ROOT / "web/assets/earth/us_relief.webp", lossless=True, method=6)
print("relief:", relief.shape, "highest", int(np.nanmax(height)), "m, water share", round(float(water.mean()), 2))
