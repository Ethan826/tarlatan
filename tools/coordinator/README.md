# Coordinator scripts

This directory holds scripts that `tl` itself never runs. The coordinator
(the person or agent who runs tarlatan for the owner) runs them between
steps, except that `evidence.py` can also start a review or the close.

## ci-check.sh

```
ci-check.sh <tree-sha> <name>
```

The script runs GitHub's checks on exactly one git tree on a throwaway
branch named `ci/<name>`.

### What it does

1. Checks that `<name>` matches `^[a-z0-9][a-z0-9-]*$`, fetches `origin main`,
   then checks that `<tree-sha>` names a tree object in the main checkout. A bad
   name or a non-tree exits with status 2.
2. Chooses the workflow: `check-parallel.yml` when the tree contains
   `.github/workflows/check-parallel.yml`, else `check.yml`. The script's own
   comments estimate about 3 minutes for `check-parallel.yml` and about 10
   for `check.yml`; neither figure is measured.
3. Creates a commit of the tree whose parent is the fetched `origin/main`. The
   commit message's trailer comes from the `CI_CHECK_TRAILERS` environment
   variable. When that variable is unset, a one-line notice in its place marks
   the commit as a throwaway for one hosted check.
4. Pushes that commit to `ci/<name>`. GitHub refuses the push when the branch
   already exists; pick another name or delete the leftover branch.
5. Sets an exit trap that deletes the branch, then prints the tree, commit,
   branch, and workflow.
6. Looks up the workflow run for the commit, up to 30 times at 5-second
   intervals. If none appears, it prints `RESULT NO RUN` and exits with
   status 3. Otherwise it prints the run's URL.
7. Cancels the duplicate `check.yml` run when the chosen workflow is
   `check-parallel.yml` (see below).
8. Watches the run. The script tolerates a failed watch, and in either case
   then reads the run once more for its status and conclusion. After a failed
   watch, the `RESULT` line may therefore show a run that has not finished.
9. Prints `RESULT <status> <conclusion>`. On anything other than
   `completed success`, it then prints the last 150 lines of the failed steps'
   log and exits nonzero.

### Reading the result

Exit 0 means the script read `completed success` from the run. A nonzero exit
does not by itself say that the checks failed: argument errors, a rejected
push, and a failing `gh` call also end the script, possibly with no `RESULT`
line. After a nonzero exit, read the `RESULT` line. A missing line means the
script learned no result; the run may still have finished. Read the run on
GitHub before treating the tree as checked.

### Cancellation of the duplicate run

