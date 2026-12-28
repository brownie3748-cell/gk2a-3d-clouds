# Notes for AI agents and developers

## Rules

1. Edit `src/`, run `python3 build.py`, test with `python3 serve.py`. Never edit `site/index.html` by hand.
2. **Never put a KMA API Hub key in this repository**, in code, data, logs or commit messages. `gk2a_live.py` reads it from a file given with `--key`.
3. KMA API Hub budget of this viewer: 0.1 GB a day. Do not call the hub for tests.
4. Keep existing functions, saved user settings and credits. The owner dislikes regressions: test phone (360x740) and desktop (1300x800), light and dark.
5. Do not add cars. Do not add private addresses or photos.
6. Pushing here does **not** change the published page on claude.ai. That needs a separate upload (below).

## Code (`src/`, joined in this order)

| File | Content |
|---|---|
| `page.html` | HTML and CSS; `<!--SCRIPTS-->` is replaced by the code |
| `shaders.js` | All GLSL: air, sky, clouds, rain, land, buildings, final picture |
| `app.js` | Engine: map projection, loading, camera, light, drawing loop, movement |
| `ground.js` | Terrain and building tiles |
| `roads.js` | Streets, walking, walls |
| `stars.js`, `night.js` | Star data, night sky, light pollution, star mode |
| `unjeong.js` | Detailed model of Unjeong town |
| `ui.js` | Panels, times, live updates, comparison with the photo |
| `maps.js` | Map types and place search |
| `gps.js` | Follow my location (hidden on claude.ai, which blocks it) |
| `start.js` | Start of the page |

The files share one global scope. `ui.js`, `maps.js`, `gps.js` and `start.js` must stay in one script tag. In GLSL, names starting with `gl_` are reserved: a compile error leaves the page on its loading screen.

Main objects: `S` = camera and state (`x`, `y` in map km, `z` = height in km, `yaw`, `pitch`, `fov`), `LCC` = projection (`LCC.xy(lat, lon)`), `NS` = star mode, `MT` = map type, `M` = map view.

## Data

- Map: Lambert conformal conic, 126E 38N, km. Left edge x = -500, top edge y = 472, size 1280 x 1152 km.
- Buildings: `site/data/t/*.json` (large ones, `b` and `n`) and `site/data/b/*.json` (small ones). Each building is 8 bytes: place 12+12 bits, length, width, angle, height, kind, roof; the top bit means blue glass. `tools/buildings_read.py` decodes them and `tools/buildings_edit_example.py` shows a full edit that writes them back.
- Clouds: one JSON file for each time, `site/data/live/g_<UTC time>.json`; the list is `site/data/times.json`.
- Streets: `site/data/r/index.json` says which street file holds which block.
- `localStorage` may throw or be empty: every access is wrapped in try/catch.

## Test tips

- With no graphics card use Chrome with `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`; allow a few minutes for the start.
- The page is ready when `<html>` has the class `on`. In the console, `go(x, y)` moves the camera, then set `S.z`, `S.yaw`, `S.pitch` and call `wake()`.

## Live clouds: two ways

- On claude.ai: from the page's database, `live()` in `ui.js`.
- Elsewhere: from `live/clouds.json` beside the page, `liveWeb()` in `ui.js`. `tools/update_live.py` renews it, `tools/make_pages.py` puts the site together, `.github/workflows/pages.yml` runs both. The images are kept in the branch `live`, always one commit: do not edit or merge it. The job may use 30 MB of KMA data a day; together with claude.ai the limit is 0.1 GB. The key is the secret `KMA_KEY`: never print it.

## Published page on claude.ai

It is a claude.ai artifact, and only Claude in the owner's account can update it: files of `site/` are uploaded there. Limits: 512 files and 256 MiB for one version, outside map tiles and geolocation are blocked. A scheduled task in that account runs `gk2a_live.py` and **checks its SHA-256 first**, so a change of `site/pipeline/` stops live updates until the owner has the task updated as well.
