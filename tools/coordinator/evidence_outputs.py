"""How evidence.py reads the outputs of the two scripts (dogfood-58 ruling 7).

An output is read as bytes, split at line feeds only. It is usable when it
has exactly one `tree ` line, of its script's form and the current tree,
exactly one `run ` line with a GitHub run URL, and exactly one `RESULT
completed <word>` line. For a readable output, each of the three lines that
fails is reported on its own, and so is each required line that is not there
exactly once.
"""
import re
from collections import namedtuple

ID = rb'[0-9a-f]{40}'
NAME = rb'ci/[a-z0-9][a-z0-9-]*'
CHECK_TREE = re.compile(
    rb'tree (' + ID + rb') commit ' + ID + rb' branch ' + NAME
    + rb' workflow (?:check-parallel\.yml|check\.yml)')
MUTANT_TREE = re.compile(
    rb'tree (' + ID + rb') commit ' + ID + rb' branch ' + NAME)
# The repository may have dots, as `.github` does, but is not `.` or `..`,
# which would drop the owner or the repository from the URL.
RUN = re.compile(
    rb'run (https://github\.com/[A-Za-z0-9][A-Za-z0-9-]*/'
    rb'(?!\.\.?/)[A-Za-z0-9._-]+/actions/runs/[0-9]+)')
RESULT = re.compile(rb'RESULT completed [a-z_]+')
SUCCESS = b'RESULT completed success'

Reading = namedtuple('Reading', 'lines url result failures')
"""An output's lines, its URL and RESULT line (None where they fail), and
its failures; no lines when the file cannot be read."""


def header(lines, start, form, what):
    """The match of `form` on the one line that starts with `start`, and
    None; or None and the failure."""
    found = [line for line in lines if line.startswith(start)]
    if len(found) != 1:
        return None, f'{what}: {len(found)} lines start with {start!r}'
    match = form.fullmatch(found[0])
    if match is None:
        return None, f'{what}: the line {found[0]!r} has the wrong form'
    return match, None


def tree_failure(match, tree, what):
    """The failure of a well-formed `tree` line about another tree."""
    about = match.group(1).decode()
    if about != tree:
        return f'{what}: about tree {about}, not the current {tree}'
    return None


def reading(path, tree_form, tree, what):
    """The output at `path` read against `tree`, with every failure."""
    try:
        with open(path, 'rb') as file:
            lines = file.read().split(b'\n')
    except OSError as error:
        return Reading([], None, None,
                       [f'{what}: {path} cannot be read: {error}'])
    about, tree_failed = header(lines, b'tree ', tree_form, what)
    run, run_failed = header(lines, b'run ', RUN, what)
    result, result_failed = header(lines, b'RESULT ', RESULT, what)
    if about is not None:
        tree_failed = tree_failure(about, tree, what)
    found = [failure for failure in (tree_failed, run_failed, result_failed)
             if failure is not None]
    return Reading(lines,
                   None if run is None else run.group(1).decode(),
                   None if result is None else result.group(0),
                   found)


def check_failures(check, tree):
    """The failures of the full checks in `check`, which must have passed."""
    read = reading(check, CHECK_TREE, tree, 'check')
    if read.result is not None and read.result != SUCCESS:
        return [*read.failures, 'check: the full checks did not pass']
    return read.failures


def entry_failures(entry, tree):
    """The failures of one entry of `required`."""
    what = f"required {entry['name']}"
    read = reading(entry['output'], MUTANT_TREE, tree, what)
    if not read.lines:
        return read.failures
    return [*read.failures,
            *(f'{what}: the line {line!r} is there '
              f'{read.lines.count(line)} times'
              for line in entry['lines'] if read.lines.count(line) != 1)]


def failures(check, required, tree):
    """Every failure of the evidence about `tree`; none when it holds."""
    return [*check_failures(check, tree),
            *(failure for entry in required
              for failure in entry_failures(entry, tree))]


def note_of(tree, url, result):
    """The waiver's note for a finished run of the full checks."""
    if result == SUCCESS:
        return f"GitHub's full checks passed on tree {tree}: {url}"
    return (f"GitHub's full checks did not pass on tree {tree} "
            f'({result.decode()}): {url}')
