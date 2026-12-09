I request changes before dispatch. The task needs a defined scratch fallback, explicit cleanup behavior on failure, and permission to update the existing assertions that the new behavior necessarily changes.

## 1. Can the implementer carry it out?

**F1. The implementation inputs are in the worktree.** The implementer can write the code and fake-client tests from the in-tree design and probe record. The original probe scripts are outside the worktree and belong to the coordinator’s evidence. Name `fe5c0d1` as the test base and distinguish it from the reviewed dispatch revision, `a720c4d`. Carry forward the prerequisite check for writable source, test, docs and `site/` paths, usable temporary directories, readable Git metadata, and the specified tools and dependencies. The coordinator runs the full suite, base and mutation runs, and the README humanizer. The owner authorizes landing, release, or any additional live run. [Dogfood-33 ruling 7](docs/plans/2026-12-09-dogfood-33-task.md:91) · [Dogfood-32 ruling 5](docs/plans/2026-12-09-dogfood-32-task.md:121) · [Probe record](research/live/reviewer-tmpdir-probe-2026-12-09.md:3) · [AGENTS.md](AGENTS.md:29)

The worktree was clean at the stated revision. Git returned its results despite an `xcrun` temporary-cache warning. This review made no changes and ran no build or test suite.

## 2. Is the task faithful to the cited documents?

**F2. The editor has no system-temp fallback.** Production derives its scratch root from `HOME`. The editor’s preparation refuses an absent root, and its removal helper expects a prepared `removed/` directory under that root. Ruling 2 needs to specify what the review does when no root is available, including how any fallback supports the same removal behavior. [Dogfood-33 ruling 2](docs/plans/2026-12-09-dogfood-33-task.md:68) · [Production scratch root](src/program/production-reads.ts:37) · [Scratch preparation](src/program/test-scratch.ts:52) · [Scratch removal](src/program/test-scratch-removal.ts:40)

**F3. Specify what “checked as the editing profile checks its own” requires.** The editor rejects overlap in both directions. A temporary grant that contains a protected directory is also unsafe. Task review currently passes only the worktree path out of its admission check, even though the full recorded Git identity is available there. Require that identity for both commands. Define the preflight order too. The current scratch helper can create the root and `removed/` before a later profile check rejects the location. The macOS aliases documented in the containment helper also make the distinction between text and filesystem identity consequential. [Editing profile checks](src/format/codex-editing-config.ts:61) · [Task review admission](src/program/task-review-checks.ts:56) · [Scratch preparation](src/program/test-scratch.ts:59) · [Path identity](src/domain/path-containment.ts:12)

**F4. The lifecycle promise is stronger than the editor pattern.** The session attempt calls `afterSettled` only after recording intent, running the client, and settling all succeed as Effects. A client start failure or post-exit recording failure can bypass that hook. Task review has its own launch and recording path. Specify which error and interruption paths clean up, when the process is known to have stopped using scratch, and what each command records when scratch creation fails. Also account for a failure after `mkdtemp` succeeds but before `chmod` or `lstat` completes. [Session attempt](src/program/attempt.ts:149) · [Task review launch](src/program/task-review-launch.ts:38) · [Client exit contract](src/runtime/client-launch.ts:57) · [Temporary directory creation](src/runtime/test-launch-files.ts:122)

**F5. The task-review brief needs an explicit scratch scope.** It currently says to read only the worktree and includes, then says “Change nothing.” Revise that passage to permit creating and reading temporary files under `$TMPDIR` while preserving the worktree and include restrictions. Specify what the reviewer does if a write under `$TMPDIR` is unexpectedly refused. Preserve read routing and the incomplete marker. [Task-review scope](src/format/task-review-brief.ts:164) · [Shared denial rule](src/format/denials.ts:30) · [Dogfood-33 ruling 5](docs/plans/2026-12-09-dogfood-33-task.md:83)

**F6. Record the limits of the probe evidence.** P2 supports the chosen mechanism and the recorded containment checks. It used the profile name `tlr` and the verified model. The record does not report an attempted network connection, the configured Go cache variables reaching a tool, or successful production `--output-last-message` and rollout collection. Bound the evidence claim accordingly, and cite the prior-art lesson on re-vetting profile changes. [P2 and results](research/live/reviewer-tmpdir-probe-2026-12-09.md:3) · [Production task-review output](src/program/task-review-record.ts:61) · [Prior-art requirement](AGENTS.md:165) · [Pinned-versions lesson](docs/plans/2026-11-23-prior-art-lessons.md:53)

## 3. Do the counterexamples distinguish weaker implementations?

**F7. Strengthen the test table and name the assertion that kills each mutation.** [Test table](docs/plans/2026-12-09-dogfood-33-task.md:99) · [Mutation list](docs/plans/2026-12-09-dogfood-33-task.md:121)

| Fact | Nearest weaker variant to test |
|---|---|
| Argv and refusal | The two proposed mutants distinguish gross profile errors. Compare both captured production argvs to independent expected bytes, with the exact insertion point specified. Exercise malformed paths, case-folded overlap with each protected area in both directions, and a valid sibling with a shared path prefix. Assert zero reviewer starts on refusal. |
| Scratch and environment | Two launches must yield distinct paths, including when the first path has already been cleaned up. Check both prefixes, mode, exact values and overrides for all five variables, and two distinct configured cache paths. Drive the list through production config wiring. Exercise absent root, failed creation, client start failure, and failure after exit. Check the removal warning and the directory’s actual location, including under `removed/`. |
| Decoding | The proposed cases catch permissive decoding and some reserved names. Add mixed case, bad first and later characters, non-string elements, a non-array value, valid names at both length boundaries, every reserved name, and a duplicate at a later index. |
| Briefs | The proposed mutants distinguish Claude drift and duplicate instructions. Compare the rendered Codex briefs with their full expected text and preserve the marker, read routing, and section placement. |
| Claude | A profile mutation covers argv. A Claude launch with a configured cache list and a scratch root that would fail Codex preparation catches environment leakage and a wrongly shared preparation step. The input-domain wording should make clear that task review is Codex-only. |
| Guard | “A regression elsewhere” names no specific counterexample. Preserve the existing assertion intent by diff and run the guards at the base. Add an explicit check that changing only the cache list preserves the target binding bytes, plus a check that review leaves the shared `config.toml` untouched. |

