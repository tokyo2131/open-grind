#!/usr/bin/env bash
set -euo pipefail
ROOT="${1:-$PWD}"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"
PATCH="$SCRIPT_DIR/companion-native-grindr-0.36.patch"
if grep -qE '^grindr = "0\\.36"$' src-tauri/Cargo.toml && grep -qF 'version = "0.36.0+26.26.0.198829"' src-tauri/Cargo.lock; then
  echo "PASS: API 26.26 already present"
  exit 0
fi
grep -qE '^grindr = "0\\.34"$' src-tauri/Cargo.toml || { echo "FAIL: expected grindr 0.34" >&2; exit 1; }
grep -qF 'version = "0.34.0+26.24.0.195444"' src-tauri/Cargo.lock || { echo "FAIL: expected locked grindr 0.34" >&2; exit 1; }
git apply --check "$PATCH"
git apply "$PATCH"
python3 - <<'PY'
import json, pathlib, tomllib
root=pathlib.Path.cwd()
manifest=tomllib.loads((root/'src-tauri/Cargo.toml').read_text())
lock=tomllib.loads((root/'src-tauri/Cargo.lock').read_text())
credits=json.loads((root/'src/lib/credits/generated.json').read_text())
assert manifest['dependencies']['grindr']=='0.36'
p=[p for p in lock['package'] if p['name']=='grindr']
assert len(p)==1 and p[0]['version']=='0.36.0+26.26.0.198829'
assert p[0]['checksum']=='051814a84cabf10a0cc65a5378aedca084f54b2a92b85faaf0ecc82f841e7ded'
def walk(x):
    if isinstance(x,dict):
        if x.get('id')=='grindr': yield x
        for v in x.values(): yield from walk(v)
    elif isinstance(x,list):
        for v in x: yield from walk(v)
g=list(walk(credits))
assert len(g)==1 and g[0]['versions']==['0.36.0+26.26.0.198829']
print('PASS: manifest, lockfile and credits metadata agree')
PY
echo "PASS: API 26.26 patch applied"
echo "Native Cargo/Xcode validation not run in this environment."