`check.yml` also starts on every push. When the script has chosen
`check-parallel.yml`, the single-job `check.yml` run repeats the same commands
(according to the script's comment) and occupies a slot in the one GitHub job
pool that all runs share. The script therefore cancels the `check.yml` runs for
its own commit on its own branch, and no others.

The script lists those runs once, so it does not cancel a duplicate that GitHub
has not yet registered at that moment. The script ignores a failed
cancellation.

### Branch cleanup

The exit trap deletes `ci/<name>` from `origin`. If the deletion fails, the
script prints `branch ci/<name> NOT deleted`, and the coordinator removes the
branch by hand. A forcibly killed script may never run the trap, so the
coordinator checks for leftover `ci/` branches after an interrupted run.

The repository is public, so the branch and everything in its tree are public
while it exists. Deleting the branch does not reliably erase them: the objects
can remain reachable by hash, and others may already have fetched them. Never
pass a tree that holds anything that must not be published.

## ci_mutants.py, runner.py and mutants.yml

```
ci_mutants.py <tree-sha> <name> <mutants.json>
```

These three files check that the tests of one git tree catch faults planted
on purpose, called mutants. `ci_mutants.py` runs on the coordinator's Mac.
`mutants.yml` and `runner.py` run on a GitHub runner. The tests in
`test/tools/` run both scripts against stand-ins for `bun`, `git` and `gh`.

### The list of mutants

`mutants.json` is a JSON list. Each entry has exactly the keys `name`,
`file`, `find`, `replace` and `tests`. `runner.py` plants the fault by
replacing the text `find` in `file` with `replace`, and `tests` lists the
test files to run while the fault is in place. Before it pushes anything,
`ci_mutants.py` refuses the whole list and exits nonzero in any of these
cases:

- the list is empty, a name repeats, or a name is `control`;
- an entry has other keys, or its list of tests is empty;
- `find` does not occur exactly once in the tree's copy of `file`, or `find`
  equals `replace`;
- a listed test file is not in the tree.

### What it does

1. Checks that `<name>` matches `^[a-z0-9][a-z0-9-]*$` and that `<tree-sha>`
   names a tree, then checks the list.
2. Fetches `origin main` and makes two commits. The first has the tree, and
   its parent is `origin/main`. The second is a child of the first and has
   only `.github/workflows/mutants.yml`,
   `runner.py` and `mutants.json`, so the push starts the mutants workflow
   and no other.
3. Pushes the second commit to `ci/<name>`. GitHub refuses the push when
   the branch already exists.
4. Finds the run, watches it, and prints its `MUTANT` lines and then
   `RESULT <status> <conclusion>`. On anything other than
   `completed success`, it also prints the last 60 lines of the run's log.
5. Deletes the branch, or prints `branch ci/<name> NOT deleted`.

On the runner, `mutants.yml` checks out the first commit as the subject,
installs its packages with `bun install --frozen-lockfile`, and starts
`runner.py`. The runner first runs every listed test file with no fault:
that run is the control. Then, for each mutant in turn, it plants the fault
in the file's bytes, runs the mutant's test files with Vitest's JSON
reporter, and writes the original bytes back, also when the tests fail or
`bun` crashes. Only one fault is in the tree at a time, and CRLF line ends
stay as they are.

### Reading the result

Each `MUTANT` line gives `ok` or `BAD`, the name, and the verdict:

- `SURVIVED`: every test passed, and `bun` exited 0. The control must
  survive.
- `KILLED`, with the test files that failed: at least one test failed with
  an `AssertionError`, even when another test failed with a different
  error. Every mutant must be killed.
- `ERROR`, with a reason: the run left no report, the files run are not the
  files listed, a test file did not load, a test was skipped, tests failed
  and none with an `AssertionError`, or every test passed and `bun` still
  exited nonzero.

The last line gives the number of `BAD` lines. Exit 0 from `ci_mutants.py`
means the run concluded with success, which happens only when the control
survived and every mutant was killed. A nonzero exit does not always mean
that a mutant survived. `ci_mutants.py` also exits nonzero after an
argument error or a failed `gh` call. Read every `MUTANT` line before
relying on the result. `runner.py` prints the lines at the end. If one run
of the tests takes more than 10 minutes, `runner.py` stops with an error
and prints none.

### Limits of the result

- The tests run on Linux (`ubuntu-latest`). A fault that only shows on macOS
  goes unseen.
- A killed mutant shows only that the tests catch that one fault.
- `runner.py` looks for the word `AssertionError` anywhere in a failure's
  message, because a property test quotes the failed assertion inside a
  longer message. An error whose message only mentions the word therefore
  counts as a kill too.
- `runner.py` uses Vitest's default time limit of 5 seconds a test. The two
  check workflows allow 30. When GitHub's machine stalls, a
  test can fail for that reason alone. The control or a mutant is then
  reported as `BAD`, although the tests are sound.
- The branch is public while it exists, as described under "Branch
  cleanup". Never pass a tree with anything in it that must not be
  published.

### What must be installed

On the Mac: `python3`, `git`, and `gh`, installed and authenticated, with
the tree in the main checkout's object store. On GitHub, the workflow
installs Bun 1.5.0 and Node 26.6.0, and `runner.py` uses the runner's own
`python3`.

## evidence.py

```
evidence.py record --tl <tl> <evidence.json>
evidence.py review --tl <tl> <evidence.json>
evidence.py close --tl <tl> <evidence.json>
```

The script records a run of GitHub's full checks in the session's log. It also
starts the gate review that `tl next` says is owed, and the close. It refuses
to start either one unless two conditions hold. The full checks passed on the
session's current tree. The output of each required mutant run is about that
tree, and has the lines that the evidence file lists for it. `<tl>` is the
path of the target's wrapper. The script runs only that wrapper. It does not
run git and does not look at the worktree, because `tl check waive`, `tl
review`, and `tl session close --finished` already refuse a worktree that
differs from the session's current tree (`Drift`). The tests in
`test/tools/evidence-*.test.ts` run the script against a stand-in for `tl`.

`evidence.py` is the one command. Its parts are modules beside it:
`evidence_form.py` checks the evidence file, `evidence_tl.py` reads and runs
`<tl>`, and `evidence_outputs.py` reads the outputs of `ci-check.sh` and
`ci_mutants.py`. The script turns off Python's bytecode before it imports
these modules, so a run leaves no `__pycache__` folder. An untracked file in
the worktree would make `tl` refuse the next launch as `Drift`.

### The evidence file

`<evidence.json>` is a JSON object with exactly two keys:

```json
{
  "check": "check-1.out",
  "required": [
    {
      "name": "mutants",
      "output": "mutants-1.out",
      "lines": [
        "RESULT completed success",
        "MUTANT ok   control SURVIVED",
        "MUTANT ok   m1 KILLED evidence-gate.test.ts"
      ]
    }
  ]
}
```

`check` is the path of a saved output of `ci-check.sh`. `required` is a list,
which may be empty, of saved outputs of `ci_mutants.py`. Each entry has
exactly the keys `name`, unique in the list, `output`, and `lines`, a list of
at least one string. The script resolves a relative path against the evidence
file's folder. If you give `a/evidence.json`, that folder is `a`, even when
`a/evidence.json` is a symbolic link to a file elsewhere. Each command first
checks the whole file. It refuses:

- text that is not JSON, and JSON with `NaN`, `Infinity`, or `-Infinity`, or
  nested too deeply for Python;
- a wrong type;
- a key that is missing, unknown, or given twice;
- a name that is empty or repeated;
- a path that is empty or has a NUL;
- a line that is empty or has a line feed;
- a string that cannot be written as UTF-8.

Write the lines into the file before the run, so that they say what the run
must show. `ci_mutants.py` prints three spaces after `MUTANT ok`, and a test
file's name without its folder.

### Which outputs count

The script reads an output as bytes, and a line ends at a line feed and
nowhere else. An output is usable when:

- exactly one line starts with `tree `, it has the whole form given below, and
  the tree in it is the session's current tree. For `ci-check.sh` that is
  `tree <id> commit <id> branch ci/<name> workflow <file>`, with
  `check-parallel.yml` or `check.yml`; for `ci_mutants.py` the line is the
  same but ends after the name. So a mutant run is never taken for a run of
  the full checks, or the reverse;
- exactly one line starts with `run `, and it is `run
  https://github.com/<owner>/<repository>/actions/runs/<digits>`. The
  repository may have dots, as `.github` does, but is not `.` or `..`;
- exactly one line starts with `RESULT `, and it is `RESULT completed`
  and one more word, such as `success`, `failure`, or `timed_out`. A run
  that has not finished, or was not found, is not usable.

The current tree is `report.state.session.currentTree` in the JSON of `<tl>
status`. Pass `ci-check.sh` and `ci_mutants.py` the full id of that tree,
since the `tree` line must have exactly that id. When an output is not usable,
run the check again under a new name, and do not edit the file.

### What each command does

- `record` needs a usable output in `check`. It runs `<tl> check waive --note
  <note>` with a note that it writes itself: "GitHub's full checks passed on
  tree `<id>`: `<url>`" for `RESULT completed success` only, otherwise
  "GitHub's full checks did not pass on tree `<id>` (`<RESULT line>`):
  `<url>`". The script refuses a note of more than 500 characters before the
  waiver. After the waiver, the script reads the tree in what `check waive`
  printed. If that tree is not the tree of the note, or the script cannot read
  it, for example because a key is given twice, the script exits 1. The
  message says that the waiver is in the log with a tree that is wrong or
  unknown.
- `review` reads `gateOwed` in `<tl> next --json`. When no gate review is
  owed, it runs `<tl> review --waive --attest` and does not open the outputs.
  When a gate review is owed, it checks all the evidence first.
- `close` checks all the evidence, then runs `<tl> session close
  --finished --attest`. The owner's OK for a close is still necessary.

The check of all the evidence passes when the output in `check` is usable and
has the line `RESULT completed success`, and when each output in `required` is
usable and has each of its entry's `lines` exactly once, as a whole line. A
required line may be `RESULT completed failure`, for a run that shows a fault
that no test catches. When something fails, the script lists every failure and
starts nothing. For an output that it can read, it reports each fault in the
`tree`, `run`, and `RESULT` lines, and each required line that is not there
exactly once.

### Exit status

When the script refuses, it writes the reason to stderr and exits 1, before
any command of `<tl>` that writes to the log has run. It refuses too when
`<tl> status` or `<tl> next --json` exits nonzero, prints no JSON, gives a key
twice at any level, or lacks a value that the script needs, and when no
session is open or the session has no current tree. JSON with `NaN`,
`Infinity`, or `-Infinity`, or nested too deeply, counts as no JSON, here and
in what `check waive` prints. The script also refuses when it cannot read
`gateOwed`, instead of treating the gate review as not owed. When the script
does not refuse, it exits with the status of `check waive`, `review`, or
`session close`, and passes on that command's messages. If `check waive` exits
0 and `record` cannot confirm the tree of the waiver, `record` exits 1 after
the write.

### Limits of the script

- The target needs a `checks` block in its configuration, since `tl`
  refuses `check waive` without one.
- The script cannot tell whether `required` lists all the evidence that the
  session needs. The coordinator lists the entries in the task, which the
  reviewer reads.
- The tree can change after the script checks the evidence and before the
  launch, because `tl` takes the project lock only when `check waive`,
  `review`, or `session close` starts. Run one command at a time, and edit
  nothing while the script runs. `tl` still refuses an edit that is not logged
  (`Drift`). After a logged edit, it refuses `review` and the close unless the
  new tree has a completed check or a waiver. If the new tree has neither,
  `check waive` records the waiver for the new tree, and `record` then exits 1
  and says that the tree is wrong.
- Nothing forces the coordinator to use the script: `tl` can still be
  run directly.
- A file that someone edited by hand can pass. The script guards only against
  mistakes. The run's URL is in the log, so anyone can compare the file with
  the real run.
- Only the outputs of `ci-check.sh` and `ci_mutants.py` count. An agent's
  comparison of documents is not covered, and the rule in
  `docs/coordinating.md` still applies to it.
- `tl` counts every review of the whole tree by the gate client as a gate
  review. The first review is one when the gate client runs it, as in the
  default schedule. A review between rounds is one when the session's schedule
  gives it to the gate client and to the whole tree. A third case is the
  optional review that `tl` allows after the coordinator has overruled every
  finding of a gate review. `next` does not say for these reviews that the
  gate is owed, so the script does not check the evidence before them.
  `evidence.py close` still checks it before the session closes.
- `tl check waive` refuses a tree that already has a waiver or a completed
  local check (`AlreadyWaived`, `AlreadyChecked`). When a run fails because
  GitHub stalls and a second run passes, the log has only the first result;
  add the second with `tl ruling add`.
- The script has no way to go on when GitHub is down, for a close with
  `--without-gate`, or for a review with `--client`, `--scope`, or
  `--reason`. Run `tl` directly, with the owner's OK, and record that OK
  with `tl ruling add`.

## Hardcoded assumptions

These apply to both `ci-check.sh` and `ci_mutants.py`.

- The repository is `Ethan826/tarlatan`, and the `origin` remote of the main
  checkout is the push target.
- The main checkout is at `/Users/ethan/Desktop/tarlatan`. The tree must exist
  in its object store, which worktrees of that checkout share.
- `gh` is installed and authenticated.
- The script names every branch `ci/<name>`.

The owner authorized `ci/` branch pushes to this repository on 2026-12-25.
Ask the owner before pushing such branches to any other repository.
