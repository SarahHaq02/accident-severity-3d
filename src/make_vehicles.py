"""Builds web/assets/vehicles.glb from the detailed vehicle models of the design package.

    python src/make_vehicles.py <folder with sedan.glb, pickup.glb, ...> [output file]

The models are "Generic passenger car pack" and "Generic civil service vehicles pack" by Comrade1280
(Sketchfab), CC BY 4.0. This script turns, scales, renames and merges them; see web/assets/CREDITS.md.

What web/js/cars.js expects, for every type:
- a group named after the type, with parts "<type>_body", "<type>_wheelF", "<type>_wheelR" and any others;
- the front towards +x, y up, the wheels standing on y = 0, the body centred on x = 0 and z = 0;
- road units: 1 unit is about 4.6 m;
- each wheel part holds both wheels of one axle and sits at the middle of the axle, so it can turn about z.
The body texture keeps the paint mask in its alpha: 1 where the paint is, so cars.js can repaint only that.
Taxi, police car and ambulance keep their own colours. In those three the wheels are part of the body
mesh, so they are cut out by their connected pieces.
"""
import io, json, struct, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

UNIT = 4.6                                     # metres in one road unit
TYPES = {"hatch": "hatch", "sedan": "sedan", "suv": "minivan", "pickup": "pickup", "compact": "compact", "taxi": "taxi", "police": "police", "ambulance": "ambulance"}
LIVERY = {"taxi", "police", "ambulance"}       # these keep the colours of their texture
SIDE = 512                                     # texture size: enough for cars a few metres away

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
TURN = np.array([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1]], dtype=np.float64)      # glTF front +z → our front +x


# ---------- reading ----------
def read_glb(path):
    b = path.read_bytes(); jl = struct.unpack_from("<I", b, 12)[0]; j = json.loads(b[20:20 + jl])
    off = 20 + jl; bl = struct.unpack_from("<I", b, off)[0]
    return j, b[off + 8: off + 8 + bl]


def accessor(j, bin_, i):
    a = j["accessors"][i]; bv = j["bufferViews"][a["bufferView"]]; n = NC[a["type"]]; dt = np.dtype(CT[a["componentType"]])
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0); stride = bv.get("byteStride", 0) or dt.itemsize * n
    raw = np.frombuffer(bin_, dtype=np.uint8, count=stride * (a["count"] - 1) + dt.itemsize * n, offset=start)
    out = np.lib.stride_tricks.as_strided(raw, shape=(a["count"], dt.itemsize * n), strides=(stride, 1)).copy().view(dt).reshape(a["count"], n)
    if a.get("normalized"): out = out.astype(np.float32) / np.iinfo(dt).max
    return out.reshape(-1) if a["type"] == "SCALAR" else out.astype(np.float64)


def local(n):
    if "matrix" in n: return np.array(n["matrix"], dtype=np.float64).reshape(4, 4).T
    t = np.array(n.get("translation", [0, 0, 0])); x, y, z, w = n.get("rotation", [0, 0, 0, 1]); s = np.array(n.get("scale", [1, 1, 1]))
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * s; M[:3, 3] = t; return M


