# Dogfood-8a: four review findings (second session for dogfood-8)

## Read this first: the worktree already holds dogfood-8

This is the second session for [dogfood-8](2026-11-28-dogfood-8-task.md)
(snapshots kept by ref, `SnapshotKept`, the restore). Its change is in
the worktree, uncommitted, and has been reviewed three times; the
owner's check passed after correction 2 (2,009 of 2,009). The session
ended because tarlatan allows two corrections a session. The rulings of
the dogfood-8 task still hold, and so do the coordinator's session
rulings: R2 (pre-check 2 compares paths in NFC and, when
`core.ignorecase` is true, case-folded; refusing more often is
acceptable, losing an ignored file is not) and R3 (a concurrent writer
to `refs/tarlatan/` is outside the threat model). Change only what the
four findings below ask.

## Task

The third review's findings, verbatim:

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "src/features/restore.ts:77",
    "summary": "differingIgnoreFiles deduplicates normalized paths and compares only the first matching entry from each tree. On a filesystem that keeps composed and decomposed directory names distinct, an unchanged decomposed directory's .gitignore can hide a changed composed directory's .gitignore. If the change removes the rule for keep.log, pre-check 2 also passes because the target ancestor is a directory. git clean can then delete keep.log and the restore can report Restored. Compare every ignore file or refuse ambiguous path groups. Add a regression with two distinct paths that share an NFC key."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "src/features/restore.ts:47",
    "summary": "Unicode lowercasing falls short of the case folding R2 requires. With core.ignorecase=true, Greek sigma and final sigma retain different keys even though Unicode case folding gives them the same key. The collision check therefore returns no collision for an ignored ς/keep.log and a target file named σ. Use Unicode case folding or a conservative equivalence that covers it, and test a pair that lowercasing misses."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "src/program/snapshot-keeper.ts:186",
    "summary": "The fallback for dangling symbolic refs scans loose files. In a reftable repository there are no loose files to scan, so a pre-existing dangling ref omitted by for-each-ref is invisible to status and survives a successful finished close. Rules 5 and 6 require every ref under the prefix, and R3 and R4 address concurrent writes rather than a ref already present when listing starts. Cover reftable enumeration or surface an explicit listing failure when the backend cannot provide complete results."
  },
  {
    "id": "F4",
    "severity": "minor",
    "file": "src/features/kept-refs.ts:94",
    "summary": "The loose-file walk passes every regular filename except lock files to withUnresolvedRefs. An ordinary non-ref file with a newline in its name reaches the UnresolvedRef constructor and throws a schema validation exception. This bypasses the typed listing failure, so status cannot report the skipped listing and finished close cannot report KeptRefsRemain after its batch commits. Validate loose names before constructing entries and test that a non-ref file cannot abort either command."
  }
]
```

Rulings (owner, 2026-11-28: fix all four completely; coordinator for
the details):

- **F1.** Compare every ignore file, never one representative per
  equivalence key: each `.gitignore` path in the worktree's fresh
  snapshot against the same exact path in the target, and each in the
  target against the worktree. Also refuse, touching nothing, when two
  distinct `.gitignore` paths in either tree share an equivalence key
  (an ambiguous group). Regression: two distinct directories whose names
  share an NFC key, one `.gitignore` unchanged and the other changed.
- **F2.** The case-insensitive key is a conservative full fold: NFC,
  then upper case, then lower case, using the Effect `String` module
  (no native string methods). It must equate `σ` and `ς`, and `ß`
  and `ss`. Test both pairs in pre-check 2, with `core.ignorecase=true`
  in the test repository's config.
- **F3.** The listing is complete or says it is not. On the files
  backend, keep today's loose-file fallback (fixed by F4). When the
  repository's ref storage is not files (`extensions.refStorage`, for
  example `reftable`), use a documented git interface that enumerates
  dangling symbolic refs if one exists and show it by test; otherwise
  the listing is marked incomplete with a reason. Status then shows the
  refs it could list and the incompleteness with its reason, and still
  exits 0. `close --finished` deletes every ref it could list and does
  not fail on incompleteness alone; its TSDoc and the READMEs say that
  dangling refs on that backend may remain and that status reports the
  listing as incomplete. Test with a reftable repository
  (`git init --ref-format=reftable`; git 2.50 supports it) holding a
  kept ref and a dangling symbolic ref.
- **F4.** Validate each loose file name as a ref name before building an
  entry; a file that is not a valid ref name is not a ref and is skipped
  (git ignores it too), never a thrown schema error. Test that a
  non-ref file with a newline in its name under the session's prefix
  aborts neither status nor `close --finished`.

## Steps and rules

- Read `AGENTS.md` first and follow it. Do not edit `AGENTS.md`,
  `CLAUDE.md`, `eslint.rules.js`, or anything under `.claude/`.
- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you changed and why.
- In new code use the Effect modules, never native array or string
  methods; named numbers; no lint-disable comments, casts or non-null
  assertions; no changes to lint configuration, check scripts,
  `package.json`, `bun.lock`, `CHANGELOG.md` or CI.
- Tests that run real git use the repository harness and its named
  timeout, as dogfood-8's do.
- Run `bun run docs` and `bun run check`. Do not commit; run no `git`
  command other than `git status` and `git diff`, except inside a
  test's own disposable repository.

## Done when

`bun run docs` and `bun run check` pass in your step and the owner's
`bun run test` passes after it, and each finding has a test that fails
without its fix. End with a handoff listing each change.
