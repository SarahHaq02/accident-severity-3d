// What the land looks like at the chosen place, read from the same NASA pictures as the globe:
// desert, dry grass, farmland or forest from the colour of the land, a city from the lights at night,
// and snow on the ground in the chosen month (MODIS snow cover). The road scene uses it for its ground, plants and buildings.
export function createLand(earth) {
  let day = null, night = null, season = null;
  const read = (t, w) => {                                // the picture into numbers once; row 0 is the south, as on the globe
    const h = Math.round(w * t.image.height / t.image.width), c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(t.image, 0, 0, w, h); return { w, h, d: g.getImageData(0, 0, w, h).data };
  };
  const pick = (img, x, y, r = 1) => {                    // average colour of a few pixels around x, y (0 to 1)
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    const cx = Math.round(x * (img.w - 1)), cy = Math.round(y * (img.h - 1)), s = [0, 0, 0]; let n = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const px = Math.min(img.w - 1, Math.max(0, cx + i)), py = Math.min(img.h - 1, Math.max(0, cy + j)), k = (py * img.w + px) * 4; s[0] += img.d[k]; s[1] += img.d[k + 1]; s[2] += img.d[k + 2]; n++; }
    return s.map(v => v / n / 255);
  };

  return function at(lat, lng, month) {
    day ||= read(earth.us_day, 1024); night ||= read(earth.us_night, 1024); season ||= read(earth.seasons, 1560);
    const x = (lng + 140) / 90, y = (lat - 8) / 54, c = pick(day, x, y, 3) || [0.25, 0.28, 0.15], lit = pick(night, x, y, 3), m = (month - 1) % 12;      // about half a degree around the place: the square its accidents come from
    const sx = (lng + 170) / 130, sy = (lat - 5) / 75, cell = [m % 4, Math.floor(m / 4)], snow = sx > 0 && sx < 1 && sy > 0 && sy < 1 ? pick(season, (cell[0] + sx) / 4, (2 - cell[1] + sy) / 3, 0) : null;
    const lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], green = c[1] - c[0];
    const kind = green < -0.05 && lum > 0.38 ? "desert" : green < -0.01 && lum > 0.27 ? "dry" : lum < 0.17 ? "forest" : "green";
    const lights = lit ? (lit[0] + lit[1] + lit[2]) / 3 : 0;
    return { kind, city: lights > 0.32, lights, snow: snow ? snow[0] : 0, rest: snow ? snow[1] : 0, color: c };      // rest: how far the plants are from their greenest month
  };
}
