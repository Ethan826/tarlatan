# dogfood-58: upgrade Effect, type-check with TypeScript 7, and refuse old evidence

Status: revised after one Codex task review, 2026-12-31 ("Task review"
below). The owner has not approved the session.

This is Q19 in `docs/backlog.md`. The owner added the third part on
2026-12-31, after a second reader of dogfood-57 found evidence that was
older than the final tree.

Invented procedures: one, in ruling 7. Its review is under "Ruling 7: claims
and limits".

## The problem

- Effect 4.2.1, which tarlatan pins, can run one item of a concurrent
  `Effect.forEach` twice when the limit is lower than the number of items.
  On 2026-12-31 the coordinator ran the durable-effect project's script
  against three versions. The script showed the fault on 4.2.1, and not on
  4.2.2 or 4.2.3. No code in `src/` sets such a limit today.
- The type check takes about 10 seconds with TypeScript 6.0.3 and about 2
  with 7.1.2, one run each on the coordinator's Mac. ESLint and TypeDoc need
  version 6 as a library, so both versions must be installed.
- Effect's issue 12620: the type checker can miss an unhandled error in a
  call of `Effect.catchTag`, `catchTags`, `catchIf`, or `catchFilter`. It
  does so when the effect is the first argument and the result has a
  declared type. The coordinator reproduced it on 4.2.1 and on 4.2.3. Three
  calls in `src/` have that form. In a scratch copy the coordinator changed
  them to `effect.pipe(Effect.catchTag(...))`, and the type check found no
  hidden error. A small example with one unhandled error shows that the form
  with `pipe` is safe. Both compilers report the error there, and neither
  reports it in the other form (effect 4.2.3).
- In dogfood-57 the coordinator recorded a failed GitHub check as passed, and
  closed the session with mutant runs from before the last correction. A
  second reader found the old runs, and a rerun gave the same results. The
  script that now records a check, `~/Desktop/tarlatan-runs/record-check.sh`,
  is outside the repository, has no tests, and has one worktree's path in it.

## What the coordinator tried

In a scratch copy of `441ae98` the coordinator installed `effect` and
`@effect/vitest` 4.2.3, and TypeScript 7.1.2 beside 6.0.3.

- The lockfile changed only in those packages and the platform packages of
  TypeScript 7. None of them declares an install script.
- The `@stability` and `@since` tags in `effect/workflow` and
  `effect/cluster` did not change, and neither did the set of modules.
- Both compilers reported no errors, and version 7 reported an error that
  the coordinator planted.
- GitHub ran the full checks on that tree, `a099ec6f`, and all eight jobs
  passed (run 53055361364).

## Input domain

- The upgrade: the pins in `package.json`, and the APIs of Effect that
  `src/` and `test/` use. No other package changes its version.
- The evidence script: a file that the coordinator writes for one session,
  and the output files of `ci-check.sh` and `ci_mutants.py`. The script
  refuses any file that does not have the expected form.

## Rulings

The owner made rulings 1 and 6. The coordinator made the others on
2026-12-31. The task reviewer may question the coordinator's rulings. The
implementer treats all the rulings, the owner's and the coordinator's, as
final.

1. (Owner, 2026-12-29.) `bun run check` type-checks with TypeScript 7.
   TypeScript 6 stays installed for the tools that load the compiler as a
   library.
2. The coordinator changes `package.json`, `bun.lock`, and the
   `effectVersion` in `docs/stability-watch.json` after the implementation,
   and logs that change with `tl change` before the first review. The
   implementer has no network and cannot install packages. Until then the
   worktree has Effect 4.2.1 and TypeScript 6. All code and tests of the
   implementer must pass on both sets of versions.
3. TypeScript 7 is installed as `@typescript/native`, an alias of
   `npm:typescript@7.1.2`. The script `check` starts its compiler by path,
   `node_modules/@typescript/native/bin/tsc`. Both packages have a command
   named `tsc`, and only one of them can be in `node_modules/.bin`. Snoot
   instead installs ESLint and TypeScript 6 in a folder of their own. That
   arrangement does not fit here. Seven test files import `typescript` from
   the root, and so do TypeDoc and the vendored lint rules.
