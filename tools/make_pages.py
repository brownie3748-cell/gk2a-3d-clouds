#!/usr/bin/env python3
"""Puts the page together for an ordinary web host: python3 tools/make_pages.py [--live live] [--out _site]
The street files get normal addresses (streets/<id>.json); on claude.ai they are uploads (/_blob/<id>)."""
import argparse, json, shutil, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
a = argparse.ArgumentParser(); a.add_argument('--live', default='live'); a.add_argument('--out', default='_site'); a = a.parse_args(); out = Path(a.out)
subprocess.run([sys.executable, str(ROOT / 'build.py')], check=True)
if out.exists(): shutil.rmtree(out)
shutil.copytree(ROOT / 'site', out, ignore=shutil.ignore_patterns('pipeline')); shutil.copytree(ROOT / 'streets', out / 'streets')
p = out / 'data/r/index.json'; d = json.loads(p.read_text()); d['b'] = {k.replace('/_blob/', 'streets/') + '.json': v for k, v in d['b'].items()}
lost = [k for k in d['b'] if not (out / k).exists()]
if lost: sys.exit(f'street files missing: {lost[:3]}')
p.write_text(json.dumps(d, separators=(',', ':')))
if (Path(a.live) / 'clouds.json').exists(): shutil.copytree(a.live, out / 'live', ignore=shutil.ignore_patterns('.git'))
n = [q for q in out.rglob('*') if q.is_file()]; print(len(n), 'files,', sum(q.stat().st_size for q in n) // 10**6, 'MB')
