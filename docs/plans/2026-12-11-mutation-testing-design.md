# Mutation testing and the base run as commands: design note

2026-12-11. Draft for the owner; nothing here is approved or built. No
package was installed and no test was run to write it. Claims about
StrykerJS come from its documentation and public source, read tonight;
each one that needs a trial says so.

Short paths: `T37` is `docs/plans/2026-12-11-dogfood-37-task.md`, `T36`
is `docs/plans/2026-12-10-dogfood-36-task.md`, `R37` and `R36` are
`base-and-mutations.md` in `~/Desktop/tarlatan-runs/dogfood-37/` and
`dogfood-36/`. `SJ` is
`https://github.com/stryker-mutator/stryker-js/blob/master/packages`.

## Intent

Each slice ends with two checks the coordinator runs by hand through a
verifier subagent: the base run (the slice's tests against the previous
release) and a list of mutants, each with its killing test (T37:187-197,
T36:130-136). The owner asked whether a published tool can do this, and
for the base run as one command. The lessons note has no row for test
tooling (`docs/plans/2026-11-23-prior-art-lessons.md`), so none applies.

Goals: one command for each check; the assertion rule applied by code to
every kill; reports the reviewer can read. Non-goals: a mutation score
or threshold in `bun run check` or CI; mutating the whole tree.
Anti-goal: a tool that marks a mutant killed when the test only crashed.

## What is done by hand today

- The task lists mutants in prose, one per counterexample of the Tests
  table (T37:187-197). The verifier writes one patch per mutant, copies
  the worktree per mutant with `cp -cR`, runs a fixed list of test files
  with Vitest's JSON reporter and reads `failureMessages`
  (`dogfood-37/mut.sh:8-17`, `dogfood-37/summarize.py:5-13`).
- The scripts are rewritten each session. Dogfood-36 has `mut.sh`,
  `summ.py` and `mkpatches.py`; dogfood-37 has a different `mut.sh`
  (its file list differs: `dogfood-36/mut.sh:14` adds five globs) and
  `summarize.py`.
- Size: dogfood-36 ran 13 mutants over 48 files and 440 tests (R36:97);
  dogfood-37 ran 11 over 16 files and 73 tests, 25 to 44 s a run, two at
  a time (R37:29-31, R37:44). The slices added 478 and 396 lines under
  `src/` (counted from each `slice.patch`).
- The base run: an export of the release tag, every added or changed
  test file copied in, and stubs the implementer named so the tests load
  (R37:35-40; R36:7). In dogfood-36 the stub was two constants added to
  an existing module, not a missing module (R36:7).
- Labels are prose in each test file's header. Dogfood-37's headers
  labeled whole files "new behavior", which was wrong for seven tests
  that passed on the base (R37:7-17).

What dogfood-37 found, and why it was luck:

- Mutant 8 was killed by one test, and that test failed with a thrown
  `ChangePatchUnreadable`, not at an `expect` (R37:21). It was seen
  because the verifier read the message. Mutant 11 had one such failure
  hidden among four assertion kills (R37:23).
- Two tests could not fail: one was vacuous at the base and killed by
  no mutant (R37:13); the task record names a heading test that searched
  its own expected text (T37:258-262). A third, "keeps the change
  itself", passed on the base and no mutant targeted it (R37:12).
  Nothing computed "this test has never been seen failing"; a reader
  noticed.

## Decision 1: does StrykerJS fit?

Verdict: not as a replacement for the hand list, and not without a
trial. It could add operator mutants on changed lines. I recommend
building the harness of Decision 6b first and trying Stryker afterward,
if the owner still wants it.

From the documentation and source:

- Version 10.1.1 (2026-10-23), Apache-2.0, `engines.node >=22.0.0`; the
  Vitest runner's peer range is `vitest >=2.0.0` and its own tests pin
  4.1.12 (`registry.npmjs.org/@stryker-mutator/vitest-runner/latest`,
  `SJ/vitest-runner/package.json:57-62`). This project pins Vitest 5.1.0
  (`package.json:36`). Whether the runner works on 5.x needs the trial.
