# Tarlatan's own tests in the editors' sandboxes (2026-12-23)

The question was whether tarlatan's editors can run tarlatan's tests
through `tl-test`. The owner authorized both probes on 2026-12-23. The
Codex runs used `codex sandbox`, which calls no model. The Claude probe
was one launch and cost $0.14.

## Setup

A scratch clone at b14e303 with a linked worktree and its own copy of
`node_modules`, under `~/Desktop/tarlatan-runs/dogfood-50-probe/`. The
Codex profile was the output of `codexEditingConfig`, and the Claude
settings the output of `claudeTestSettings`, each for that worktree. The
clients were the pinned ones (codex-cli 0.174.0, Claude Code 2.1.331),
with Bun 1.5.0, Node 26.6.0 and git 2.50.1 from Xcode. Controls in the
Codex sandbox: the worktree and the launch's temporary directory could
be written; `AGENTS.md`, `/private/tmp` and `HOME` could not; `ps` was
refused.

## Results in Codex's sandbox

| Run | Files passing |
|---|---|
| `bun --bun vitest run` (the entry drafted on 2026-12-11) | 416 of 900 |
| `bun node_modules/vitest/vitest.mjs run` | 568 of 900 |
| the same, with `TMPDIR` in the clean git environment | 868 of 900; 13 more on a rerun of the 21 files that timed out |

1. `bun --bun` puts a `node` shim in `/private/tmp`, which the sandbox
   refuses. Bun does not report this. Vitest then runs under Node, and
   every file that needs a Bun API fails. A file that needs none passes,
   so a small trial looks fine.
2. With Vitest started by Bun directly, 326 files timed out. The cause
   is git run with `cleanGitEnvironment`
   (`src/runtime/git-environment.ts:68`), which has no `TMPDIR`. Apple's
   `/usr/bin/git` is a wrapper that caches where the real git is. In the
   sandbox it cannot use the user's temporary directory, and without
   `TMPDIR` it starts `xcodebuild` on every call: 2 to 6 seconds, against
   0.02 with `TMPDIR` set.
3. With `TMPDIR`, 19 files still did not pass:
   - 3 pin the git environment's exact contents
     (`test/runtime/git.test.ts`, `test/runtime/snapshot-git.test.ts`,
     `test/program/git-coverage-commands.test.ts`), so they fail because
     of the change itself;
   - 5 need `ps`: `test/facade/cli-await-check-timed-out.test.ts`,
     `test/program/await-production.test.ts`, and `processes.test.ts`,
     `processes-zones.test.ts` and `spawn.test.ts` in `test/runtime/`;
   - 2 start tarlatan where its temporary directory is refused:
     `version.test.ts` and `version-status.test.ts` in `test/facade/`;
   - `test/runtime/remove-tree-output.test.ts` compares Apple Python's
     exact error output, which gains a warning in the sandbox;
   - 8 failed twice, all but one by a time limit: in `test/program/`,
     `inherited-pipe.test.ts`, `review-tmpdir-environment.test.ts`,
     `snapshot-preflight-special-files.test.ts`,
     `step-cost-published.test.ts`, `task-status-costs.test.ts`,
     `task-status-reviews.test.ts` and `test-launch-kept-files.test.ts`;
     and `test/facade/cli-check-c8.test.ts` ("the holder never came").
     The machine's load average was near 40 from other work, so whether
     they pass on a quiet one is not known.

By layer, the second run passed every file in `domain`, `features`,
`lint` and `docs`, 110 of 111 in `format`, 75 of 83 in `runtime`, 33 of
57 in `facade` and 142 of 441 in `program`.

## Results in Claude's sandbox

One launch, with `TMPDIR` in the clean git environment. Through the
launcher, 3 files that include Bun's own APIs passed, and 12 git files
passed in 82 seconds. A file that needs `ps` failed as it does under
Codex. `bun run test` was refused by the permission rules, as designed.

Not tested: git without `TMPDIR` in Claude's sandbox, and the whole
suite there.

Outside a sandbox, `git --version` takes 0.02 seconds with and without
`TMPDIR`, and the wrapper writes no cache in the directory `TMPDIR`
names; it uses the user's own.

## After dogfood-50

Dogfood-50 put `TMPDIR` in the clean git environment. The whole suite of
its final tree (`9d612a29`) then ran in Codex's sandbox, started by Bun
directly: 889 of 903 files passed, and the 14 that failed are all among
the 16 listed above that do not pin the environment.

Tests run slower in the sandbox, so a busy machine can push them past
Vitest's 5 second limit. In an earlier replay, at a load average near
100, 18 files outside that list hit time limits. All 18 passed when they
were run again alone, one of them only once the machine was quieter.
