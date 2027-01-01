# dogfood-58: upgrade Effect, type-check with TypeScript 7, and refuse old evidence

Status: done. The owner approved the session on 2026-12-31, after two Codex
task reviews ("Task review" below). The session record is at the end.

This is Q19 in `docs/backlog.md`. The owner added the third part on
2026-12-31, after a second reader of dogfood-57 found evidence that was older
than the final tree.

Invented procedures: one, in ruling 7. Its review is under "Ruling 7: claims
and limits".

## The problem

- Effect 4.2.1, which tarlatan pins, can run one item of a concurrent
  `Effect.forEach` twice when the limit is lower than the number of items. On
  2026-12-31 the coordinator ran the durable-effect project's script against
  three versions. The script showed the fault on 4.2.1, and not on 4.2.2 or
  4.2.3. No code in `src/` sets such a limit today.
- The type check takes about 10 seconds with TypeScript 6.0.3 and about 2 with
  7.1.2, one run each on the coordinator's Mac. ESLint and TypeDoc need
  version 6 as a library, so both versions must be installed.
- Effect's issue 12620: the type checker can miss an unhandled error in a call
  of `Effect.catchTag`, `catchTags`, `catchIf`, or `catchFilter`. It does so
  when the effect is the first argument and the result has a declared type.
  The coordinator reproduced it on 4.2.1 and on 4.2.3. Three calls in `src/`
  have that form. In a scratch copy the coordinator changed them to
  `effect.pipe(Effect.catchTag(...))`, and the type check found no hidden
  error. A small example with one unhandled error shows that the form with
  `pipe` is safe. Both compilers report the error there, and neither reports
  it in the other form (effect 4.2.3).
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
- The `@stability` and `@since` tags in `effect/workflow` and `effect/cluster`
  did not change, and neither did the set of modules.
- Both compilers reported no errors, and version 7 reported an error that the
  coordinator planted.
- GitHub ran the full checks on the tree of the scratch copy, `a099ec6f`, and
  all eight jobs passed (run 53055361364).

## Input domain

- The upgrade: the pins in `package.json`, and the APIs of Effect that `src/`
  and `test/` use. No other package changes its version.
- The evidence script: a file that the coordinator writes for one session, and
  the output files of `ci-check.sh` and `ci_mutants.py`. The script refuses
  any file that does not have the expected form.

## Rulings

The owner made rulings 1 and 6. The coordinator made the others on 2026-12-31.
The task reviewer may question the coordinator's rulings. The implementer
treats all the rulings, the owner's and the coordinator's, as final.

1. (Owner, 2026-12-29.) `bun run check` type-checks with TypeScript 7.
   TypeScript 6 stays installed for the tools that load the compiler as a
   library.
2. The coordinator changes `package.json`, `bun.lock`, and the `effectVersion`
   in `docs/stability-watch.json` after the implementation, and logs that
   change with `tl change` before the first review. The implementer has no
   network and cannot install packages. Until then the worktree has Effect
   4.2.1 and TypeScript 6. All code and tests of the implementer must pass on
   both sets of versions. When the coordinator changes the lockfile, it also
   installs the packages in the supervisor worktree from the new lockfile
   (`bun install --frozen-lockfile`), and checks there that `effect` is 4.2.3
   and that both compilers start.
3. TypeScript 7 is installed as `@typescript/native`, an alias of
   `npm:typescript@7.1.2`. The script `check` in `package.json` starts version
   7 by path, `node_modules/@typescript/native/bin/tsc`. The packages of
   version 6 and version 7 both have a command named `tsc`, and only one of
   them can be in `node_modules/.bin`. Snoot, another project of the owner,
   instead installs ESLint and TypeScript 6 in a folder of their own. That
   arrangement does not fit here. Seven test files import `typescript` from
   the root, and so do TypeDoc and the vendored lint rules.
4. Effect goes to 4.2.3 and not to 4.2.2. 4.2.3 came out on 2026-12-30, one
   day before this task. The notes of 4.2.3 list a fix to `Effect.catchTag`,
   which `src/` uses. The full checks on the trial tree are the evidence that
   the newer version works here.