- Stryker's core starts workers with `child_process.fork`
  (`SJ/core/src/child-proxy/child-process-proxy.ts:76-83`) and the
  runner drives Vitest through its Node API with `maxWorkers: 1` and
  `bail: 1` (`SJ/vitest-runner/src/vitest-test-runner.ts:181,207,216`).
  The docs do not mention Bun
  (`stryker-mutator.io/docs/stryker-js/vitest-runner/`). The suite needs
  Bun: `bun run test` is `bun --bun vitest run` (`package.json:13`) and
  14 modules under `src/` import `bun:sqlite`. Whether
  `bun --bun stryker run` forks Bun workers that behave is unverified.
- The runner ignores `coverageAnalysis` and always uses per-test
  coverage; the default pool is `threads`, with `forks` selectable since
  10.1.0 (same page). The repository has no Vitest config, so tests run
  in Vitest's default pool today; the pool would change unless set.
- Blind spot, from source: the active mutant reaches a test through
  Vitest's `provide`/`inject`
  (`SJ/vitest-runner/src/vitest-test-runner.ts:276`,
  `stryker-setup.ts:32`), inside the Vitest worker only. A test that
  reaches `src/` through a child process (the `tl-test` and holder
  tests; 57 files under `test/` name `node:child_process`, `Bun.spawn`,
  `git init` or `cleanGit`) gives
  no coverage for that code and would not activate the mutant there.
  Such mutants would read "NoCoverage". The instrumented code does read
  an environment variable, `__STRYKER_ACTIVE_MUTANT__`
  (`SJ/instrumenter/src/util/syntax-helpers.ts:27-28`), which the
  command runner uses; a child process would inherit it.
- Effect v4: mutants are switched in one instrumented copy, and
  `disableTypeChecks` defaults to true
  (`stryker-mutator.io/docs/stryker-js/configuration/`). Bun does not
  type-check, so a mutant that TypeScript would refuse still runs. The
  `typescript-checker` plugin rejects those; it is a third package.
- The hand lists are not operator mutants. Dogfood-36's mutant 8 took
  three edits (R36:117); dogfood-37's mutant 7 crossed two layers and
  mutant 8 added a function (R37:173, `dogfood-37/patches/m08.patch`).
  By my reading, Stryker's operators would produce something close to
  three of dogfood-36's thirteen (5, 10, 11) and one or two of
  dogfood-37's eleven (5, perhaps 11). The list stays.

