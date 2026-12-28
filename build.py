#!/usr/bin/env python3
"""Joins src/ into the single page site/index.html. Run it after every change in src/."""
from pathlib import Path
ROOT = Path(__file__).resolve().parent
# one <script> tag for each group; the order matters, and ui + maps + gps + start must share one tag
GROUPS = (['shaders.js'], ['app.js'], ['lib/earcut.min.js'], ['ground.js'], ['roads.js'], ['stars.js'], ['unjeong.js'], ['night.js'], ['ui.js', 'maps.js', 'gps.js', 'start.js'])
js = ''.join('<script>\n' + ''.join((ROOT / 'src' / f).read_text(encoding='utf-8') for f in g) + '</script>\n' for g in GROUPS)
page = (ROOT / 'src/page.html').read_text(encoding='utf-8').replace('<!--SCRIPTS-->', js)
(ROOT / 'site/index.html').write_text(page, encoding='utf-8', newline='\n')
print('site/index.html', len(page) // 1024, 'KB')
