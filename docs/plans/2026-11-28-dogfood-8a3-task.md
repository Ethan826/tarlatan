# Dogfood-8a3: a ref whose object is missing (fourth session for dogfood-8)

## Read this first: the worktree already holds dogfood-8, 8a and 8a2

This is the fourth session for [dogfood-8](2026-11-28-dogfood-8-task.md),
after [8a](2026-11-28-dogfood-8a-task.md) and
[8a2](2026-11-28-dogfood-8a2-task.md). All three changes are in the
worktree, uncommitted. The rulings of those tasks still hold, with the
coordinator's session rulings of 8a2: exact-name lookups (F4B); a
deletion refused unless the ref root, `refs` and `logs` paths are free of
symbolic links (F4A, F5D); and `commondir` accepted only as an absolute
path equal to the recorded common directory or as exactly `../..` that
leads from the recorded gitDir to it, with no symbolic link on the way
(R2 as amended; the existing exception for `../..` is correct). Change
only what this task asks.

## Task

The owner's check after 8a2's second correction failed one test,
2,076 of 2,077 passing:

`test/program/snapshot-keeper.test.ts` "lists a ref whose object is
missing as unresolved beside a kept ref, and removes both (review F5B)":
the assertion at line 565 expects `refsUnder` (for-each-ref of names)
to omit the broken ref, and git 2.50 lists it.

What git 2.50.1 does, observed by the coordinator in a scratch
repository with a loose ref `refs/tarlatan/s/op/end` holding an object
id that does not exist beside a healthy `refs/tarlatan/s/open`:

- `for-each-ref --format='%(refname)'` and
  `--format='%(refname) %(objectname)'` list both refs and exit 0;
- `--format='%(refname) %(objectname) %(tree)'` and any format with a
  field that needs the object (`%(objecttype)`) print
  `fatal: missing object 1111... for refs/tarlatan/s/op/end` and exit
  128: the whole listing fails;
- `show-ref --verify --quiet <ref>` exits 128 (`bad ref`).

So a single ref with a missing object makes the keeper's listing fail
when it asks for the tree in the same `for-each-ref`, unless the code
already avoids that. Rulings (coordinator):

1. The listing asks `for-each-ref` only for fields that do not need the
   object (the name and the object id), then resolves each ref's tree on
   its own with a lookup that reports a missing object as a value, not a
   failure of the listing (for example `git cat-file -t <oid>` or
   `rev-parse --verify --quiet <oid>^{tree}`, with their exit codes
   decoded). A ref whose object is missing is an `UnresolvedRef`; the
   listing continues, status lists the healthy refs beside it, and
   `close --finished` deletes both (deleting by the exact name with the
   listed object id, as today).
2. Fix the test's premise: assert what git does (the name listing shows
   both refs), and keep every other assertion of the test. Add a test
   that the full listing (status and `close --finished`) does not fail
   on such a ref when it sits beside a healthy one, and a decoder or
   unit test for the per-ref lookup's missing-object case.

## Steps and rules

- Read `AGENTS.md` first and follow it. Do not edit `AGENTS.md`,
  `CLAUDE.md`, `eslint.rules.js`, or anything under `.claude/`.
- Do not delete, skip, rename or loosen any existing test or assertion
  other than the one premise above; list in the handoff each existing
  test you changed and why.
- In new code use the Effect modules, never native array or string
  methods; named numbers; no lint-disable comments, casts or non-null
  assertions; no changes to lint configuration, check scripts,
  `package.json`, `bun.lock`, `CHANGELOG.md` or CI.
- Run `bun run docs` and `bun run check`. Do not commit; run no `git`
  command other than `git status` and `git diff`, except inside a
  test's own disposable repository.

## Done when

`bun run docs` and `bun run check` pass in your step and the owner's
`bun run test` passes after it. End with a handoff listing each change.