The trial (needs the owner's approval; one approval, these steps only).
All of it happens in a scratch directory outside the repository; the
repository's `package.json` and `bun.lock` are untouched.

1. `git -C ~/Desktop/tarlatan archive 5f679af | tar -x -C <scratch>/t`
   (the commit that holds dogfood-37), then `cp -cR` of `node_modules`.
2. In `<scratch>/t`: `bun add -d --exact @stryker-mutator/core@10.1.1
   @stryker-mutator/vitest-runner@10.1.1`. Record `bun pm ls --all`
   before and after and any install script (as the lint stack's intake
   did, `docs/dependency-intake.md:75-83`).
3. T1, dry run: `bun --bun stryker run --dryRunOnly` over three files:
   `test/features/earlier-changes.test.ts` (pure),
   `test/program/earlier-changes-real-trees.test.ts` (real git) and
   `test/facade/tl-test-package-argv.test.ts` (child process). Pass: the
   same counts as `bun --bun vitest run` on those files, and a probe
   shows the worker is Bun.
4. T2, one file: `mutate: ["src/features/earlier-changes.ts"]`, pool
   `forks`, the JSON reporter. Pass: it finishes; the report has
   `killedBy` and `coveredBy` for each mutant.
5. T3, the assertion rule: apply dogfood-37's mutant 8 idea by keeping
   the sandbox (`cleanTempDir: false`) and rerunning one killed mutant
   as `__STRYKER_ACTIVE_MUTANT__=<id> bun --bun vitest run <file>
   --reporter=json`. Pass: `failureMessages` names the error class.
6. T4, the child process: mutate a line reached only through `tl-test`.
   Record whether it reads NoCoverage (expected) or is tested.
7. T5, scale: `mutate` built from `git diff -U0 v0.3.6 5f679af -- src`
   (396 added lines), the 16 files of `dogfood-37/slice-tests.txt`.
   Record mutants, states and wall time. Pass: 15 minutes or less at
   concurrency 4, and fewer than one in five mutants NoCoverage.

Fail on T1 means the Vitest runner does not fit; the fallback is
Stryker's command runner around our own script (Decision 3), which
loses per-test coverage. Fail on T5 by time means decline.

## Decision 2: scoping to a slice

- Lines: Stryker's `mutate` takes `file:startLine-endLine` entries, not
  combinable with a glob in the same entry (configuration page). Build
  the entries from the hunks of `git diff -U0 <tag> -- src`. Incremental
  mode does not do this: it reuses stored results and "will not detect
  any changes you've made in files other than mutated files and test
  files" (`stryker-mutator.io/docs/stryker-js/incremental/`). Leave it
  off; each run starts fresh.
- Tests: a fixed list, as today (`slice-tests.txt`): the test files the
  slice adds or changes, plus files the task names. The runner's
  `related` option follows static imports and would pull in every test
  that imports a changed Program module; turn it off and give Stryker a
  Vitest config whose `include` is the list. For hand mutants the list
  is passed on the command line, as `mut.sh:15` does.
- Run time, hand mutants: one run of the list per mutant, 25 to 44 s in
  dogfood-37 (R37:29); 11 to 13 mutants at two at a time is 4 to 6
  minutes. Target: under 10 minutes for 15 mutants. For Stryker the
  target is T5's 15 minutes; the count of mutants is unknown until T5.

## Decision 3: the assertion-kill rule

Rule: a mutant is killed only when at least one test fails at an
assertion. In Vitest's JSON (Jest's format, `vitest.dev/guide/reporters`)
that is an entry of `assertionResults` with `status` not `passed` whose
`failureMessages[0]` begins `AssertionError`. Tonight's reports show
both shapes: `dogfood-37/mutres/m01.json` begins `AssertionError:
expected ...`; `m08.json` begins `ChangePatchUnreadable:`.

Stryker's report cannot give this. The runner keeps only
`errors[0].message` (`SJ/vitest-runner/src/vitest-helpers.ts:53-54`),
without the error's name, and the schema's `statusReason` is that
message. For mutant 8 the message is empty. So with Stryker the rule
needs one of: the rerun of T3 for each killed mutant; or the command
runner, with `commandRunner.command` set to our script, which runs the
list under Bun, applies the rule and exits non-zero only on an assertion
failure. The second also passes the mutant to child processes, and
costs a full run of the list per mutant.

Verdicts the harness prints, one row per mutant:

| Verdict | Meaning |
|---|---|
| KILLED | at least one assertion failure; the killing tests are listed |
| NOT AT AN ASSERTION | failures, none an `AssertionError`; a finding |
| SURVIVED | every test passed; a finding |
| WRONG TEST | the test the mutant names did not fail at an assertion |
| INVALID | the patch did not apply, or a test file failed to load |

A run stops before any mutant if the unmutated list is not green
(`mutres/pristine.json` today, R37:44). The report ends with the tests
of the list that no mutant and no base run made fail: "never seen
failing". That list would have named the two tests above.

Blind spots: an `AssertionError` raised by a helper for a reason
unrelated to the fact still counts; a timeout whose message Vitest
words differently in a later version would need the fixture updated;
equivalent mutants survive by definition and need a reader.

