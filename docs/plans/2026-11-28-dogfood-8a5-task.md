# Dogfood-8a5: three review findings (sixth session for dogfood-8)

## Read this first: the worktree already holds dogfood-8 to 8a4

This is the sixth session for [dogfood-8](2026-11-28-dogfood-8-task.md),
after 8a to [8a4](2026-11-28-dogfood-8a4-task.md). All their changes are
in the worktree, uncommitted; the owner's check passes (2,096 of
2,096). The rulings of every earlier task still hold, with the
coordinator's session rulings. Change only what the three findings
below ask.

Owner ruling (2026-11-28, scope of the kept-ref listing and cleanup): inside `refs/tarlatan/`, a corrupt or unusual repository state (missing objects or parents, unusual log or commit encodings, symbolic refs or links, refs tarlatan did not write) need only fail closed: refs are kept and reported (`KeptRefsRemain`, a skipped or incomplete listing in status), nothing outside `refs/tarlatan/<sessionId>/` is ever deleted, and no ignored file is lost by a restore. A finding whose only consequence in such a state is that refs remain or the listing is skipped or incomplete is filed as a follow-up, not fixed in this cycle. Findings that delete or overwrite anything outside the session's namespace, lose an ignored file, report a restore wrongly, or fail on an ordinary repository stay in scope.

## Task

The third review of dogfood-8a4, verbatim:

```json
[
  {
    "id": "F1",
    "severity": "major",
    "file": "src/runtime/snapshot-refs.ts",
    "summary": "At line 177, git log -1 still tries to read the commit's parents before printing its tree ID. If a kept ref points to a readable commit with a missing parent, the lookup fails, status loses the listing, and finished close leaves the session's refs in place. The former %(tree) lookup could report the recorded ID in this case. Add --no-walk and cover a readable commit with a missing parent."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "src/runtime/snapshot-refs.ts",
    "summary": "At line 177, --format=%T still honors the repository's i18n.logOutputEncoding. With UTF-16LE, Git encodes the hex digits with embedded NUL bytes, and decodeRevParseRevision rejects the result. This breaks both status listing and finished-close cleanup even for ordinary commits. Pass --encoding=UTF-8 and test with a repository that sets a non-ASCII-compatible log output encoding."
  },
  {
    "id": "F3",
    "severity": "minor",
    "file": "test/format/ref-listing.test.ts",
    "summary": "The malformed-tree-ID assertion at line 73 exercises decodeCommitTree, which the keeper no longer calls. The assertion can pass even if the active tree lookup accepts malformed output. Preserve the case by asserting rejection of malformed output from the recorded-tree command through the current lookup path."
  }
]
```

Rulings (coordinator): do all three. F1: the recorded-tree lookup reads
the one commit only (`--no-walk` or an equivalent that never reads a
parent), with a test of a readable commit whose parent is missing. F2:
force the output encoding (`--encoding=UTF-8` or a lookup that ignores
`i18n.logOutputEncoding`), with a test in a repository that sets it to
`UTF-16LE`. F3: assert the rejection of malformed output through the
lookup the keeper now uses, keeping the existing case.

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
