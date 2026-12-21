"""Shared feature code. Training and the live API both use this file,
so a user's input is prepared exactly like the training data."""
import numpy as np
import pandas as pd

ROAD_FLAGS = ["Amenity", "Bump", "Crossing", "Give_Way", "Junction", "No_Exit",
              "Railway", "Roundabout", "Station", "Stop", "Traffic_Calming", "Traffic_Signal"]
WEATHER_NUM = {"Temperature(F)": "temperature", "Humidity(%)": "humidity", "Pressure(in)": "pressure",
               "Visibility(mi)": "visibility", "Wind_Speed(mph)": "wind_speed", "Precipitation(in)": "precipitation"}
WEATHER_GROUPS = ["clear", "cloudy", "rain", "storm", "snow", "fog"]
ROAD_TYPES = ["local", "highway", "interstate"]

RAW_COLUMNS = ["Severity", "Start_Time", "Start_Lat", "Start_Lng", "Street", "Weather_Condition",
               "Sunrise_Sunset", *WEATHER_NUM, *ROAD_FLAGS]

# Not used on purpose: Distance, End_Time, End_Lat/Lng and Description are only known
# after the accident, and Source says who reported it, not how bad it was.
FEATURES = (["lat", "lng"] + list(WEATHER_NUM.values()) + [f"weather_{g}" for g in WEATHER_GROUPS]
            + ["hour_sin", "hour_cos", "month_sin", "month_cos", "day_sin", "day_cos", "weekend", "night"]
            + [f"road_{r}" for r in ROAD_TYPES] + [f.lower() for f in ROAD_FLAGS])



def factor(column):
    """The real input behind a column: hour_sin and hour_cos are both "hour", weather_rain is "weather"."""
    return column.rsplit("_", 1)[0] if column.endswith(("_sin", "_cos")) else column.split("_")[0] if column.startswith(("weather_", "road_")) else column


def weather_group(s: pd.Series) -> np.ndarray:
    """Turn ~140 weather descriptions into 6 groups. Later rules win."""
    s = s.fillna("").str.lower()
    g = np.zeros(len(s), dtype="int8")
    for code, pattern in [(1, "cloud|overcast"), (5, "fog|haze|mist|smoke|dust|sand|ash"),
                          (2, "rain|drizzle|shower"), (3, "thunder|t-storm|storm|squall|tornado|hail|heavy rain"),
                          (4, "snow|sleet|ice|wintry|freezing")]:
        g[s.str.contains(pattern, regex=True).to_numpy()] = code
    return g


def road_type(s: pd.Series) -> np.ndarray:
    s = s.fillna("")
    r = np.zeros(len(s), dtype="int8")
    r[s.str.contains(r"\b(?:Hwy|Highway|Fwy|Freeway|Expy|Expressway|Pkwy|Parkway|Tpke|Turnpike)\b|\b(?:US|[A-Z]{2})-\d", regex=True).to_numpy()] = 1
    r[s.str.contains(r"\bI-\d|\bInterstate\b", regex=True).to_numpy()] = 2
    return r


def compact(raw: pd.DataFrame) -> pd.DataFrame:
    """Raw CSV columns -> small numeric table (missing weather stays NaN)."""
    t = pd.to_datetime(raw["Start_Time"], format="ISO8601")
    out = pd.DataFrame({"lat": raw["Start_Lat"].astype("float32"), "lng": raw["Start_Lng"].astype("float32"),
                        "hour": (t.dt.hour + t.dt.minute / 60).astype("float32"), "month": t.dt.month.astype("int8"),
                        "day": t.dt.dayofweek.astype("int8"), "night": (raw["Sunrise_Sunset"] == "Night").astype("int8"),
                        "weather": weather_group(raw["Weather_Condition"]), "road": road_type(raw["Street"])})
    for a, b in WEATHER_NUM.items():
        out[b] = raw[a].astype("float32")
    for f in ROAD_FLAGS:
        out[f.lower()] = raw[f].astype("int8")
    return out


def to_matrix(c: pd.DataFrame, prep: dict) -> np.ndarray:
    """Compact table -> model input: fill gaps, encode cycles and groups, then scale.
    prep holds medians, means and stds that were learned from the training rows only."""
    d = pd.DataFrame(index=c.index)
    d["lat"], d["lng"] = c["lat"], c["lng"]
    for n in WEATHER_NUM.values():
        d[n] = c[n].fillna(prep["median"][n])
    for i, g in enumerate(WEATHER_GROUPS):
        d[f"weather_{g}"] = (c["weather"] == i)
    for n, period in [("hour", 24), ("month", 12), ("day", 7)]:
        d[f"{n}_sin"], d[f"{n}_cos"] = np.sin(2 * np.pi * c[n] / period), np.cos(2 * np.pi * c[n] / period)
    d["weekend"], d["night"] = c["day"] >= 5, c["night"]
    for i, r in enumerate(ROAD_TYPES):
        d[f"road_{r}"] = (c["road"] == i)
    for f in ROAD_FLAGS:
        d[f.lower()] = c[f.lower()]
    X = d[FEATURES].to_numpy("float32")
    return X if "mean" not in prep else (X - np.float32(prep["mean"])) / np.float32(prep["std"])
