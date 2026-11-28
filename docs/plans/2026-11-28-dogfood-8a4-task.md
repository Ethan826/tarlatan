# Dogfood-8a4: five review findings (fifth session for dogfood-8)

## Read this first: the worktree already holds dogfood-8 to 8a3

This is the fifth session for [dogfood-8](2026-11-28-dogfood-8-task.md),
after [8a](2026-11-28-dogfood-8a-task.md),
[8a2](2026-11-28-dogfood-8a2-task.md) and
[8a3](2026-11-28-dogfood-8a3-task.md). All four changes are in the
worktree, uncommitted; the owner's check passes (2,083 of 2,083). 8a3's
only correction hit the client's usage limit and changed nothing. The
rulings of all four tasks still hold, with the coordinator's session
rulings. Change only what the five findings below ask.

## Task

The first review of dogfood-8a3, verbatim:

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "src/program/snapshot-keeper.ts",
    "summary": "At lines 294–298 the listing discards the object ID of a broken direct ref, and line 629 deletes it by name alone. Dogfood-8a3 ruling 1 requires the exact name and listed object ID. The existing exception for a dangling symbolic ref does not cover a direct ref with a known ID. Retain that ID through UnresolvedRef classification, pass it as the expected old value for direct refs, and assert that the deletion uses it."
  },
  {
    "id": "F2",
    "severity": "minor",
    "file": "src/program/snapshot-keeper.ts",
    "summary": "At lines 323–327, rev-parse <oid>^{tree} requires the tree object itself to exist. The prior %(tree) format reported the ID recorded in a readable commit even when the tree object was missing. Status therefore loses that ID for an existing commit, which falls outside the task's change for refs whose own object is missing. Preserve the commit's recorded tree ID and cover this case."
  },
  {
    "id": "F3",
    "severity": "minor",
    "file": "test/format/ref-listing.test.ts",
    "summary": "Lines 22 and 32 rename two existing tests, and the second replaces the tree-or-blob case with a different scenario. The brief permits changing the F5B premise and explicitly prohibits renaming or weakening other existing tests. Preserve the existing cases and their assertions at the layer that now owns tree resolution, and add the missing-object case separately."
  },
  {
    "id": "F4",
    "severity": "minor",
    "file": "test/format/ref-listing.test.ts",
    "summary": "The new fixture at line 33 uses native String.repeat and a bare length despite the task's explicit Effect-module and named-number requirements for new code. Use the Effect string helper with a named length, or use a full object ID literal."
  },
  {
    "id": "F5",
    "severity": "minor",
    "file": "src/runtime/README.md",
    "summary": "Line 41 still says for-each-ref returns the tree, and snapshot-keeper.ts lines 384–388 still say the files iterator skips refs whose objects are missing. Both descriptions conflict with the Git 2.50 behavior established in the brief. Update them to describe the name-and-ID listing and the separate object lookup."
  }
]
```

Rulings (coordinator): do all five. F1: carry the listed object id of
a direct ref whose object is missing through `UnresolvedRef` and delete
it with that id as the expected old value; a dangling symbolic ref,
which has no id, keeps today's deletion. F2: read the tree id recorded
in the commit without requiring the tree object (for example
`git log -1 --format=%T <commit>` or the commit's own `tree` line),
and test a commit whose tree object is missing. F3: restore the two
renamed tests' names and cases where the tree is now resolved, and add
the missing-object case as a new test. F4: no native string methods
and no bare numbers in the fixture. F5: update both stale
descriptions.

## Steps and rules

- Read `AGENTS.md` first and follow it. Do not edit `AGENTS.md`,
  `CLAUDE.md`, `eslint.rules.js`, or anything under `.claude/`.
- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you changed and why.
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
