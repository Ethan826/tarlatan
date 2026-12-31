#!/usr/bin/env python3
"""runner.py <subject> <mutants.json>: on GitHub, plants one fault at a time in <subject> and runs its tests there.
KILLED needs a failed test whose message mentions AssertionError; a crash, a file that does not load or a missing test file is ERROR, never a kill."""
import json, os, subprocess, sys
subject, muts = sys.argv[1], json.load(open(sys.argv[2])); out = f"{os.environ['RUNNER_TEMP']}/result.json"

def verdict(tests):
    if os.path.exists(out): os.remove(out)
    r = subprocess.run(['bun', '--bun', 'vitest', 'run', *tests, '--reporter=default', '--reporter=json', f'--outputFile.json={out}'], cwd=subject, timeout=600)
    if not os.path.exists(out): return 'ERROR no result file', []
    files = json.load(open(out))['testResults']; ran = {os.path.relpath(f['name'], os.path.realpath(subject)) for f in files}
    if ran != set(tests) or any(not f['assertionResults'] for f in files): return f'ERROR files run: {sorted(ran)}', []
    cases = [(f, c) for f in files for c in f['assertionResults']]
    if any(c['status'] not in ('passed', 'failed') for _, c in cases): return 'ERROR a skipped test', []
    failed = [(f, c) for f, c in cases if c['status'] == 'failed']; where = sorted({os.path.basename(f['name']) for f, _ in failed})
    if not failed: return ('SURVIVED' if r.returncode == 0 else 'ERROR exit without a failed test'), where
    return ('KILLED' if any('AssertionError' in m for _, c in failed for m in c['failureMessages']) else 'ERROR no assertion failed'), where

def planted(m):
    # Bytes, not text: text mode would turn CRLF line ends into LF (dogfood-57 ruling 6).
    path = f"{subject}/{m['file']}"; real = open(path, 'rb').read()
    find, replace = m['find'].encode(), m['replace'].encode(); assert real.count(find) == 1
    open(path, 'wb').write(real.replace(find, replace))
    try: return verdict(m['tests'])
    finally: open(path, 'wb').write(real)

rows = [('control', 'SURVIVED', *verdict(sorted({t for m in muts for t in m['tests']})))]
rows += [(m['name'], 'KILLED', *planted(m)) for m in muts]
bad = sum(want != got for _, want, got, _ in rows)
for name, want, got, where in rows: print('MUTANT', 'ok  ' if got == want else 'BAD ', name, got, *where)
print('MUTANT total', len(rows) - 1, 'and a control;', bad, 'not as wanted'); sys.exit(bool(bad))