## Decision 4: the base run as one command

    bun run base-run -- --tag v0.3.6 --manifest <file> --out <run dir>

1. `git archive <tag>` into `<out>/base`; `node_modules` cloned in with
   `cp -cR`. No git metadata in the copy, as today (`mut.sh:9`).
2. Overlay: every file under `test/` that differs from the tag in the
   reviewed worktree, test files, helpers and fixtures alike (R37:35).
3. Stubs: listed by the implementer in the manifest, as file contents or
   a patch against the tag. I recommend against generating them. A stub
   chooses return values (`earlierChangesOf` returning `[]`,
   `comparedChangeOf` returning the change with no paths, R37:37-38),
   and that choice decides which tests pass vacuously; dogfood-36's stub
   edited an existing module (R36:7), which no generator from exports
   would produce. The command reports the diff of `src/` against the tag
   so the reviewer sees that the stubs are all that changed.
4. Run the list with the JSON reporter; no `--bail`.
5. Expectations: the manifest lists the tests expected to fail (file and
   full title) and the files expected not to load. Every other test in
   the list is a guard and must pass. This replaces the per-file header
   label, which was wrong seven times (R37:17).
6. Report: one row per test with label, result, the first line of the
   failure and a verdict: agrees, DISAGREES (a guard failed, or a new
   test passed), or NOT AT AN ASSERTION. Exit non-zero on any row that
   does not agree. A new test that passes on the base is not always
   wrong (R37:9-15); the coordinator rules on each, and the ruling goes
   in the record.

## Decision 5: who sees what

- Implementer: the brief asks for the manifest (stubs, expected-fail
  tests) with the handoff, in place of "labeled new behavior or
  regression guard, with whether it needs the base stub" in prose
  (T37:207-208). The implementer still runs neither command
  (T37:119-126).
- Coordinator: writes the mutant patches from the task's list (each
  patch starts with a line naming the mutant and the test expected to
  kill it), runs both commands, and logs the two reports. Reruns after a
  correction are the same two commands (dogfood-37 reran both by hand:
  `base-run2.json`, `mutres/m08b.json`).
- Reviewer: the brief points to the two reports. Findings rows (NOT AT
  AN ASSERTION, SURVIVED, DISAGREES, never seen failing) are quoted in
  the brief so the gate does not depend on reading a long table.
- The record: the task's execution record keeps one line per run with
  the report path, as now (T37:264-268).
- Stays manual: choosing the mutants; writing each patch; judging an
  equivalent mutant; ruling on a new test that passes at the base;
  writing stubs.

## Decision 6: alternatives

