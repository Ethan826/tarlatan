# Releasing

This page is for the coordinator and the owner. It holds the versioning
rules and the steps of a release. [Coordinating a
session](coordinating.md) covers the work between releases.

## Versioning

Moved here on 2026-12-25 from "Versioning" in
[the robustness roadmap](plans/2026-11-24-robustness-roadmap.md).

Tarlatan follows semantic versioning, 0.x for now. Its compatibility
surface is the CLI (commands, flags, exit codes and printed JSON), the
configuration schema, and what it writes to disk (the project log, the
shared ledger, the target binding and the state files). Briefs and the
published profile are not a compatibility surface, but changes to them
go in the changelog.

- A patch release reads and writes the same on-disk formats and makes
  no incompatible change to the CLI or configuration, so a target may
  take it between sessions (the wrapper switch still takes the owner's
  OK, step 4 below).
- A minor release may change formats or commands, with a migration or
  an explicit refusal: a release refuses a log or ledger written by a
  newer one and never misreads it. Tarlatan checks the ledger version
  and refuses, so the rule does not depend on anyone remembering it.
- 1.0 follows when the owner judges that the formats and the session
  model have held across several cycles on tarlatan and at least one other target.

Each release bumps `package.json`, adds a `CHANGELOG.md` entry (formats,
CLI, configuration, behavior), is tagged on `main` after Linux CI
passes, and gets a release worktree at `~/Desktop/tarlatan-release/<tag>`.
Tags are pushed only with the owner's OK.

The coordinator makes the version bump, the changelog entry, the tag, and
the release worktree. The owner gives three OKs to publish a
release: one for the push of the release commit, one for the tag and its
push, and one for the release worktree. The wrapper switches of step 4
add one OK per target, and the closing commit of step 6 adds one for its
push.

## The release train

The coordinator does these steps, and every push, tag, release, and
wrapper switch happens on the owner's OK. The one standing exception is
the CI authorization ([Coordinating, "The
loop"](coordinating.md#the-loop)).

A release ships on any day of the week. The owner said on 2026-12-27: "I
didn't mean to restrict releases to a particular day of the week." When a
landed slice is not yet in a release, the coordinator may propose a
release, and prepares it when the owner agrees. The steps, in order:

1. Sweep the documents that make claims about behavior against what this
   train ships: [README.md](../README.md),
   [how it works](how-it-works.md), and
   [Coordinating a session](coordinating.md). Correct each claim the
   train makes false.
2. In [CHANGELOG.md](../CHANGELOG.md), move what is under "Unreleased"
   below a heading with the new version and its date. Choose a patch or
   a minor release by the rules above, and bump the version in
   `package.json` to match. Make the release commit from these two
   changes and step 1's corrections.
3. Publish the release commit:
   - Push it to `assisted`, with the owner's OK.
   - Wait for `.github/workflows/land.yml` to land it on `main`, which
     happens once `check` passes.
   - Tag the landed commit and push the tag, with the owner's OK.
   - Make the release worktree, with the owner's OK.
4. Switch the wrapper of every target without an open session to the new
   release in one sitting, with one OK from the owner per target. Never
   switch a target that has an open session: switch it right after that
   session closes, and note the postponed switch in the `CHANGELOG.md`
   entry of the train that shipped the release. `tl --version` through the
   wrapper then reports the new release
   ([Before a session](coordinating.md#before-a-session)).
5. Present the decision docket to the owner ([the backlog](backlog.md),
   "Decision docket"), and say so when it is empty. The closing entry of
   step 6 records it in a line that starts with "Decision docket:".
6. Advance the current-train line in [the backlog](backlog.md), and
   delete the rows whose expiry day has come and the rows of items this
   train shipped. The rules for both are in the backlog's preamble.
   In the same commit, append the wrapper switches, the killed rows, and
   the shipped rows to the just-released train's `CHANGELOG.md` entry.
   The tag exists already, so this commit follows the tagged one; push it
   with the owner's OK.

The 0.3.16 release is a worked example. The first paragraph of its entry
in `CHANGELOG.md` says that the release is a patch and which surfaces are
unchanged, and the items below that paragraph are mostly one per slice.
The 0.3.16 release commit, `5b7029b`, changes only `CHANGELOG.md` and
`package.json`, and is tagged `v0.3.16`.