5. Change the three calls that "The problem" mentions to the form with `pipe`:
   two in `src/program/worktree-reading.ts` and one in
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
   wrapper. It does not run git and does not look at the worktree, because `tl
   check waive`, `tl review`, and `tl session close --finished` already refuse
   a worktree that differs from the session's current tree (`Drift`).

   `<evidence.json>` is a JSON object with exactly two keys. `check` is the
   path of an output of `ci-check.sh`. `required` is a list of objects, and it
   may be empty. Each object has exactly these keys:

   - `name`, a string of at least one character, unique in the list;
   - `output`, the path of an output of `ci_mutants.py`;
   - `lines`, a list of at least one string, each of at least one character.

   A relative path starts at the folder of `<evidence.json>`. The script
   refuses a string that cannot be written as UTF-8, a path that is empty or
   has a NUL, and a line with a line feed.

   The script reads an output as bytes. A line ends at a line feed and nowhere
   else, and the text after the last line feed is a line too. The script
   compares bytes, so bytes that are not UTF-8 do not stop it and never match.
   An output is usable when it meets these three conditions:

   - Exactly one line starts with `tree `, and the id after that word is the
     current tree. `ci-check.sh` prints `tree <id> commit <id> branch
     ci/<name> workflow <file>`, where `<file>` is `check-parallel.yml` or
     `check.yml`. `ci_mutants.py` prints `tree <id> commit <id> branch
     ci/<name>` and nothing after the name. The whole line in the output of
     `check` must have the first form, and the whole line in an output of
     `required` must have the second. An `<id>` has 40 lowercase hexadecimal
     digits, and `<name>` matches `[a-z0-9][a-z0-9-]*`. `evidence.py` can
     therefore tell a run of the mutants from a run of the full checks.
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
     --note <note>`. The script writes the note, in one of these two forms:

     ```
     GitHub's full checks passed on tree <id>: <url>
     GitHub's full checks did not pass on tree <id> (<RESULT line>): <url>
     ```

     Only `RESULT completed success` gives the first form. `tl` accepts a note
     of one line and at most 500 characters, so the script refuses a longer
     note before it runs `check waive`. The coordinator can therefore record a
     failed run, as `docs/coordinating.md` allows, and cannot record it as
     passed. When `check waive` exits 0, `record` reads the tree in the output
     of `check waive`. If that is not the tree of the note, or `record` cannot
     read the tree, `record` exits 1. The message says that the waiver is in
     the log, and that the tree of the waiver is wrong or unknown. When `check
     waive` exits with another status, `record` passes on the message and the
     status.
   - `review` reads `gateOwed` in the JSON of `<tl> next --json`. If no gate
     review is owed, it runs `<tl> review --waive --attest`, and opens no
     output. If one is owed, it first checks all the evidence, as described
     after this list.
   - `close` checks all the evidence and then runs `<tl> session close
     --finished --attest`. The owner's OK for a close is still necessary.

   The check of all the evidence passes when the output in `check` is usable
   and has the line `RESULT completed success`, and when, for every entry of
   `required`, the output is usable and has each string in the entry's `lines`
   exactly once, as a whole line. When something fails, the script lists every
   failure, and starts neither the review nor the close. An entry of
   `required` may list `RESULT completed failure` among its `lines`. A task
   can ask for such a run, with a harmless change in place of a fault, to show
   that `ci_mutants.py` reports a fault that no test catches.

   Each command first checks the form of the whole JSON file. It refuses a
   wrong type, a key that is missing, unknown, or given twice, and a repeated
   name. It also refuses when `status` or `next` fails, when their output is
   not JSON or lacks a value that the script needs, and when no session is
   open. When the script cannot read `gateOwed`, it refuses. It never
   concludes from that that no gate review is owed.

   When the script refuses, it writes the reason to stderr and exits 1, and it
   has run no command of `<tl>` that writes to the log. The script also
   refuses in this way when `<tl> status` or `<tl> next` exits nonzero.
   Otherwise the script exits with the status of the command that writes:
   `check waive`, `review`, or `session close`. The one exception is a waiver
   whose tree `record` cannot confirm, which exits 1 after the write.
8. The evidence must be about the whole current tree. There is no exception
   for files that the evidence does not concern, because the owner's rule in
   `docs/coordinating.md` ("Evidence and later edits") has none.
9. The waiver that `record` writes is enough for an ordinary hosted run. Today
   `docs/coordinating.md` also asks for a ruling with the result. The
   implementer changes that sentence of the guide, so that it asks for a
   ruling only for a second result of one tree.
10. When the gate review is owed and the full checks fail on the current tree,
    the script refuses, and `tl` refuses `correct`, because no review has
    asked for changes. The coordinator then fixes the fault by hand, logs it
    with `tl change`, and runs the checks again. If the fault is too large to
    fix by hand, the coordinator asks the owner to choose between two ways.
    The first is `tl back-up`, which returns the session to an earlier step.
    The second is a review that the coordinator starts with `tl` directly.
11. The coordinator runs one command at a time, and edits nothing while the
    script runs. `tl` takes its lock only when `check waive`, `review`, or
    `session close` starts, so the script cannot rule out a change in between.
    The README states this limit.

### Ruling 7: claims and limits

Ruling 7 decides whether a gate review or a close may start. `tl` already has
a rule about that: when the configuration has a `checks` block, `review` and a
finished close need a check or a waiver of the current tree (`CheckRequired`,
`src/features/command-rules-checked.ts`). That rule stays. It is not enough
here, because `tl` accepts a failed check and any text in a waiver, and does
not check for mutant runs.

On 2026-12-31 the coordinator wrote the procedure as a program, and wrote a
second program that decides the same cases in another way: it gives each line
a meaning, such as "a finished run that failed", and counts the meanings. The
comparison covered every file of up to four lines from a set of fifteen
possible lines (54,241 files) for `record`, and 3,600 pairs of files for the
check of all the evidence. The two programs agreed on all of them. The
comparison could have disproved claim 1, and the parts of claims 2 and 3 that
say how the script reads a file. The comparison leaves out `tl`, the JSON
file, how bytes become lines, and lists with more than one entry. The first
Codex task review read an earlier draft of the ruling. The coordinator also
wrote that draft as a program. That program was wrong on 702 of the files. For
some of them it recorded a mutant run as a run of the full checks, and for
others an unfinished run as a failed one. The programs are in
`~/Desktop/tarlatan-runs/dogfood-58/ruling-7`, outside the repository.

On the same day a Claude subagent that had not seen the ruling tried to break
it, with real outputs and the source of v0.3.18, and approved it with fixes.
The subagent found no case in which the close starts on bad evidence. Claim 2
had said that `record` records every such file, but `tl` can refuse the
waiver. Claim 3 had covered every gate review, but `tl next` does not announce
all of them. The other findings led to the definition of a line, to the last
three limits, and to more cases in facts 1 to 3.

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
| The tree can change between the script's check and the launch | ruling 11. `tl` refuses an edit that is not logged (`Drift`), and a logged one unless the new tree has a check or a waiver |
| `tl` accepts two other reviews as gate reviews: the first review, when the same client is the gate client, and a review that runs again after an overrule. `next` does not say for either that the gate is owed, so the script does not check evidence before them | the close checks it. If the script demanded evidence before the first review, a session could get stuck: after a failed check, `tl` allows a correction only once a review has asked for changes |
| `tl check waive` refuses a tree that already has a waiver or a completed local check (`AlreadyWaived`, `AlreadyChecked`). If a run fails because GitHub stalls, and a second run passes, the log keeps the first result | the coordinator adds the second result with `tl ruling add` |
| The script has no way to go on when GitHub is down, for a close with `--without-gate`, or for a review with `--client`, `--scope`, or `--reason` | the coordinator then runs `tl` directly, with the owner's OK, and records that OK with `tl ruling add` |

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | For a passing output, `record` runs exactly one command that writes, `check waive --note <note>`, and the note has the output's tree and URL. Two outputs with different trees and URLs give two different notes. For `RESULT completed failure` and `RESULT completed timed_out` the note says that the checks did not pass. One of the failed outputs has a log line with a carriage return before the words `RESULT completed success`, and a byte that is not UTF-8 inside a line that would otherwise be a second `RESULT` line. The test compares the whole argument list with the two forms of ruling 7, and a note of more than 500 characters is refused before the write | a fixed note; a note that says "passed" because the word `success` is somewhere else in the file |
| 2 | `record` refuses an output with no `tree`, `run`, or `RESULT` line, with two of one of them, with a malformed URL, about another tree, or a missing file. It refuses the output of a successful `ci_mutants.py`, `RESULT NO RUN`, `RESULT in_progress`, and a `tree` line with the right id and workflow but other words between them. It accepts both names of the workflow. When `check waive` exits 0 and prints another tree, or no tree that can be read, `record` exits 1 and says so, and the stand-in has recorded the write. When `tl` refuses `check waive` with `AlreadyWaived`, `record` passes on the message and the status | the first matching line taken, and the second ignored; a mutant run recorded as the full checks |
| 3 | When the gate review is owed, `review` refuses for evidence of another tree in `check` and in an entry of `required`, and for a check that failed. It refuses too for an output of `check` with both a failed and a passed `RESULT` line, a successful output of `ci_mutants.py` in `check`, an output of `ci-check.sh` in `required`, and an entry of `required` whose file is missing, has `RESULT in_progress`, or has two `tree` lines. With a failed check and two bad entries in one file, the message names all three. With good evidence it launches once, even when `required` is empty, or when an entry requires `RESULT completed failure` and the run has it | only the first entry checked; only `required` checked |
| 4 | `review` and `close` refuse when one of the `lines` is missing, is there twice, is only a part of a longer line, or differs in one byte | a search for the text anywhere in the file |
| 5 | When no gate review is owed, `review` runs exactly `review --waive --attest` although the evidence is old. Each output is a named pipe with no writer, so a script that opens one waits, and the test fails at its time limit | outputs opened and their errors ignored |
| 6 | `close` refuses in every case in which `review` refuses before a gate review, even when `next` would say that no gate review is owed. With good evidence it runs exactly `session close --finished --attest`, once | a close that checks only the last review |
| 7 | All three commands refuse, and run no command that writes, when `status` fails, prints no JSON, has no open session, or has no current tree. `review` does the same when `next --json` fails or prints no JSON, and when its `gateOwed` is missing, is `Some` with no value or with a value that is not a client, or is `None` with a value | an unreadable `gateOwed` taken for "not owed" |
| 8 | Each command refuses a file with a wrong type, a missing, unknown, or repeated key at either level, an empty or repeated name, empty `lines`, or an empty string in `lines`, and a file that is not JSON. When the command that writes exits 7, the script exits 7. When `status` or `next` exits 7, the script exits 1 and has written nothing | an invalid entry skipped with no error; every failure turned into 1 |
| 9 | (the coordinator's) The path that the `check` script of `package.json` starts prints version 7.1.2 for `--version`, and `bun run check` fails on a type error planted in `src/`. The example for Effect's issue 12620 gives the error in the form with `pipe`, with both sets of versions | the name `tsc` resolved to version 6, which also finds the planted error |

The tests of facts 1 to 8 are Vitest files under `test/tools/`. They use the
helper `test/tools/stand-ins.ts` from dogfood-57, with a new stand-in for
`tl`. The stand-in prints JSON in the shape that `tl` prints. `currentTree`
and `gateOwed` are tagged options, and a test uses each with and without the
key `_id`. `test/program/next-json-schedule.test.ts` has an example of
`gateOwed`. The stand-in records every call. One test reads an output in the
form that `ci-check.sh` prints, and one in the form of `ci_mutants.py`. One
test decodes both forms of the note with `ChangeNote`
(`src/domain/change-events.ts`). Give each test the limit `scriptMillis` of
the helper, because the mutant runner gives a test only 5 seconds by default.

The coordinator shows fact 9 in a scratch copy and puts the output in the
session record.

## Documents

- `docs/dependency-intake.md`: an upgrade review for `effect` and
  `@effect/vitest`, an entry for `@typescript/native`, the new purpose of
  `typescript` 6.0.3 in its entry, and the new scan in the entry on
  `effect/workflow` and `effect/cluster`. The coordinator writes all four with
  the change of ruling 2, from the release notes.
- `tools/coordinator/README.md`: a section on `evidence.py`, in the form of
  the sections on the other scripts. It states these limits: the script cannot
  tell whether `required` lists all the evidence, the script cannot rule out a
  change between its check and the launch (ruling 11), and nothing forces the
  coordinator to use the script. The section also lists the other limits of
  "Ruling 7: claims and limits". It tells the coordinator to pass the full id
  of a tree. When an output is not usable, the coordinator runs the check
  again under a new name, and does not edit the file. It also says that the
  target needs a `checks` block in its configuration, since `check waive` is
  refused without one.
- `docs/coordinating.md`: where it tells the coordinator to record a hosted
  check for tarlatan, name `evidence.py record`. In "Evidence and later
  edits", name `evidence.py review` and `evidence.py close`, and say what to
  do in the cases in which the script cannot go on.
- `docs/backlog.md`, by the coordinator: Q9 names the new script instead of
  the one outside the repository, and Q19 gets its third part.
- `CHANGELOG.md`, under "Unreleased": the new versions, since tarlatan runs on
  Effect.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test.
- House style (`AGENTS.md`): decision-core-architecture,
  readable-functional-code, and effect-v4, the module and declaration limits,
  80 columns, TSDoc on exports, no lint-disable comments.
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
- The coordinator uses the session's own `evidence.py` in this session: for
  every record of a hosted check after the implementation, for the gate
  reviews, and for the close.
- Before the first gate review, an agent compares the older statements in the
  documents and comments with the change, as `docs/coordinating.md` requires.
- In the evidence file, the entry for the mutant run requires the line `RESULT
  completed success`, the line `MUTANT ok control SURVIVED` of the run without
  a fault, and the `KILLED` line of every fault, and the coordinator writes
  these lines into the file before the run.
- The handoff lists every file changed and why, and says which test shows each
  fact.

## Scope

Not in this slice: `tl check` on GitHub runners (Q9), which replaces `record`;
a move to TypeScript 7 alone; newer versions of the other packages; and the
vendored copies of the skills.

No row of `2026-11-23-prior-art-lessons.md` applies to the upgrade. One row is
the model for ruling 7: in agentd, an approval of a tree is void once the tree
changes. Here evidence about a tree is void in the same case.

## Task review

Codex task review `myc9by0u-e7j8yk` (2026-12-31), ten findings. The
coordinator checked them against the code and accepted all ten. F1, F3, F9,
and part of F2 are answered by a smaller script.

- F1 (major): the script computed the tree of the worktree itself, and could
  get another result than `tl`. It no longer does so (ruling 7).
- F2 (major): `record` refused a failed run, and the guide allows one. The
  script now writes the result into the note itself. Ruling 7 and fact 1.
- F3 (major): evidence limited to some paths would have been an exception to
  the owner's rule, and the draft did not cover a later edit or the close.
  Rulings 7 and 8, fact 6, and "Done when".
- F4 (major): the script reads the state before `tl` takes its lock. Ruling
  11, and the tree that `record` compares afterwards.
- F5 (major): the form of the `run` line, and what this session's evidence
  must contain. Ruling 7 and "Done when".
- F6 (major): the shape of the JSON, and the refusals when it cannot be read.
  Ruling 7, fact 7, and the text below the table.
- F7 (minor): which compiler `check` starts, and an example for the Effect
  issue. Fact 9 and "The problem".
- F8 (minor): the mutant runner's limit of 5 seconds. The text below the
  table.
- F9 (minor): real git in the tests. The script no longer uses git.
- F10 (minor): the task did not say which command checks which part of the
  JSON file, and the tests lacked some kinds of invalid files. Ruling 7 and
  fact 8.

After this review the coordinator saw that ruling 7 is an invented procedure,
which needs a review of its own before the task review
(`docs/coordinating.md`, "Before a session"). When the coordinator wrote the
claims down, it found three faults that the task review had not reported. A
mutant run could be recorded as the full checks, an unfinished run could be
recorded as failed, and the gate review could start on a file with a failed
and a passed result. The ruling now excludes all three.

Codex task review `myca8eui-9yw468` (2026-12-31), nine findings on the revised
task. The coordinator accepted all nine.

- F1 (major): a note could be longer than `tl` accepts. Ruling 7 gives the two
  forms of the note, and fact 1 tests them.
- F2 (major): the guide asks for a ruling beside the waiver, and the task did
  not make the coordinator use `record`. Ruling 9 and "Done when".
- F3 (minor): who installs the packages, and which intake entries change.
  Ruling 2 and "Documents".
- F4 (minor): the exact form of the `tree` line, the end of a file, and
  relative paths. Ruling 7 and fact 2.
- F5 to F7 (minor): the shapes of the JSON, the exit statuses, and weaker
  scripts that the tests would have accepted. Facts 2 to 8.
- F8 (minor): the version of the compiler that `check` starts, and the example
  for the Effect issue. Fact 9.
- F9 (major): how to go on when the gate review is owed and the checks fail.
  Ruling 10. The owner has not approved this ruling yet; the coordinator puts
  it to him with the task.

### Session record (mycb7stw-g5bdqo, 2026-12-31)

The session used the default schedule: Claude (`claude-opus-5-5`) implemented
and corrected, Codex (`gpt-6.2-sol`) reviewed first and at each gate, and
Claude reviewed after each correction. The session opened on `973ca86`. Claude
cost $7.20 (implement $3.48; corrections $1.65 and $1.12; reviews $0.50 and
$0.45). Codex ran on the owner's subscription, so tarlatan did not record its
cost in dollars.

GitHub ran the full checks (Linux) on each tree named below. The coordinator
recorded each passing result with the session's own `evidence.py`. It recorded
the one failed run, on tree `ed19bd48`, in the note of the change that fixed
the cause. The full suite did not run on macOS.

- Before the session opened, the owner approved ruling 10 and a stopping rule
  for the gate reviews. If a gate review found a fault in how `tl` or
  `evidence.py` behaves, the coordinator was to stop and ask the owner. It was
  to overrule findings about tests, comments, or documents, and leave them to
  a later session. The coordinator kept this rule out of the task and the
  rulings, so that the reviewers would not report less.
- Implement (Claude, `mycb89fo-mmkpi2`). The coordinator then changed the
  packages (ruling 2, `mycbx8sm-sode75`), tree `7e4a5b18`. The checks passed
  (run 53071037580), and the tests caught all 14 planted faults. In two
  scratch copies, one for each set of versions, the coordinator showed fact 9:
  the type check fails on a planted error, and it reports the error of
  Effect's issue 12620 in the form with `pipe`.
- Review 1 (Codex, whole, `mycc2osp-lfqmmt`): one major, four minors. In the
  major finding, the script kept the last value of a key that `tl` gives
  twice.
- Correct 1 (`mycc71wm-7gf18t`) split the script into four modules and fixed
  the other findings about the code and the tests. The coordinator fixed the
  one about `docs/backlog.md`. Tree `3298e197`. The checks passed (run
  53072849590), and the tests caught all 17 planted faults.
- Review 2 (Claude, `myccp7o1-fqfwd2`): one minor, README lines over 80
  columns. With the owner's OK the coordinator rewrapped them by hand and
  overruled the finding as fixed.
- The prose review of the new text reached its limit of three rounds with nine
  weak findings and no strong one. The coordinator fixed the nine, and no new
  auditor read the fixes. An agent then compared the documents with the code
  and found nine faults, which the coordinator fixed. Two of them were also in
  the task: ruling 10 and the limits table of ruling 7 describe `tl`'s rules
  for gate reviews wrongly. Ruling R8 of the session has the corrections. Tree
  `9ec1cad7`. The checks passed (run 53077688619), and the tests caught all 17
  faults.
- Gate review 1 (Codex, whole, `myce92rh-mqe7z1`): one major, two minors. The
  script accepted `NaN` and `Infinity`, which are not JSON (the major). The
  coordinator found one more fault, a crash on JSON that is nested too deeply.
  Because these were faults in how `evidence.py` behaves, the coordinator
  stopped and asked. The owner agreed to use the last correction.
- Correct 2 (`mycfcc95-bl6gmv`). The checks failed on tree `ed19bd48` (run
  53082047975): a new test expected every Python to refuse 100,000 levels of
  nesting, and GitHub's newer Python reads them. The coordinator fixed the
  test. Tree `bb871231`. The checks passed (run 53082906000), and the tests
  caught all 20 faults.
- Review 3 (Claude, `mycg1c40-dabxgw`): no findings.
- Gate review 2 (Codex, whole, `mycg33ca-pti9qj`): one major, two minors. For
  a path such as `link/../evidence.json`, the script read the outputs from a
  folder other than the evidence file's, so a close could start on the wrong
  output (the major). With the owner's OK the coordinator fixed all three by
  hand and overruled them as fixed. Tree `d98b86b1`. The checks passed (run
  53084885071), and the tests caught all 22 faults.
- Gate review 3 (Codex, whole, `mycgpz70-o42s16`): one major, two minors. None
  lets a review or a close start on evidence about another tree. For this last
  review the owner had agreed that the coordinator may overrule a fault that
  needs an unusual path, or input that `tl` never prints. The major can happen
  in normal use: the script looks up a bare wrapper name on `PATH`. The
  coordinator therefore asked. With the owner's OK it overruled all three and
  listed them in Q17 of `docs/backlog.md`.
- The coordinator closed the session as finished, with the owner's OK.
- When a sentence changes after the documents have been compared with the
  code, `docs/coordinating.md` asks for a comparison of the changed sentence.
  After the close the coordinator saw that it had changed such sentences and
  had not had them compared. It told the owner, and an agent compared the
  changed sentences before the landing. The agent found six incomplete or
  misleading statements, three of them in comments of the tests. The
  coordinator corrected all six in the commit that adds this record.

The landed slice is the session's final tree. The account is
`2026-12-31-dogfood-58-account.md`. `tl account` exited 0 and reported the
account complete, with no path landed outside the session.
