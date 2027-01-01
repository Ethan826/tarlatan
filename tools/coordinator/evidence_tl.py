"""How evidence.py reads and runs the wrapper <tl> (dogfood-58 ruling 7).

It reads the session's current tree in `<tl> status`, and `gateOwed` in
`<tl> next --json`, and refuses when either cannot be read, also when a key
repeats at any level of their JSON, when it has NaN or Infinity, or when it
is nested too deeply. It runs the command that writes, and reads the tree in
what `check waive` printed. It never runs git.
"""
import re
import subprocess
import sys

from evidence_form import Refused, strict_json

TREE_ID = re.compile(r'[0-9a-f]{40}')
CLIENTS = ('claude', 'codex')


def tl_json(tl, args):
    """The JSON that `<tl> <args>` prints, refused when it cannot be read."""
    shown = f"tl {' '.join(args)}"
    try:
        run = subprocess.run([tl, *args], capture_output=True)
    except OSError as error:
        raise Refused(f'{shown}: cannot run: {error}')
    if run.returncode != 0:
        said = run.stderr.decode('utf-8', 'replace').strip()
        raise Refused(f'{shown} exited {run.returncode}: {said}')
    try:
        return strict_json(run.stdout, shown)
    except (UnicodeDecodeError, ValueError):
        raise Refused(f'{shown} printed no JSON')


def at(value, *keys):
    """`value[k1][k2]...`, or None where a key is missing."""
    for key in keys:
        if not isinstance(value, dict) or key not in value:
            return None
        value = value[key]
    return value


def option_of(value, what):
    """A tagged option as (is some, value); refused when malformed."""
    if not isinstance(value, dict) or value.get('_id', 'Option') != 'Option':
        raise Refused(f'{what} is not a tagged option')
    keys = set(value) - {'_id'}
    if value.get('_tag') == 'None' and keys == {'_tag'}:
        return False, None
    if value.get('_tag') == 'Some' and keys == {'_tag', 'value'}:
        return True, value['value']
    raise Refused(f'{what} is not a tagged option')


def is_tree(value):
    """Whether `value` is a tree's id: 40 lowercase hexadecimal digits."""
    return isinstance(value, str) and TREE_ID.fullmatch(value) is not None


def current_tree(tl):
    """The session's current tree in `<tl> status`."""
    session = at(tl_json(tl, ['status']), 'report', 'state', 'session')
    if not isinstance(session, dict):
        raise Refused('tl status: no session is open')
    some, tree = option_of(session.get('currentTree'), 'currentTree')
    if not some or not is_tree(tree):
        raise Refused('tl status: the session has no current tree')
    return tree


def gate_owed(tl):
    """Whether `<tl> next --json` says that the gate review is owed."""
    some, client = option_of(at(tl_json(tl, ['next', '--json']),
                                'gateOwed'), 'tl next: gateOwed')
    if some and client not in CLIENTS:
        raise Refused('tl next: gateOwed names no client')
    return some


def exit_status(code):
    """A process's return code as an exit status; a signal as 128 + it."""
    return 128 - code if code < 0 else code


def launched(tl, args):
    """Runs the command of `<tl>` that writes, and gives its status."""
    try:
        return exit_status(subprocess.run([tl, *args]).returncode)
    except OSError as error:
        print(f'tl {" ".join(args)}: cannot run: {error}', file=sys.stderr)
        return 1


def waived(tl, note):
    """Runs `check waive --note <note>`: its status and the tree it shows.

    The tree is None when the output is not JSON, repeats a key, or has no
    `tree` that is a tree's id. What `check waive` printed is passed on to stdout.
    """
    try:
        run = subprocess.run([tl, 'check', 'waive', '--note', note],
                             stdout=subprocess.PIPE)
    except OSError as error:
        raise Refused(f'tl check waive: cannot run: {error}')
    sys.stdout.buffer.write(run.stdout)
    sys.stdout.flush()
    try:
        tree = at(strict_json(run.stdout, 'tl check waive'), 'tree')
    except (Refused, UnicodeDecodeError, ValueError):
        tree = None
    return exit_status(run.returncode), tree if is_tree(tree) else None