## 4. Which existing tests and gates need to be listed?

**F8. Ruling 8 needs to cover more than argv and brief goldens.** Exact environment assertions must account for scratch variables while retaining the old filtering checks. The denial-rule test asserts an exact shared import and shared text, so update it to require centrally defined rules with Codex briefs sharing the new variant and Claude keeping its original bytes. The decoded-config equality assertion needs the empty default. List the argv call-site fixtures and provide explicit scratch roots for harnesses where needed. [Environment assertions](test/program/review-environment-launch.test.ts:67) · [Test-command review environment](test/program/test-launch-review-commands.test.ts:59) · [Shared-denial assertions](test/format/denials.test.ts:147) · [Config equality](test/format/tarlatan-config.test.ts:35) · [Assisted-cycle argv fixture](test/program/assisted-cycle-fixtures.ts:54) · [Harness scratch defaults](test/program/session-harness-git.ts:147)

**F9. Call out the size and layer gates.** `task-review.ts` is already at 250 lines, and the config decoder, review brief and profiles modules are close. Allow focused extractions. If Format renders the inline TOML, Program can pass the rendered arguments into the Domain argv builder. A Domain import of the Format renderer or its `ProfilePathUnsafe` class would fail the layer gate. [Limits rule](eslint.limits.rules.js:55) · [Layer gate](eslint.rules.js:170) · [Current error import](src/format/codex-editing-config.ts:30) · [Task review module](src/program/task-review.ts:241)

## 5. What needs the owner’s decision?

Resolve the absent-root behavior in **F2** and the user-visible treatment of a scratch creation failure in **F4**, including whether session admission or a waiver is consumed. The existing `next` ruling already presumes preparation and admission, so document where the new failures fall under that ruling. [Session admission order](src/program/attempt.ts:149) · [Dogfood-28 presumed set](docs/plans/2026-12-08-dogfood-28-task.md:121)

**F10. Confirm the boundary between configured cache variables and client isolation.** The exact reserved-name list allows names under `GIT_`, `CODEX_`, and `OPENAI_`. Those prefixes are deliberately filtered from the reviewer’s inherited environment, and an overlay can add them back as configured values. Confirm whether explicit configuration may set those names. Any change to the settled validation rule belongs to the owner. [Reserved names](docs/plans/2026-12-09-dogfood-33-task.md:76) · [Reviewer environment policy](src/features/client-environment.ts:26)

```json
[
  {
    "id": "F1",
    "severity": "minor",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "Name the landed dogfood-32 base fe5c0d1 and make the inherited sandbox prerequisites and coordinator verification explicit."
  },
  {
    "id": "F2",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "The editor refuses an absent scratch root. Define the reviewer fallback or refusal and how removal works on that path."
  },
  {
    "id": "F3",
    "severity": "major",
    "file": "src/program/task-review-checks.ts",
    "summary": "Require both review commands to use the full Git identity and reject overlap in both directions. Specify alias handling and when preflight runs relative to scratch creation."
  },
  {
    "id": "F4",
    "severity": "major",
    "file": "src/program/attempt.ts",
    "summary": "The editor's cleanup hook is reached only after the normal successful Effect path. Define cleanup, process lifetime and durable state on partial creation, failed start, recording failure and interruption."
  },
  {
    "id": "F5",
    "severity": "major",
    "file": "src/format/task-review-brief.ts",
    "summary": "The task review's read scope and Change nothing sentence conflict with using scratch. State the scratch scope and the action on an unexpected denial inside it."
  },
  {
    "id": "F6",
    "severity": "minor",
    "file": "research/live/reviewer-tmpdir-probe-2026-12-09.md",
    "summary": "Scope the E1 and E2 claim to the mechanism and conditions actually recorded, and cite the prior-art lesson on profile re-vetting."
  },
  {
    "id": "F7",
    "severity": "major",
    "file": "docs/plans/2026-12-09-dogfood-33-task.md",
    "summary": "Strengthen the test table with path, decoder and lifecycle edges, production config wiring, independent argv expectations, Claude isolation, and byte guards for the target binding and shared config."
  },
  {
    "id": "F8",
    "severity": "major",
    "file": "test/format/denials.test.ts",
    "summary": "Ruling 8 omits existing exact environment and config assertions, argv fixtures, scratch harness defaults, and the shared denial-rule source assertion that the feature requires updating."
  },
  {
    "id": "F9",
    "severity": "minor",
    "file": "eslint.limits.rules.js",
    "summary": "Allow focused extractions for modules at the size cap and keep Format rendering and its failure type out of Domain imports."
  },
  {
    "id": "F10",
    "severity": "major",
    "file": "src/features/client-environment.ts",
    "summary": "The configured list can add names in prefixes stripped from the inherited reviewer environment. Confirm whether explicit configuration may set those names before changing or applying the rule."
  }
]
```