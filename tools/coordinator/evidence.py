#!/usr/bin/env python3
"""evidence.py record|review|close --tl <tl> <evidence.json> (dogfood-58).

Records a hosted run of the full checks as a waiver, and refuses the gate
review that `tl next` says is owed, and the close, unless the full checks
passed on the session's current tree and each required mutant run reports its
required lines for that tree. It runs only the wrapper <tl>, never git.

This file is the one command. Its parts are modules beside it:
evidence_form.py checks the evidence file, evidence_tl.py reads and runs
<tl>, and evidence_outputs.py reads the outputs of ci-check.sh and
ci_mutants.py. Python writes no bytecode for them, so no __pycache__ is left
beside the script: an untracked file in the worktree makes `tl` refuse the
next launch as Drift.

A refusal writes its reason to stderr, exits 1 and has run no command of <tl>
that writes. Otherwise the script exits with the status of the command that
writes, except a waiver whose tree `record` cannot confirm: exit 1.
"""
import sys

sys.dont_write_bytecode = True

# The parts are imported after bytecode is turned off, so none is written.
from evidence_form import Refused, evidence_of
from evidence_outputs import CHECK_TREE, failures, note_of, reading
from evidence_tl import current_tree, gate_owed, launched, waived

NOTE_MAX = 500
COMMANDS = ('record', 'review', 'close')


def record(tl, check, tree):
    """Records the run in `check` with `check waive`."""
    read = reading(check, CHECK_TREE, tree, 'check')
    if read.failures:
        raise Refused('\n'.join(read.failures))
    note = note_of(tree, read.url, read.result)
    if len(note) > NOTE_MAX:
        raise Refused(f'check: the note has {len(note)} characters, '
                      f'more than {NOTE_MAX}')
    status, shown = waived(tl, note)
    if status != 0:
        return status
    if shown != tree:
        print(f'record: the waiver is in the log, but its tree is '
              f'{"unknown" if shown is None else "wrong"}: '
              f'{shown!r}, not {tree}', file=sys.stderr)
        return 1
    return 0


def checked_launch(tl, args, check, required, tree):
    """Launches `args` when all the evidence holds; else refuses."""
    found = failures(check, required, tree)
    if found:
        raise Refused('the evidence does not hold:\n' + '\n'.join(found))
    return launched(tl, args)


def main(argv):
    """Runs one command; see the module's docstring."""
    if len(argv) != 4 or argv[1] != '--tl' or argv[0] not in COMMANDS:
        raise Refused('usage: evidence.py record|review|close '
                      '--tl <tl> <evidence.json>')
    command, tl, path = argv[0], argv[2], argv[3]
    check, required = evidence_of(path)
    tree = current_tree(tl)
    if command == 'record':
        return record(tl, check, tree)
    close = ['session', 'close', '--finished', '--attest']
    if command == 'close':
        return checked_launch(tl, close, check, required, tree)
    review = ['review', '--waive', '--attest']
    if not gate_owed(tl):
        return launched(tl, review)
    return checked_launch(tl, review, check, required, tree)


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except Refused as refused:
        print(f'evidence.py refused: {refused}', file=sys.stderr)
        sys.exit(1)
