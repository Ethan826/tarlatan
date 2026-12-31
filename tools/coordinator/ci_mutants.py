#!/usr/bin/env python3
"""ci_mutants.py <tree> <name> <mutants.json>: runs mutants of exactly <tree> on GitHub, not on this Mac.

mutants.json is a list of {"name", "file", "find", "replace", "tests"}: "find" must occur exactly once in "file".
A control run with no fault, over every listed test file, is added here. Pushes ci/<name> with two commits: the parent
holds exactly <tree>; its child holds only the mutants workflow and the runner, so the push starts no other workflow.
Exit 0 only when the run concluded success: the control passed and runner.py reported every mutant as KILLED.
The branch is public. Blind spot: Linux only, and a mutant proves only the fault it plants."""
import json, os, re, subprocess, sys, tempfile, time
M, R = '/Users/ethan/Desktop/tarlatan', 'Ethan826/tarlatan'
HERE = os.path.dirname(os.path.abspath(__file__))
PIECES = {'mutants.yml': '.github/workflows/mutants.yml', 'runner.py': 'runner.py'}

def git(*a, **k):
    return subprocess.run(['git', '-C', M, *a], check=True, capture_output=True, **k).stdout

def gh(*a):
    return subprocess.run(['gh', *a, '-R', R], capture_output=True, text=True)

def checked(tree, path):
    """The mutants, or an exit: each must apply to the tree exactly once, and name tests the tree has."""
    muts = json.load(open(path)); names = [m['name'] for m in muts]
    if not muts or len(set(names)) != len(names) or 'control' in names: sys.exit('mutants: empty, repeated or reserved name')
    for m in muts:
        if set(m) != {'name', 'file', 'find', 'replace', 'tests'} or not m['tests']: sys.exit(f"{m['name']}: wrong keys or no tests")
        n = git('show', f"{tree}:{m['file']}").decode().count(m['find'])
        if n != 1 or m['find'] == m['replace']: sys.exit(f"{m['name']}: applies {n} times, or changes nothing")
        for t in m['tests']: git('cat-file', '-e', f'{tree}:{t}')
    return muts

def commit(tree, parent, title):
    return git('commit-tree', tree, '-p', parent, '-m', title, '-m', 'ci_mutants.py: a throwaway commit').decode().strip()

def job_tree(muts):
    """A tree holding only the workflow, the runner and the mutants."""
    blob = lambda data: git('hash-object', '-w', '--stdin', input=data).decode().strip()
    files = {to: open(f'{HERE}/{name}', 'rb').read() for name, to in PIECES.items()}
    files['mutants.json'] = json.dumps(muts).encode()
    with tempfile.TemporaryDirectory() as d:
        env = {**os.environ, 'GIT_INDEX_FILE': f'{d}/index'}
        for to, data in files.items():
            git('update-index', '--add', '--cacheinfo', f'100644,{blob(data)},{to}', env=env)
        return git('write-tree', env=env).decode().strip()

def find_run(sha):
    for _ in range(30):
        r = gh('run', 'list', '--workflow', 'mutants.yml', '--commit', sha, '--json', 'databaseId', '-q', '.[0].databaseId // empty')
        if r.stdout.strip(): return r.stdout.strip()
        # A workflow that is not on the default branch may not resolve by file name: look by commit alone.
        r = gh('run', 'list', '--commit', sha, '--json', 'databaseId', '-q', '.[0].databaseId // empty')
        if r.stdout.strip(): return r.stdout.strip()
        time.sleep(5)
    sys.exit('RESULT NO RUN')

def report(run):
    print(f'run https://github.com/{R}/actions/runs/{run}', flush=True)
    gh('run', 'watch', run, '--interval', '15')
    end = gh('run', 'view', run, '--json', 'status,conclusion', '-q', '.status+" "+(.conclusion // "")').stdout.strip()
    log = gh('run', 'view', run, '--log').stdout
    print('\n'.join(re.findall(r'(MUTANT .*)', log))); print('RESULT', end)
    if end != 'completed success': print('\n'.join(log.splitlines()[-60:]))
    return end == 'completed success'

def main():
    tree, name, path = sys.argv[1:4]; branch = f'refs/heads/ci/{name}'
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', name): sys.exit('bad name')
    if git('cat-file', '-t', tree).decode().strip() != 'tree': sys.exit('not a tree')
    muts = checked(tree, path); git('fetch', '-q', 'origin', 'main')
    subject = commit(tree, git('rev-parse', 'origin/main').decode().strip(), f'ci: the tree under test ({name})')
    head = commit(job_tree(muts), subject, f'ci: {len(muts)} mutants of tree {tree[:12]} ({name})')
    # An empty lease refuses a branch that already exists.
    git('push', '--quiet', f'--force-with-lease={branch}:', 'origin', f'{head}:{branch}')
    try:
        print(f'tree {tree} commit {head} branch ci/{name}', flush=True); ok = report(find_run(head))
    finally:
        if subprocess.run(['git', '-C', M, 'push', '--quiet', 'origin', '--delete', f'ci/{name}']).returncode: print(f'branch ci/{name} NOT deleted')
    sys.exit(not ok)

main()