a. A small in-repo mutator. Published basis: mutation operators and
   the coupling hypothesis (DeMillo, Lipton and Sayward, "Hints on Test
   Data Selection", IEEE Computer, 1978), and mutating only the changed
   lines of a diff at review time (Petrovic and Ivankovic, "State of
   Mutation Testing at Google", ICSE-SEIP 2018). Both are cited from
   memory and were not reread tonight. An operator set over the
   TypeScript syntax tree would still be ours to choose and maintain;
   I do not recommend it while Stryker is untried.
b. Hand lists with a better harness (recommended first). Two commands,
   `base-run` above and

       bun run mutants -- --patches <dir> --tests <list> --out <run dir>

   which does what `mut.sh` and `summarize.py` do, with the verdicts of
   Decision 3. A small local module is option 3 in the intake's order of
   preference, ahead of a new dependency
   (`~/.claude/skills/dependency-intake/SKILL.md:19-28`). The classifier
   is a pure function with tests whose fixtures are tonight's reports:
   `m08.json` must read NOT AT AN ASSERTION, `m11.json` KILLED with one
   non-assertion failure noted, `pristine.json` green (gate-integrity's
   must-fail cases).
c. Stryker later, through whichever runner the trial supports, feeding
   the same report.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Mutant in an isolated copy | test-first, `SKILL.md:61-74` | faithful |
| Failure matches the symptom | gate-integrity, `SKILL.md:178-179` | faithful |
| Base run on the last release | practice, R36:7, R37:35 | faithful |
| Assertion kill | verifier, `summarize.py:11` | adapted |
| Changed lines only | Petrovic, Ivankovic 2018 | adapted |
| Operator mutants | StrykerJS | faithful if adopted |
| "Never seen failing" list | none found | invented |
| Manifest of expected failures | none found | invented |

The assertion rule is adapted in that code tests the prefix a reader
used to judge. The 2018 paper is cited from memory. The two invented
rows are a report that gates nothing and a file format with no
algorithm; neither decides a verdict.

## Dependency intake: draft entry (not adopted)

- Why: operator mutants on a slice's changed lines, beyond the hand
  list. The standard library and current dependencies have no mutator.
- Alternatives considered: the hand list with the harness (6b); an
  in-repo mutator (6a, invented operators); `stryker-mutator-bun-runner`
  (a third-party runner for `bun test`, which `@effect/vitest` does not
  support, `docs/dependency-intake.md:44`).
- Footprint: dev-only. `@stryker-mutator/core` 10.1.1 has 26 direct
  dependencies, the Vitest runner four; the transitive count is
  unmeasured until the trial. It needs Node 22 or later beside Bun; CI
  pins only Bun (`docs/dependency-intake.md:296`).
- Fit: run as a command, never imported; one config file and a
  generated `mutate` list.
- Release cycle: stryker-mutator organization; 9.6.1 in April, 10.0.0
  in August and 10.1.1 in October 2026 (npm registry). A major changes
  options, so each upgrade is a review.
- Security and supply chain: no install scripts in the three manifests
  read; it copies the tree to `.stryker-tmp` and runs the tests there.
- License: Apache-2.0, compatible, as TypeScript's and TypeDoc's are.
- Pinning: exact 10.1.1 for both packages, if adopted.

## Savings, from the two run directories

- Wall time of the verifier: 16 minutes in dogfood-36 (`status-before`
  21:31 to the report 21:47) and 17 in dogfood-37 (17:53 to 18:10), plus
  a rerun at 18:26 after corrections (file times). With the commands the
  runs themselves take about 1 minute (base) and 4 to 10 (mutants), and
  no script is written.
- What an agent stops writing each session: `mut.sh`, a summary script,
  a patch generator and two Markdown tables (about 120 and 175 lines).
  The patches remain. I cannot measure tokens from the directories; a
  fair guess is most of one verifier subagent per session and per rerun.
- The larger gain is that the two findings above no longer depend on
  the list or on a reader.

## Slices, in order

1. The classifier and `bun run mutants`, with fixtures from dogfood-37.
2. `bun run base-run` and the manifest; the implementer's brief asks
   for it. Check: it reproduces R37's seven disagreements on `v0.3.6`.
3. The Stryker trial, if approved; then an intake decision.

## Open questions for the owner

1. Build 6b first and defer Stryker? Recommendation: yes.
2. Approve the trial as written (a network install in scratch only)?
   Recommendation: after slice 2, not before.
3. Language of the harness: TypeScript on Bun under `tools/mutation/`
   with tests under `test/`, or Python like `tools/prose/`?
   Recommendation: TypeScript, so the limits and lint apply
   (`AGENTS.md:99-103`).
4. Where the manifest lives. Recommendation: beside the task,
   `docs/plans/<date>-<slice>-base.json`, written by the implementer.
5. Is NOT AT AN ASSERTION always a finding, or only when it is the sole
   kill? Recommendation: always listed; a gate finding only when sole,
   as R37:21-23 treated mutants 8 and 11.
6. Do the commands belong in tarlatan's product (`tl`) for targets?
   Recommendation: no; repository tooling only for now.
7. Should a run with a finding fail `tl check`? Recommendation: no gate
   yet; reports only until two sessions have used them.
