# Dogfood-8a2: three review findings (third session for dogfood-8)

## Read this first: the worktree already holds dogfood-8 and 8a

This is the third session for [dogfood-8](2026-11-28-dogfood-8-task.md),
after [dogfood-8a](2026-11-28-dogfood-8a-task.md). Both changes are in
the worktree, uncommitted; the owner's check passed after 8a's second
correction (2,039 of 2,039). The rulings of both tasks still hold, and
so do the coordinator's rulings R2 (pre-check 2's path equivalence) and
R3 (a concurrent writer to `refs/tarlatan/` is outside the threat
model; none of the findings below needs a concurrent writer). Change
only what the three findings below ask.

## Task

The third review of dogfood-8a, verbatim:

```json
[
  {
    "id": "F3A",
    "severity": "major",
    "file": "src/program/snapshot-keeper.ts:276",
    "summary": "Finished close can delete a ref outside the session through a pre-existing directory symlink. If the session's loose-ref directory points to refs/heads, Git follows it during for-each-ref and returns branch names under the session prefix. The deletion loop trusts those names, and update-ref --no-deref still follows symlinks in parent path components. R3 excludes concurrent writers, while this case needs no concurrent write. Refuse deletion through directory symlinks and test that the branch survives."
  },
  {
    "id": "F3B",
    "severity": "minor",
    "file": "src/program/snapshot-keeper.ts:215",
    "summary": "The loose fallback marks every ref omitted by for-each-ref as unresolved. A Git symbolic ref stored as a symlink can be omitted because its target is relative to the Git directory, while Git's directory scan tests the link relative to its containing directory. A direct ref lookup can still resolve it to an existing commit, but status reports no tree. Resolve omitted symlink refs before classifying them, and test one whose target is an existing commit."
  },
  {
    "id": "F3C",
    "severity": "major",
    "file": "src/program/snapshot-keeper.ts:234",
    "summary": "Git 2.43 echoes the unrecognized --show-ref-format argument and exits 0. The decoder accepts that echo as a storage format, so a files repository is treated as another backend. Status gives a false reason for incompleteness, and finished close can leave a dangling loose ref behind. Detect the unsupported option and preserve the files fallback where the backend can be established."
  }
]
```

Rulings (owner, 2026-11-28: fix all three; coordinator for the details):

- **F3A.** No ref deletion ever goes through a symbolic link. Before
  deleting, check with `lstat` every path component from
  `refs/tarlatan/` down to each ref's loose location (on the files
  backend); when any component is a symbolic link, delete nothing under
  that session's prefix and return `KeptRefsRemain` naming the refs
  (status shows them, as today). Also delete only names that lie under
  `refs/tarlatan/<sessionId>/` after normalization. Test: a session
  directory that is a symbolic link to `refs/heads`; the branch
  survives `close --finished`, the close is recorded, and the command
  reports `KeptRefsRemain`.
- **F3B.** Before classifying a ref omitted by `for-each-ref` as
  unresolved, resolve it directly (`git rev-parse --verify --quiet
  <ref>^{commit}` or an equivalent documented lookup); a ref that
  resolves to a commit is listed with its tree. Test a symbolic ref
  stored as a symbolic link (`core.preferSymlinkRefs=true`) whose
  target is an existing commit.
- **F3C.** Accept `--show-ref-format`'s output only when it is exactly
  one known storage format (`files` or `reftable`) on one line;
  anything else (an echoed argument, an unknown name) means the probe
  is unsupported, and the backend is then read from
  `extensions.refStorage` in the repository's own config (absent means
  files). Test the decoder with the echoed `--show-ref-format` and an
  unknown name, and the fallback with an injected git that echoes.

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
  timeout.
- Run `bun run docs` and `bun run check`. Do not commit; run no `git`
  command other than `git status` and `git diff`, except inside a
  test's own disposable repository.

## Done when

`bun run docs` and `bun run check` pass in your step and the owner's
`bun run test` passes after it, and each finding has a test that fails
without its fix. End with a handoff listing each change.
