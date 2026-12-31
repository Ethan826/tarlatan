# Releasing

This page tells the coordinator and the owner how to number a release and
how to publish one. For the work between releases, see [Coordinating a
session](coordinating.md).

## Versioning

Tarlatan follows semantic versioning, 0.x for now. Its compatibility
surface is the CLI (commands, flags, exit codes, and printed JSON), the
configuration schema, and what it writes to disk (the project log, the
shared ledger, the target binding, and the state files). Briefs and the
published profile are not a compatibility surface, but changes to them
go in the changelog.

- In a patch release, tarlatan reads and writes the same on-disk formats,
  and nothing in the CLI or configuration changes incompatibly. The
  coordinator may therefore switch a target to a patch release between
  sessions, with the owner's OK (step 4 below).
- In a minor release, formats or commands may change. Tarlatan then either
  migrates the old format or refuses it explicitly. It also checks the
  version of every log and ledger, and refuses to read one that a newer
  release wrote.
- 1.0 follows when the owner judges that the formats and the session model
  have stayed stable through several cycles of work on tarlatan and at
  least one other target.

For each release, the coordinator bumps the version in `package.json` and
adds a `CHANGELOG.md` entry (formats, CLI, configuration, behavior). After
Linux CI passes, the coordinator tags the commit on `main` and makes a
release worktree at `~/Desktop/tarlatan-release/<tag>`.

The owner gives three OKs to publish a release: one for the push of the
release commit, one for the tag and its push, and one for the release
worktree. The owner also gives one OK for each target's wrapper switch in
step 4, and one for the push of the closing commit in step 6.

## The release train

A release train is one release and the steps around it. The coordinator
does the steps, and asks for the owner's OK before every push, tag,
release, and wrapper switch. The owner has already approved two exceptions:
pushing throwaway `ci/` branches, and pushing or merging changes whose only
purpose is to keep the hosted checks working ([Coordinating, "The
loop"](coordinating.md#the-loop)).

When the work of a finished session is on `main` but not yet in a release,
the coordinator may propose a release, and prepares it when the owner
agrees. Any day of the week will do. The owner said on 2026-12-27: "I
didn't mean to restrict releases to a particular day of the week."

The coordinator does these steps in order:

1. Check what [README.md](../README.md),
   [how it works](how-it-works.md), and
   [Coordinating a session](coordinating.md) say about tarlatan's behavior
   against the changes in this release, and correct each claim that is no
   longer true.

   Then check the `tl-coordinator` skill, which coordinators on other
   projects follow. Compare it with the corrected `coordinating.md`, and
   with every changelog entry newer than the release that the skill
   describes. Send the Skills project a list of what is missing or wrong,
   and say which release introduced each change. Go on with the release
   without waiting for the skill to be updated.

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
4. For every target with no open session, switch the target's wrapper to
   the new release. Make all these switches in one sitting, with one OK from
   the owner per target. When a target has an open session, switch its
   wrapper right after that session closes, never before, and note the
   postponed switch in the new release's `CHANGELOG.md` entry. After a
   switch, `tl --version` through the wrapper reports the new release
   ([Before a session](coordinating.md#before-a-session)).
5. Present the decision docket to the owner ([the backlog](backlog.md),
   "Decision docket"), and say so when it is empty. In step 6, write what
   the owner decided, or that the docket was empty, in a list item that
   starts with "Decision docket:".
6. Make the closing commit, by the rules in the preamble of
   [the backlog](backlog.md):
   - In the backlog's preamble, give the train of this release as the
     closed train, with today's date, and the next train as the current
     one. Delete the rows whose expiry date is today or earlier, and the
     rows of items that are in this release.
   - In the new release's `CHANGELOG.md` entry, append the line
     `Train <number> closed on <YYYY-MM-DD>:`, one blank line, and a list.
     The list has the wrapper switches, the "Decision docket:" item, and
     both kinds of deleted rows.

   `test/docs/backlog.test.ts` checks both files, and accepts only the exact
   form they have now:

   - The preamble gives the trains on one line, which starts with `The
     current train is T<number>, and T<number> closed on <YYYY-MM-DD>.`. No
     other line of the backlog gives the current train or a closed one.
   - Every train from 1 to the closed train has one closing list, and the
     latest list gives the same train and day as the preamble. From train 2
     on, each list has exactly one item that starts with
     `Decision docket: `.
   - Each row of the Queue has six cells, with one space on each side of
     each cell.
   - Neither file has an HTML comment.

   The release is already tagged, so the closing commit comes after the
   tagged commit. Push the closing commit with the owner's OK.

For an example, see the 0.3.16 entry in `CHANGELOG.md`. Its first
paragraph says that the release is a patch and which surfaces are
unchanged, and most of the items below describe one session's work each.
The 0.3.16 release commit, `5b7029b`, changes only `CHANGELOG.md` and
`package.json`, and is tagged `v0.3.16`.