def image_of(j, bin_, tex):
    if tex is None: return None, None
    src = j["textures"][tex["index"]]["source"]; bv = j["bufferViews"][j["images"][src]["bufferView"]]
    data = bin_[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
    return Image.open(io.BytesIO(data)), src


def primitives(path):
    """every primitive in metres, in our frame, with its material's role and picture"""
    j, bin_ = read_glb(path); parent = {c: i for i, n in enumerate(j["nodes"]) for c in n.get("children", [])}; out = []
    for i, n in enumerate(j["nodes"]):
        if "mesh" not in n: continue
        M = local(n); k = i
        while k in parent: k = parent[k]; M = local(j["nodes"][k]) @ M
        M = TURN @ M; Nm = np.linalg.inv(M[:3, :3]).T
        for p in j["meshes"][n["mesh"]]["primitives"]:
            at = p["attributes"]; P = accessor(j, bin_, at["POSITION"]); N = accessor(j, bin_, at["NORMAL"])
            UV = accessor(j, bin_, at["TEXCOORD_0"]) if "TEXCOORD_0" in at else np.zeros((len(P), 2))
            I = accessor(j, bin_, p["indices"]).astype(np.int64) if "indices" in p else np.arange(len(P))
            P = P @ M[:3, :3].T + M[:3, 3]; N = N @ Nm.T; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
            if np.linalg.det(M[:3, :3]) < 0: I = I.reshape(-1, 3)[:, ::-1].reshape(-1)
            mat = j["materials"][p.get("material", 0)]; name = mat.get("name", "").lower(); pbr = mat.get("pbrMetallicRoughness", {})
            role = "wheel" if "whe" in name else "decal" if "decal" in name else "optics" if "optic" in name else "glass" if "glass" in name else "body"
            pic, src = image_of(j, bin_, pbr.get("baseColorTexture"))
            out.append({"role": role, "name": name, "P": P, "N": N, "UV": UV, "I": I, "pic": pic, "src": (path.name, src), "alpha": pbr.get("baseColorFactor", [1, 1, 1, 1])[3]})
    return out


# ---------- shapes ----------
def pieces(P, I):
    """the connected pieces of a mesh (points that touch count as joined), as one label per triangle"""
    key = np.round(P / 0.0005).astype(np.int64); weld = np.unique(key, axis=0, return_inverse=True)[1].reshape(-1)
    T = weld[I.reshape(-1, 3)]; parent = np.arange(weld.max() + 1)
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for a, b, c in T:
        ra = find(a)
        for o in (b, c):
            ro = find(o)
            if ro != ra: parent[ro] = ra
    return np.array([find(t) for t in T[:, 0]])


def cut(prim, keep):
    """the triangles of a primitive where keep is true, with only the points they use"""
    T = prim["I"].reshape(-1, 3)[keep]; used, inv = np.unique(T.reshape(-1), return_inverse=True)
    return {**prim, "P": prim["P"][used], "N": prim["N"][used], "UV": prim["UV"][used], "I": inv.astype(np.int64)}


def wheels_from_body(body):
    """taxi, police car, ambulance: the four tyres are the biggest low compact pieces; every piece inside a tyre's box goes with it"""
    lab = pieces(body["P"], body["I"]); T = body["I"].reshape(-1, 3); boxes = {}
    for r in np.unique(lab):
        v = body["P"][np.unique(T[lab == r])]; boxes[r] = (v.min(0), v.max(0), int((lab == r).sum()))
    low = [r for r, (lo, hi, n) in boxes.items() if hi[1] < 0.9 and (hi - lo).max() < 1.0 and lo[1] < 0.02]
    tyres = sorted(low, key=lambda r: -boxes[r][2])[:4]
    wheel = np.zeros(len(T), bool)
    for t in tyres:
        lo, hi, _ = boxes[t]
        for r, (a, b, n) in boxes.items():
            if np.all(a >= lo - 0.012) and np.all(b <= hi + 0.012): wheel |= lab == r
    return cut(body, ~wheel), cut(body, wheel)


def merge(prims):
    P, N, UV, I, base = [], [], [], [], 0
    for p in prims: P.append(p["P"]); N.append(p["N"]); UV.append(p["UV"]); I.append(p["I"] + base); base += len(p["P"])
    return {"P": np.vstack(P), "N": np.vstack(N), "UV": np.vstack(UV), "I": np.concatenate(I)}


# ---------- pictures ----------
def paint_texture(pic):
    """the paint becomes light grey (so a colour can be multiplied in) and its mask goes into the alpha; trim keeps its colour"""
    a = np.asarray(pic.convert("RGB").resize((SIDE, SIDE), Image.LANCZOS)).astype(np.float64) / 255
    v = a.max(2); s = (v - a.min(2)) / (v + 1e-6); mask = (s > 0.25) & (v > 0.06)
    m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    k = np.asarray(m).astype(np.float64)[..., None] / 255
    ref = np.percentile(v[mask], 90) if mask.any() else 1
    grey = np.clip(v / ref, 0, 1)[..., None] * np.array([0.96, 0.965, 0.97])
    rgb = a * (1 - k) + grey * k
    return Image.fromarray(np.dstack([(rgb * 255).round(), k[..., 0] * 255]).astype(np.uint8), "RGBA")


def webp(pic, alpha=False):
    buf = io.BytesIO(); pic = pic if pic.size == (SIDE, SIDE) or pic.size[0] <= SIDE else pic.resize((SIDE, max(1, round(SIDE * pic.size[1] / pic.size[0]))), Image.LANCZOS)
    (pic.convert("RGBA") if alpha else pic.convert("RGB")).save(buf, "WEBP", quality=80, method=6); return buf.getvalue()


# ---------- writing ----------
class Glb:
    def __init__(self): self.j = {"asset": {"version": "2.0", "generator": "make_vehicles.py"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "materials": [], "textures": [], "images": [], "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}], "accessors": [], "bufferViews": [], "buffers": [{"byteLength": 0}]}; self.bin = bytearray(); self.pics = {}

    def view(self, data, target=None):
        while len(self.bin) % 4: self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}
        if target: v["target"] = target
        self.bin += data; self.j["bufferViews"].append(v); return len(self.j["bufferViews"]) - 1

    def accessor(self, arr, kind, comp, target, minmax=False):
        a = {"bufferView": self.view(arr.tobytes(), target), "componentType": comp, "count": len(arr), "type": kind}
        if minmax: a["min"] = arr.min(0).tolist(); a["max"] = arr.max(0).tolist()
        self.j["accessors"].append(a); return len(self.j["accessors"]) - 1

    def texture(self, key, data):
        if key not in self.pics:
            self.j["images"].append({"bufferView": self.view(data), "mimeType": "image/webp"}); self.j["textures"].append({"sampler": 0, "source": len(self.j["images"]) - 1}); self.pics[key] = len(self.j["textures"]) - 1
        return self.pics[key]

    def material(self, name, color=(1, 1, 1, 1), tex=None, metal=0.0, rough=0.6, alpha=None, double=False):
        pbr = {"baseColorFactor": list(color), "metallicFactor": metal, "roughnessFactor": rough}
        if tex is not None: pbr["baseColorTexture"] = {"index": tex}
        m = {"name": name, "pbrMetallicRoughness": pbr}
        if alpha: m["alphaMode"] = alpha
        if alpha == "MASK": m["alphaCutoff"] = 0.5
        if double: m["doubleSided"] = True
        self.j["materials"].append(m); return len(self.j["materials"]) - 1

    def mesh(self, name, g, mat, at=(0, 0, 0)):
        P = g["P"].astype(np.float32); big = len(P) > 65535
        attrs = {"POSITION": self.accessor(P, "VEC3", 5126, 34962, True), "NORMAL": self.accessor(g["N"].astype(np.float32), "VEC3", 5126, 34962), "TEXCOORD_0": self.accessor(g["UV"].astype(np.float32), "VEC2", 5126, 34962)}
        idx = self.accessor(g["I"].astype(np.uint32 if big else np.uint16), "SCALAR", 5125 if big else 5123, 34963)
        self.j["meshes"].append({"name": name, "primitives": [{"attributes": attrs, "indices": idx, "material": mat}]})
        node = {"name": name, "mesh": len(self.j["meshes"]) - 1}
        if any(at): node["translation"] = [float(x) for x in at]
        self.j["nodes"].append(node); return len(self.j["nodes"]) - 1

    def group(self, name, children):
        self.j["nodes"].append({"name": name, "children": children}); self.j["scenes"][0]["nodes"].append(len(self.j["nodes"]) - 1)

    def save(self, path):
        while len(self.bin) % 4: self.bin.append(0)
        self.j["buffers"][0]["byteLength"] = len(self.bin)
        js = json.dumps(self.j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4)
        out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin)
        path.write_bytes(out); return len(out)


def build(src, out):
    glb = Glb(); glass = glb.material("car_glass", (0.004, 0.006, 0.009, 0.62), metal=0.2, rough=0.05, alpha="BLEND")
    report = {}
    for t, file in TYPES.items():
        prims = primitives(src / f"{file}.glb")
        body = max((p for p in prims if p["role"] == "body"), key=lambda p: len(p["I"]))
        wheel_parts = [p for p in prims if p["role"] == "wheel"]
        if not wheel_parts: body, w = wheels_from_body(body); wheel_parts = [w]
        allP = np.vstack([p["P"] for p in prims]); shift = np.array([-(allP[:, 0].min() + allP[:, 0].max()) / 2, -allP[:, 1].min(), -(allP[:, 2].min() + allP[:, 2].max()) / 2])
        units = lambda g: {**g, "P": (g["P"] + shift) / UNIT}
        parts = []
        # the body: paint mask in the alpha for the cars that can be repainted
        pic = paint_texture(body["pic"]) if t not in LIVERY else body["pic"].convert("RGB").resize((SIDE, SIDE), Image.LANCZOS)
        paint = glb.material(f"{t}_paint", tex=glb.texture(f"{t}_paint", webp(pic, alpha=t not in LIVERY)), metal=0.25, rough=0.42)
        parts.append(glb.mesh(f"{t}_body", units(body), paint))
        # the wheels, one part per axle, placed at the middle of the axle
        W = units(merge(wheel_parts)); front = W["P"][W["I"].reshape(-1, 3)].mean(1)[:, 0] > 0      # the axles are far apart: each triangle's middle says front or back
        wtex = glb.pics[f"{t}_paint"] if t in LIVERY else glb.texture(f"{t}_wheel", webp(wheel_parts[0]["pic"].convert("RGB").resize((SIDE // 2, SIDE // 2), Image.LANCZOS)))
        wmat = glb.material(f"{t}_wheel", tex=wtex, metal=0.2, rough=0.55)
        axles = {}
        for side, keep in (("F", front), ("R", ~front)):
            g = cut(W, keep); lo, hi = g["P"].min(0), g["P"].max(0); mid = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0])
            parts.append(glb.mesh(f"{t}_wheel{side}", {**g, "P": g["P"] - mid}, wmat, mid)); axles[side] = (mid[0], mid[1], hi[2])
        # glass, lamps, signs
        g = [p for p in prims if p["role"] == "glass" and not (t == "police" and p["name"].endswith("_0"))]
        if g: parts.append(glb.mesh(f"{t}_Windows", units(merge(g)), glass))
        o = [p for p in prims if p["role"] == "optics"]
        if o:
            key = o[0]["src"]; tex = glb.pics.get(key) or glb.texture(key, webp(o[0]["pic"].convert("RGB").resize((SIDE, SIDE), Image.LANCZOS)))
            parts.append(glb.mesh(f"{t}_optics", units(merge(o)), glb.material(f"{t}_optics", tex=tex, rough=0.1)))
        bar = [p for p in prims if t == "police" and p["role"] == "glass" and p["name"].endswith("_0")]
        if bar: parts.append(glb.mesh(f"{t}_bar", units(merge(bar)), glb.material(f"{t}_bar", (1, 1, 1, 1), tex=glb.pics[f"{t}_paint"], rough=0.3)))
        d = [p for p in prims if p["role"] == "decal"]
        if d: parts.append(glb.mesh(f"{t}_decal", units(merge(d)), glb.material(f"{t}_decal", tex=glb.texture(f"{t}_decal", webp(d[0]["pic"], alpha=True)), rough=0.5, alpha="MASK")))
        glb.group(t, parts)
        b = units(body)["P"]; report[t] = {"long": round(b[:, 0].max() - b[:, 0].min(), 3), "wide": round(b[:, 2].max() - b[:, 2].min(), 3), "tall": round(b[:, 1].max(), 3), "axles": {k: [round(x, 3) for x in v] for k, v in axles.items()}, "tris": sum(len(p["I"]) for p in prims) // 3}
        if o:
            L = units(merge(o))["P"]; fr = L[L[:, 0] > L[:, 0].max() - 0.06]; rr = L[L[:, 0] < L[:, 0].min() + 0.06]
            report[t]["lamps"] = [round(float(np.median(fr[:, 1])), 3), round(float(np.median(rr[:, 1])), 3), round(float(np.percentile(np.abs(fr[:, 2]), 70)), 3)]
            report[t]["top_lamps"] = sorted({(round(float(x), 2), round(float(abs(z)), 2)) for x, y, z in L if y > L[:, 1].max() - 0.025})[:8]
    size = glb.save(out)
    return size, report


if __name__ == "__main__":
    src = Path(sys.argv[1]); out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "web" / "assets" / "vehicles.glb"
    size, report = build(src, out)
    print(f"wrote {out} ({size / 1e6:.2f} MB)")
    for t, r in report.items(): print(t, r)