4. Effect goes to 4.2.3 and not to 4.2.2. 4.2.3 came out on 2026-12-30, one
   day before this task. The notes of 4.2.3 list a fix to `Effect.catchTag`,
   which `src/` uses. The full checks on the trial tree are the evidence
   that the newer version works here.
5. Change the three calls named under "The problem" to the form with
   `pipe`: two in `src/program/worktree-reading.ts` and one in
   `src/program/check-export.ts`. Behavior stays the same. Leave the other
   calls, whose results have no declared type. Do not add a lint rule: the
   Effect issue is open, and a fix there would remove the need.
6. (Owner, 2026-12-31.) One script records a hosted check. The same script
   refuses the gate review that `tl next` says is owed, and the close, when
   evidence is old. Ruling 7 gives its form.
7. The script is `tools/coordinator/evidence.py`, in Python like its
   neighbors. The coordinator invented its procedure; "Ruling 7: claims and
   limits" says what was checked. It has three commands:

   ```
   evidence.py record --tl <tl> <evidence.json>
   evidence.py review --tl <tl> <evidence.json>
   evidence.py close --tl <tl> <evidence.json>
   ```

   `<tl>` is the path of the target's wrapper. The script runs only that
   wrapper. It does not run git and does not look at the worktree, because
   `tl check waive`, `tl review`, and `tl session close --finished` already
   refuse a worktree that differs from the session's current tree (`Drift`).

   `<evidence.json>` is a JSON object with exactly two keys. `check` is the
   path of an output of `ci-check.sh`. `required` is a list of objects, and
   it may be empty. Each object has exactly these keys:

   - `name`, a string of at least one character, unique in the list;
   - `output`, the path of an output of `ci_mutants.py`;
   - `lines`, a list of at least one string, each of at least one character.

   The script reads an output as bytes. A line ends at a line feed and
   nowhere else, and bytes that are not UTF-8 do not stop the script. An
   output is usable when it meets these three conditions:

   - Exactly one line starts with `tree `. It has the full id of the current
     tree and the form that its script prints. The line of `ci-check.sh`
     ends with `workflow check-parallel.yml` or `workflow check.yml`, and the
     line of `ci_mutants.py` has no workflow. The script can therefore tell a
     run of the mutants from a run of the full checks.
   - Exactly one line starts with `run `. It is `run
     https://github.com/<owner>/<repository>/actions/runs/<digits>`.
   - Exactly one line starts with `RESULT `. It is `RESULT completed` and one
     more word of lowercase letters and underscores, such as `failure` or
     `timed_out`. A run that has not finished, or was not found, is not
     usable.

   The current tree is the value of `report.state.session.currentTree` in the
   JSON of `<tl> status`, a tagged option. The option can have the key `_id`
   beside `_tag` and `value`.

   - `record` needs a usable output in `check`. It runs `<tl> check waive
     --note <note>`. The script writes the note from the three lines. The
     note says that the full checks passed only for `RESULT completed
     success`. For any other word it says that they did not pass, and quotes
     the line. The coordinator can therefore record a failed run, as
     `docs/coordinating.md` allows, and cannot record it as passed.
     When `check waive` exits 0, `record` reads the tree that it printed. If
     that is not the tree of the note, or `record` cannot read it, `record`
     says that the waiver is in the log and what is wrong with it, and exits
     1. When `check waive` exits with another status, `record` passes on the
     message and the status.
   - `review` reads `gateOwed` in the JSON of `<tl> next --json`. If no gate
     review is owed, it runs `<tl> review --waive --attest`, and opens no
     output. If one is owed, it first checks all the evidence, as the next
     paragraph says.
   - `close` checks all the evidence and then runs `<tl> session close
     --finished --attest`. The owner's OK for a close is still necessary.

   The check of all the evidence passes when the output in `check` is usable
   and has the line `RESULT completed success`, and when the output of every
   entry of `required` is usable and has each of its `lines` exactly once, as
   a whole line. When something fails, the script lists every failure, and
   starts neither the review nor the close. An entry of `required` may list
   `RESULT completed failure` among its `lines`. That is for a run of mutants
   that must fail.

   Each command first checks the form of the whole JSON file. It refuses a
   wrong type, a key that is missing, unknown, or given twice, and a
   repeated name. It also refuses when `status` or `next` fails, when their
   output is not JSON or lacks the value it needs, and when no session is
   open. A `gateOwed` that the script cannot read is a refusal, and never
   means that no gate review is owed.

   When the script refuses, it writes the reason to stderr and exits 1, and
   it has run no command of `<tl>` that writes to the log. Otherwise it exits
   with the status of the last command of `<tl>` that it ran, except when
   `record` cannot confirm the tree of the waiver.
