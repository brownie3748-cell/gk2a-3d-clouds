# GK2A 3D Clouds

A web page that shows the real clouds seen by Korea's GK2A satellite in 3D, from street level up to 100 km. Plain JavaScript and WebGL2: no framework, no package manager.

## Start

```
python3 serve.py        # then open http://127.0.0.1:8000
python3 build.py        # after every change in src/
```

The page needs a browser with WebGL2. The local copy shows the saved clouds of 22 and 23 December 2026.

## On the web (GitHub Pages)

`.github/workflows/pages.yml` puts the page online and adds new clouds every two hours. It does nothing until Pages is on:

1. Settings > Pages > Source: **GitHub Actions**. With a free account the repository must be public.
2. Optional: Settings > Secrets and variables > Actions > New repository secret, name `KMA_KEY`, value: the KMA API Hub key. It adds station cloud base and visibility. Without it the clouds still come, from airports only.
3. Actions > Viewer on GitHub Pages > Run workflow.

## Folders

| Folder | Content |
|---|---|
| `src/` | The code. **Edit here.** |
| `site/` | The finished page and its data, exactly the files of the published page. `site/index.html` is made by `build.py`: do not edit it. |
| `streets/` | Street data in 62 files. On claude.ai they are uploads (`/_blob/<id>`). |
| `site/pipeline/` | `gk2a_live.py` turns GK2A data into one cloud file; `static.bin` holds its fixed tables. |
| `tools/` | Scripts that made places, base map, streets and buildings. For reference: their paths need changing. |

See `AGENTS.md` for the structure of the code, the data formats and the rules.

## Data and credits

- GK2A: KMA / National Meteorological Satellite Center, through the NOAA Open Data archive on AWS
- Station and radar data: Korea Meteorological Administration
- Maps, buildings, streets: © OpenStreetMap contributors (ODbL), through Overture Maps; places partly CDLA Permissive 2.0
- The full list of credits is in the page itself (the information window). Keep it when you change the page.
- `src/lib/earcut.min.js`: Mapbox Earcut, ISC licence
