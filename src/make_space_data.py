"""Pictures for the space behind the Earth, in web/assets/space/:
1. milkyway.webp: the Milky Way in celestial coordinates (NASA SVS Deep Star Maps 2020, the version without the bright stars).
2. stars.bin: the 9,000 stars that the eye can see (Yale Bright Star Catalogue, magnitude 6.5 or brighter): place, brightness and colour.
3. moon.webp: the Moon (NASA CGI Moon Kit: LRO colour, and LOLA heights in the alpha channel).
4. jupiter, saturn, saturn_ring, mars, venus: planet pictures from Solar System Scope (CC BY 4.0), made smaller.
python src/make_space_data.py   (downloads about 40 MB the first time and keeps them in data/space)"""
import gzip, os, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

os.environ["OPENCV_IO_ENABLE_OPENEXR"] = "1"
import cv2  # noqa: E402  (reads the NASA EXR file; the setting above must come first)

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data/space"; CACHE.mkdir(parents=True, exist_ok=True)
OUT = ROOT / "web/assets/space"; OUT.mkdir(parents=True, exist_ok=True)
SVS = "https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000"
SSS = "https://www.solarsystemscope.com/textures/download"
FILES = {
    "milkyway_2020_4k.exr": f"{SVS}/a004800/a004851/milkyway_2020_4k.exr",
    "lroc_color_2k.jpg": f"{SVS}/a004700/a004720/lroc_color_2k.jpg",
    "ldem_3_8bit.jpg": f"{SVS}/a004700/a004720/ldem_3_8bit.jpg",
    "bsc5.dat.gz": "http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz",
    **{f"2k_{n}": f"{SSS}/2k_{n}" for n in ["jupiter.jpg", "saturn.jpg", "saturn_ring_alpha.png", "mars.jpg", "venus_atmosphere.jpg"]},
}


def get(name):
    f = CACHE / name
    if not f.exists(): f.write_bytes(urllib.request.urlopen(FILES[name], timeout=300).read())
    return f


def srgb(x):
    x = np.clip(x, 0, 1); return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


# 1. Milky Way: linear light, made 4 times brighter and stored as sRGB (the page turns it back into light and dims it).
#    Smaller and slightly blurred: its fine grain of faint stars would make the file five times bigger
mw = cv2.imread(str(get("milkyway_2020_4k.exr")), cv2.IMREAD_UNCHANGED)[..., ::-1].astype("float32")      # the file is BGR
mw = Image.fromarray((srgb(mw * 4) * 255 + 0.5).astype("uint8")).resize((3072, 1536), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
mw.save(OUT / "milkyway.webp", quality=78, method=6)

# 2. bright stars. Columns of the catalogue: https://tdc-www.harvard.edu/catalogs/bsc5.readme
ra, de, mag, bv = [], [], [], []
for r in gzip.open(get("bsc5.dat.gz"), "rt", encoding="latin-1"):
    try:
        a = (int(r[75:77]) + int(r[77:79]) / 60 + float(r[79:83]) / 3600) * 15
        d = (1 if r[83] == "+" else -1) * (int(r[84:86]) + int(r[86:88]) / 60 + int(r[88:90]) / 3600)
        v = float(r[102:107])
    except ValueError: continue          # a few entries are not stars (novae, galaxies) and have no place
    if v > 6.5: continue
    c = r[109:114].strip(); ra.append(a); de.append(d); mag.append(v); bv.append(float(c) if c else 0.6)
ra, de, mag, bv = map(np.array, (ra, de, mag, bv))
place = np.stack([ra / 360 * 65535, (de + 90) / 180 * 65535], 1).round().astype("<u2")          # right ascension, declination
look = np.stack([(mag + 2) * 30, (np.clip(bv, -0.4, 2) + 0.4) * 100], 1).round().astype("u1")    # brightness (magnitude), colour (B-V)
(OUT / "stars.bin").write_bytes(place.tobytes() + look.tobytes())
print(f"stars: {len(ra)}, brightest {mag.min()}")

# 3. Moon: colour, and heights in the alpha channel for the shadows of craters and mountains
moon = Image.open(get("lroc_color_2k.jpg")).convert("RGB").resize((512, 256), Image.LANCZOS)      # the Moon is about 50 pixels wide on the screen
h = Image.open(get("ldem_3_8bit.jpg")).convert("L").resize((512, 256), Image.LANCZOS)
moon.putalpha(h); moon.save(OUT / "moon.webp", quality=84, alpha_quality=100, method=6)

# 4. planets: small, because they are only a few pixels wide on the screen
for n in ["jupiter", "saturn", "mars", "venus_atmosphere"]:
    Image.open(get(f"2k_{n}.jpg")).convert("RGB").resize((512, 256), Image.LANCZOS).save(OUT / f"{n.split('_')[0]}.webp", quality=82, method=6)
Image.open(get("2k_saturn_ring_alpha.png")).convert("RGBA").resize((512, 16), Image.LANCZOS).save(OUT / "saturn_ring.webp", lossless=True)
for f in sorted(OUT.iterdir()): print(f.name, f.stat().st_size)
