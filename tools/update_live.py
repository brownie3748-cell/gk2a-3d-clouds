#!/usr/bin/env python3
"""Adds the newest GK2A clouds to a folder: clouds.json (the list) and one g_<UTC time>.json for each time.
Used by .github/workflows/pages.yml. The KMA key is read from the environment variable KMA_KEY and is never printed.
    python3 tools/update_live.py --live live [--cap-mb 30]"""
import argparse, contextlib, importlib.util, io, json, os, re, shutil, sys, tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; PIPE = ROOT / 'site/pipeline'
class Tee(io.StringIO):
    def write(self, s): sys.__stdout__.write(s); sys.__stdout__.flush(); return super().write(s)
def result(changed):
    print('changed' if changed else 'no change')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f: f.write(f'changed={"true" if changed else "false"}\n')
def main():
    a = argparse.ArgumentParser(); a.add_argument('--live', default='live'); a.add_argument('--cap-mb', type=float, default=30); a.add_argument('--time'); a = a.parse_args()
    live = Path(a.live); live.mkdir(parents=True, exist_ok=True); lst = live / 'clouds.json'; old = json.loads(lst.read_text()) if lst.exists() else {'f': {}}
    old['f'] = {t: i for t, i in old['f'].items() if (live / f'{i}.json').exists()}
    spec = importlib.util.spec_from_file_location('gk2a_live', PIPE / 'gk2a_live.py'); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); m.CAP = int(a.cap_mb * 1e6)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp); (tmp / 'doc.txt').write_text(json.dumps(old)); argv = ['gk2a_live.py', '--static', str(PIPE / 'static.bin'), '--out', str(tmp / 'out'), '--doc', str(tmp / 'doc.txt')]
        q = os.environ.pop('KMA_KEY', '').strip(); k = re.search(r'authKey=([\w-]{8,})', q) or re.fullmatch(r'([\w-]{8,})', q)
        if k:
            if os.environ.get('GITHUB_ACTIONS'): sys.__stdout__.write(f'::add-mask::{k.group(1)}\n')
            fd = os.open(tmp / 'key', os.O_WRONLY | os.O_CREAT, 0o600); os.write(fd, k.group(1).encode()); os.close(fd); argv += ['--key', str(tmp / 'key')]
        if a.time: argv += ['--time', a.time]
        out = Tee(); sys.argv = argv
        try:
            with contextlib.redirect_stdout(out): m.main()
        except SystemExit as e:       # no image could be made, for example while the satellite is down: keep what is there
            if e.code: print('stopped:', e.code); return result(False)
        g = re.search(r'^MERGE (\{.*\})$', out.getvalue(), re.M)
        if not g: return result(False)
        new = json.loads(g.group(1)); f = dict(old['f'])
        for t, i in new.pop('f').items():
            if isinstance(i, dict): f.pop(t, None)
            else: shutil.copy(tmp / 'out' / f'g_{t}.json', live / f'g_{t}.json'); f[t] = f'g_{t}'
        doc = {**old, **new, 'f': f}; lst.write_text(json.dumps(doc, separators=(',', ':')))
        keep = {*f.values(), *doc.get('x', [])}      # a dropped image stays for one more round, for pages that are still open
        for p in live.glob('g_*.json'):
            if p.stem not in keep: p.unlink()
    result(True)
main()
