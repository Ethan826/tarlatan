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

## Hardcoded assumptions

- The repository is `Ethan826/tarlatan`, and the `origin` remote of the main
  checkout is the push target.
- The main checkout is at `/Users/ethan/Desktop/tarlatan`. The tree must exist
  in its object store, which worktrees of that checkout share.
- `gh` is installed and authenticated.
- The script names every branch `ci/<name>`.

The owner authorized `ci/` branch pushes to this repository on 2026-12-25.
Ask the owner before pushing such branches to any other repository.
