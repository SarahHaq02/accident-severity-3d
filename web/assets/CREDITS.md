# Where the 3D models, pictures and sounds come from

Everything here is CC0 or public domain, so it may be used and changed freely, except the vehicles, the clouds and the planets: they are CC BY 4.0, so their author must be named.

| Files | Source |
|---|---|
| `vehicles.glb` (hatchback, sedan, minivan, pickup, compact, taxi, police car, ambulance) | Vehicles by Comrade1280 (Sketchfab), CC BY 4.0, changed: "Generic passenger car pack", https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5, and "Generic civil service vehicles pack", https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465. Changes: put in one file, turned and scaled to road units, wheels taken off the body, pictures made smaller (512 pixels), a paint mask added so the colour can change. Made by `src/make_vehicles.py` |
| `props.glb` (trees, lamp post, stop sign, hydrant, houses, barrier) | Open Robotics on Gazebo Fuel, https://app.gazebosim.org/OpenRobotics/fuel |
| `earth/us_night`, `us_day`, `world_night`, `world_day`, `world_glow` | NASA Earth Observatory and NASA GIBS: Black Marble 2016 (city lights) and Blue Marble (land and sea), public domain, https://earthobservatory.nasa.gov/features/NightLights and https://visibleearth.nasa.gov/collection/1484/blue-marble. `world_glow` is a blurred copy of the city lights |
| `earth/us_clouds`, `world_clouds` | Solar System Scope, https://www.solarsystemscope.com/textures/, CC BY 4.0. Changes: turned upside down, moved to the side, made smaller |
| `earth/us_relief` | NASA SRTM heights (SRTM_Color_Index) and the NASA MODIS land and water mask, both from NASA GIBS, public domain, https://earthdata.nasa.gov/gibs. Changes: colours turned back into heights, packed into one picture (red: height up to 4,500 m, green: water). Made by `src/make_globe_data.py` |
| `earth/seasons` | NASA MODIS Terra monthly snow cover and vegetation index (NDVI) for 2021, from NASA GIBS, public domain. Changes: colours turned back into values, twelve months side by side (red: snow cover, green: how far the plants are from their greenest month). Made by `src/make_globe_data.py` |
| `space/milkyway` | NASA Scientific Visualization Studio, Deep Star Maps 2020 (Ernie Wright), the Milky Way without the bright stars, https://svs.gsfc.nasa.gov/4851, public domain. Changes: made smaller (3072 x 1536) and slightly blurred. Made by `src/make_space_data.py` |
| `space/stars.bin` | Yale Bright Star Catalogue, 5th edition (Hoffleit and Warren 1991), from the Harvard-Smithsonian Center for Astrophysics, http://tdc-www.harvard.edu/catalogs/bsc5.html: the 8,404 stars of magnitude 6.5 or brighter (place, brightness, colour). Made by `src/make_space_data.py` |
| `space/moon` | NASA Scientific Visualization Studio, CGI Moon Kit (Ernie Wright): LRO colour and LOLA heights, https://svs.gsfc.nasa.gov/4720, public domain. Changes: made smaller, heights put in the alpha channel. Made by `src/make_space_data.py` |
| `space/jupiter`, `saturn`, `saturn_ring`, `mars`, `venus` | Solar System Scope, https://www.solarsystemscope.com/textures/, CC BY 4.0. Changes: made smaller. Made by `src/make_space_data.py` |
| `../data/accidents.bin` | 90,000 accidents picked at random from US Accidents (Moosavi et al., CC BY-NC-SA 4.0): place, local time, year and severity. Made by `src/make_globe_data.py` |
| `street/` (brick, plaster, concrete and pavement, the walls and pavements of the city street) | Poly Haven, https://polyhaven.com, CC0, from the design package. Changes: only the colour pictures are used, made smaller (512 pixels) |
| `facades/` | Generated for this project (design package) |
| `sky/`, `tex/` | Poly Haven, https://polyhaven.com: kloppenheim_02, qwantani_dusk_2, kloofendal_48d_partly_cloudy, kloofendal_overcast, clean_asphalt, asphalt_04, leafy_grass, snow_02 |
| `sound/traffic`, `wind` | IgnasD, https://opengameart.org/content/high-traffic-road-sounds and /content/wind |
| `sound/rain` | Ylmir, https://opengameart.org/content/rain-loopable |
| `sound/thunder1` | WuxiaScrub, https://opengameart.org/content/rain-long-thunder |
| `sound/crickets` | Wolfgang_, https://opengameart.org/content/crickets-ambient-noise-loopable |
| `sound/birds` | isaiah658, https://opengameart.org/content/ambient-bird-sounds |
| `sound/passby` | Yaroslav_Novikov, https://opengameart.org/node/115217 |
| `sound/crash` | Mixed from recordings by rubberduck (75 CC0 breaking / falling / hit sfx, 100 CC0 SFX #2) and Till Behrend (Glass Break) on opengameart.org, plus generated low sound |
| `sound/thunder2`, `click` | rubberduck, https://opengameart.org/content/100-cc0-sfx-2 |
| `sound/skid`, `siren`, `whoosh` | Generated for this project |
