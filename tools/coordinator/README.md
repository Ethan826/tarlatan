# Coordinator scripts

This directory holds scripts that `tl` itself never runs; the coordinator
(the person or agent who runs tarlatan for the owner) runs them between
steps.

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