8. The evidence must be about the whole current tree. There is no exception
   for files that the evidence does not concern, because the owner's rule in
   `docs/coordinating.md` ("Evidence and later edits") has none.
9. The coordinator runs one command at a time, and edits nothing while the
   script runs. `tl` takes its lock only when `check waive`, `review`, or
   `session close` starts, so the script cannot rule out a change in between.
   The README states this limit.

### Ruling 7: claims and limits

`tl` already has a rule for one part of this: when the configuration has a
`checks` block, `review` and a finished close need a check or a waiver of the
current tree (`CheckRequired`, `src/features/command-rules-checked.ts`). That
rule stays. It accepts a failed check and any text in a waiver, and it knows
nothing about mutant runs, so it does not answer the question of ruling 7.

On 2026-12-31 the coordinator compared the procedure with a second program
that judges what a file means. The comparison covered every file of up to
four lines from an alphabet of fifteen (54,241 files) for `record`, and 3,600
pairs of files for the check of all the evidence. The two programs agreed
on all of them. Claim 1 and the parts of claims 2 and 3 about what a file
says could have failed there. The comparison leaves out `tl`, the JSON file,
how bytes become lines, and lists with more than one entry. The wording that the
first task review read gave a wrong answer for 702 of the files: it took a
mutant run for a run of the full checks, and an unfinished run for a failed
one. The programs are in `~/Desktop/tarlatan-runs/dogfood-58/ruling-7`,
outside the repository.

An independent reviewer then tried to break the ruling, with real outputs and
the source of v0.3.18, and approved it with fixes. The reviewer found no case
in which the close starts on bad evidence. Claims 2 and 3 were false as they
were worded, and now say less. The other findings led to the definition of a
line, to the last three limits, and to more cases in facts 1 to 3.

| Claim | Checked by |
|---|---|
| 1. `record` writes "passed" only for a file that reports one finished, successful run of the full checks on the current tree | the comparison; facts 1 and 2 |
| 2. `record` calls `check waive` for every file that reports exactly one finished run of the full checks on the current tree | the comparison; facts 1 and 2 |
| 3. The gate review that `tl next` says is owed, and the close, start only when the full checks passed on the current tree and each required mutant run reports the required lines for that tree | the comparison; facts 3, 4, and 6 |
| 4. No failure to read `tl` or the JSON file lets a review or a close start | facts 7 and 8 only |

| Limit | Why it is accepted |
|---|---|
| A file that someone edited by hand can pass | the script guards against mistakes, and the run's URL is in the log |
| The script cannot tell whether `required` lists everything that the task asks for | the task lists the entries, and the reviewer reads the task |
| Only the two scripts' outputs count. An agent's comparison of documents is not covered | the rule in `docs/coordinating.md` still applies to it |
| The tree can change between the script's check and the launch | ruling 9. `tl` refuses an edit that is not logged (`Drift`), and a logged one unless the new tree has a check or a waiver |
| `tl` can take two other reviews for a gate review: the first review, when the same client is the gate client, and a review that runs again after an overrule. `next` does not say for either that the gate is owed, so the script does not check evidence before them | the close checks it. Evidence before the first review could stop a session: after a failed check, `tl` allows a correction only once a review has asked for changes |
| `tl` refuses a second waiver or check of one tree (`AlreadyWaived`, `AlreadyChecked`). If a run fails because GitHub stalls, and a second run passes, the log keeps the first result | the coordinator adds the second result with `tl ruling add` |
| The script has no way to go on when GitHub is down, for a close with `--without-gate`, or for a review with `--client`, `--scope`, or `--reason` | the coordinator then runs `tl` directly, with the owner's OK, and records that OK with `tl ruling add` |

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | For a passing output, `record` runs exactly one command that writes, `check waive --note <note>`, and the note has the output's tree and URL. Two outputs with different trees and URLs give two different notes. For `RESULT completed failure` and `RESULT completed timed_out` the note says that the checks did not pass. One of the failed outputs has a log line with a carriage return before the words `RESULT completed success`, and bytes that are not UTF-8 | a fixed note; a note that says "passed" because the word `success` is somewhere else in the file |
| 2 | `record` refuses an output with no `tree`, `run`, or `RESULT` line, with two of one of them, with a malformed URL, about another tree, or a missing file. It refuses the output of a successful `ci_mutants.py`, `RESULT NO RUN`, and `RESULT in_progress`. When `check waive` exits 0 and prints another tree, or no tree that can be read, `record` exits 1 and says so. When it is refused with `AlreadyWaived`, `record` passes on the message and the status | the first matching line taken, and the second ignored; a mutant run recorded as the full checks |
| 3 | When the gate review is owed, `review` refuses for evidence of another tree in `check` and in an entry of `required`, and for a check that failed. It also refuses for an output of `check` that has both a failed and a passed `RESULT` line. It also refuses a successful output of `ci_mutants.py` in `check`, an output of `ci-check.sh` in `required`, and an entry of `required` whose file is missing, has `RESULT in_progress`, or has two `tree` lines. With two bad entries, the message names both. With good evidence it launches once | only the first entry checked; only `required` checked |
| 4 | `review` and `close` refuse when one of the `lines` is missing, is there twice, or is only a part of a longer line | a search for the text anywhere in the file |
| 5 | When no gate review is owed, `review` launches although the evidence is old and an output does not exist | evidence read before each review |
| 6 | `close` refuses in every case in which `review` refuses before a gate review, and with good evidence it runs `session close --finished --attest` once | a close that checks only the last review |
| 7 | All three commands refuse, and run no command that writes, when `status` fails, prints no JSON, has no open session, or has no current tree. `review` does the same when `next --json` fails or its `gateOwed` is missing or malformed | an unreadable `gateOwed` taken for "not owed" |
| 8 | Each command refuses a file with a wrong type, a missing, unknown, or repeated key at either level, an empty or repeated name, or empty `lines`, and a file that is not JSON. Each command exits with the exact status of the last `tl` command, tested with 7 | an invalid entry skipped with no error; every failure turned into 1 |
| 9 | (the coordinator's) The `check` script of `package.json` starts a compiler whose `--version` is 7.1.2, and `bun run check` fails on a type error planted in `src/` | the name `tsc` resolved to version 6, which also finds the planted error |

The tests of facts 1 to 8 are Vitest files under `test/tools/`. They use the
helper that is there since dogfood-57, with a new stand-in for `tl`. The
stand-in prints JSON in the shape that `tl` prints. `currentTree` and
`gateOwed` are tagged options, and a test uses each with and without the key
`_id`. `test/program/next-json-schedule.test.ts` has an example of
`gateOwed`. The stand-in records every call. One test reads an output in
the form that `ci-check.sh` prints, and one in the form of `ci_mutants.py`.
Give each test the limit `scriptMillis` of the helper, because the mutant
runner gives a test only 5 seconds by default.

The coordinator shows fact 9 in a scratch copy and puts the output in the
session record.

## Documents

- `docs/dependency-intake.md`: an upgrade review for `effect` and
  `@effect/vitest`, and an entry for `@typescript/native`. The coordinator
  writes both with the change of ruling 2, from the release notes.
- `tools/coordinator/README.md`: a section on `evidence.py`, in the form of
  the sections on the other scripts. It states these limits: the script
  cannot tell whether `required` lists all the evidence, it cannot rule out a
  change between its check and the launch (ruling 9), and nothing forces the
  coordinator to use it. It has the other limits of "Ruling 7: claims and
  limits" too. It tells the coordinator to pass the full id of a tree, and to
  run a check again under a new name, and not edit the file, when an output is
  not usable. It also says that the target needs a `checks` block
  in its configuration, since `check waive` is refused without one.
- `docs/coordinating.md`: where it tells the coordinator to record a
  hosted check for tarlatan, name `evidence.py record`. In "Evidence and
  later edits", name `evidence.py review` and `evidence.py close`, and say
  what to do in the cases in which the script cannot go on.
- `docs/backlog.md`, by the coordinator: Q9 names the new script instead of
  the one outside the repository, and Q19 gets its third part.
- `CHANGELOG.md`, under "Unreleased": the new versions, since tarlatan runs
  on Effect.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test.
- House style (`AGENTS.md`): decision-core-architecture,
  readable-functional-code, and effect-v4, the module and declaration
  limits, 80 columns, TSDoc on exports, no lint-disable comments.
- Run every shell command from the worktree root. Run the test files you
  change through `tl-test`, and give its result lines in the handoff.
- You cannot delete files. Do not create a scratch file in the repository.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, `docs/backlog.md`,
  `docs/stability-watch.json`, `docs/dependency-intake.md`, the scripts that
  are already in `tools/coordinator/`, or anything under `.claude/`,
  `.github/`, or `tools/prose/`.
- If the sandbox refuses a check, say so in the handoff and finish the rest.
  The coordinator runs that check. Do not write `Work incomplete:` only
  because the sandbox refused a check.

## Done when

- `bun run check` and `bun run docs` pass, and the changed test files pass
  through `tl-test`. No test is red at the handoff.
- GitHub runs the full checks on the exact tree after the coordinator has
  changed the packages (ruling 2), and again after each correction and each
  logged edit.
- Before each gate review that `tl next` says is owed, and before the close if
  the tree has changed since, `ci_mutants.py` runs on GitHub from the current
  tree with at least one fault for each of facts 1 to 8. Each mutant lists one
  test file, so that its `KILLED` line is known before the run.
- The coordinator uses the session's own `evidence.py` for its gate reviews
  and its close. The entry for the mutant run requires the line `RESULT
  completed success`, the line of the control, and the `KILLED` line of every
  fault, and the coordinator writes these lines into the file before the run.
- The handoff lists every file changed and why, and says which test shows
  each fact.

## Scope

Not in this slice: `tl check` on GitHub runners (Q9), which replaces
`record`; a move to TypeScript 7 alone; newer versions of the other
packages; and the vendored copies of the skills.

No row of `2026-11-23-prior-art-lessons.md` applies to the upgrade. One row
is the model for ruling 7: in agentd, an approval of a tree is void once the
tree changes. Here the same holds for evidence about a tree.

## Task review

Codex task review `myc9by0u-e7j8yk` (2026-12-31), ten findings. The
coordinator checked them against the code and accepted all ten. Four of them
are answered by a smaller script.

- F1 (major): a tree computed by the script could differ from tarlatan's own
  snapshot. The script no longer computes one (ruling 7).
- F2 (major): `record` refused a failed run, and the guide allows one. The
  script now writes the result into the note itself. Ruling 7 and fact 1.
- F3 (major): evidence limited to some paths would have been an exception to
  the owner's rule, and the draft did not cover a later edit or the close.
  Rulings 7 and 8, fact 6, and "Done when".
- F4 (major): the script reads the state before `tl` takes its lock. Ruling
  9, and the tree that `record` compares afterwards.
- F5 (major): the form of the `run` line, and what this session's evidence
  must contain. Ruling 7 and "Done when".
- F6 (major): the shape of the JSON, and the refusals when it cannot be
  read. Ruling 7, fact 7, and the text below the table.
- F7 (minor): which compiler `check` starts, and an example for the Effect
  issue. Fact 9 and "The problem".
- F8 (minor): the mutant runner's limit of 5 seconds. The text below the
  table.
- F9 (minor): real git in the tests. The script no longer uses git.
- F10 (minor): which command checks what, and more invalid files. Ruling 7
  and fact 8.

After this review the coordinator saw that ruling 7 is an invented
procedure, which needs a review of its own before the task review
(`docs/coordinating.md`, "Before a session"). Writing its claims down showed
three faults that the task review had not reported, and the ruling now
excludes them.
