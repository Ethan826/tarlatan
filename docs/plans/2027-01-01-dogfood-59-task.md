# dogfood-59: repair evidence.py and ci_mutants.py, and limit the Python files

Status: ready for the owner's approval on 2027-01-01. The session record,
which the coordinator adds at the end after the close, says when he approved
it.

This is the first of two sessions on Q17 in `docs/backlog.md`. On 2027-01-01
the owner agreed to split Q17. In the second session, the implementer writes
two new scripts: one lists the sentences that changed after a comparison with
the code, and the other calculates the cost of a review.

Invented procedures: none. Two earlier versions of ruling 8 were invented
procedures. "Ruling 8: why the log is not read" says why they are gone.

## The problem

The coordinator uses `tools/coordinator/evidence.py` to record GitHub's checks
in the session's log, to start a review, and to close a session. To record a
check, the script runs `tl check waive`, which writes a waiver of the local
check to the log. The argument `--tl <tl>` gives the path of the target's
wrapper, a small script that starts the target's release of tarlatan with its
configuration. In this task, `tl` is that wrapper. In dogfood-58, each of
three gate reviews found a major fault in this script. On 2027-01-01 the
coordinator listed every file that the script opens, every process that it
starts, and every text that it parses, and tried about 70 unusual inputs. The
script ran against a stand-in for `tl`, with Python 3.9 on macOS. These faults
are open:

- `--tl tl` starts the wrapper of that name on `PATH`, even when the current
  folder has another one (F1 of review `mycgpz70-o42s16`, major).
- The script waits forever when a saved output is a named pipe that nothing
  writes to (F2 of the same review), and also when the evidence file is one.
- When the command `record` cannot write to stdout, because stdout is closed
  or its reader has ended, the waiver is in the log, but the script ends with
  a traceback and exit status 1 or 120. It does not say that the waiver is in
  the log.
- When the coordinator interrupts the script with Ctrl-C during a launch, the
  script prints a traceback. Python's `subprocess.run` also kills `tl` with
  SIGKILL a quarter of a second after the interrupt. Today `tl` ends at once
  on a SIGINT during a review or a close, so the SIGKILL changes nothing. If
  `tl` later catches SIGINT to finish its work, the SIGKILL would cut that
  work short.
- A file `json.py` in a folder on `PYTHONPATH` replaces Python's own module.
  Such a file can end the script with exit status 0 before the script starts
  `tl`.
- `tl status` and `tl next` inherit stdin, so a wrapper that reads stdin waits
  for it.

The coordinator also found a fault in `ci_mutants.py`. The script copies every
text that starts with `MUTANT ` from the run's log, even from the middle of a
line. In run 53072850638 it copied a part of a failing test's message.

The other work of this session is small:

- No test limits the Python files in `tools/` to 250 lines and 80 columns.
  `ci_mutants.py`, `runner.py`, and one line of `evidence_tl.py` are too wide.
  The vendored `tools/prose/tell_lint.py` is too wide too, and has 289 lines.
- The last gate review of dogfood-57 (`my9ny3cd-xbcu6y`) left four findings.
  F1: the test of `docs/backlog.md` accepts a cell of the Queue with no space
  on either side (ruling 11). F2: `README.md` does not say when tarlatan omits
  the reason why a review did not count for a settlement ("Documents"). F3:
  `CHANGELOG.md` is wrong about where `notCounted` is in the JSON
  ("Documents"). F4: no test of `runner.py` has the word `AssertionError`
  inside a longer message (fact 13). `runner.py` already handles that case, so
  only the test is missing.

## Input domain

- `evidence.py`: any string as the argument of `--tl` and as the path of the
  evidence file, and any file at the paths that the script opens. The table in
  ruling 2 lists the boundaries.
- `ci_mutants.py`: a list of mutants in `mutants.json`, and what the two calls
  of `gh run view` print: the status and the conclusion of the run, and, for a
  run that did not succeed, its log.
- The Python files in the folder `tools/`, in git or not.

## Rulings

The owner agreed to rulings 1, 7, and 10 on 2027-01-01, after the coordinator
recommended them. On the same day he agreed to ruling 8, and to the message
and the exit status of `record` when a signal ends `check waive`, or when
`check waive` exits 130 (ruling 5). The coordinator made the rest. The task
reviewer may question the coordinator's rulings. The implementer treats all
the rulings as final.

1. `evidence.py`, called "the script" in rulings 1 to 7, sets no time limit on
   `tl status` and `tl next`, and prints no message while it waits. If `tl`
   never returns, the script waits until the coordinator stops it with Ctrl-C.
   The script then says on stderr that it was interrupted and that nothing was
   written to the log, prints no traceback, and exits 130. With a time limit,
   the script could refuse although a slow `tl` works.
2. The boundaries of `evidence.py`, which are the places where it takes
   something from outside, and what the script does at each one after this
   session:

   | Input | Who produces it | Accepted | Refused |
   |---|---|---|---|
   | the argument of `--tl` | the coordinator | a path with a `/` in it | any other string (ruling 3) |
   | the evidence file | the coordinator | a regular file, also through a symbolic link, in the form that `evidence_form.py` checks | every other kind of file, and every other form |
   | a saved output | `ci-check.sh`, `ci_mutants.py` | a regular file, also through a symbolic link; its lines as `evidence_outputs.py` checks them | every other kind of file, and every other form of the lines |
   | the output of `tl status`, `tl next --json`, and `tl check waive` | `tl` | JSON in the form that `evidence_tl.py` checks | everything else; for `check waive`, see ruling 5 |
   | Python's own modules | the Python installation and its folders for packages, which the script trusts | every module that Python finds there | nothing: Python ignores `PYTHONPATH`, and the script goes on (ruling 6) |

   The script does not notice a wrapper that somebody replaces between two
   calls.
3. The argument of `--tl` must have a `/`. For any other string, the script
   refuses before it runs anything, and the message gives the form `./tl` as
   an example. For this fault (F1 of review `mycgpz70-o42s16`), Q17 describes
   another solution: the script finds the wrapper on `PATH` once, before the
   first call. The coordinator chose the refusal instead, because the README
   already says that `<tl>` is a path, and because one test of the string then
   covers every bare name. The script passes a relative path to the system as
   given, and never changes its current folder.
4. The script opens the evidence file and each output without waiting
   (`O_NONBLOCK`). It then checks the open file, and reads only a regular
   file. The check comes after the opening, so that nobody can replace the
   file between the two steps. One function opens, checks, and reads a file.
   `evidence_form.py` calls it for the evidence file, and
   `evidence_outputs.py` for each output. The implementer chooses the module
   that has the function.
5. For a review or a close, the script replaces itself with `tl` (`os.execv`).
   After that no code of the script is left to run, so the exit status, the
   signals, and the output are then those of `tl`. Python ignores SIGPIPE and
   SIGXFSZ, and a program started with `os.execv` would inherit that. The
   script therefore sets both signals back to their defaults first, as
   `subprocess.run` does for a child process. If the system cannot start `tl`,
   the script refuses with exit status 1. `record` still starts `check waive`
   as a child process, because `record` reads what `check waive` prints. In
   `record`:

   - Until `check waive` starts, Ctrl-C has the effect that ruling 1 gives.
     Just before the script starts `check waive`, it sets a handler for SIGINT
     that does nothing, and keeps it until the script ends. From then on
     Ctrl-C does not end the script, and the script does not kill `tl`. The
     system resets the handler in the child process, so Ctrl-C still reaches
     `tl` and can end it. The table below says what the script does then. A
     second Ctrl-C does not end the script either.
   - When `check waive` has ended, the script writes the output of `check
     waive` to its own stdout. The result then depends on how `check waive`
     ended:

     | `check waive` | Message on stderr | Exit status of `record` |
     |---|---|---|
     | exited 0, and its output has the current tree | none | 0 |
     | exited 0, and its output has another tree or none that can be read | the waiver is in the log, and its tree is wrong or unknown, as today | 1 |
     | exited with a status other than 0 and 130 | none from the script about the log | that status, as today |
     | was ended by a signal, or exited 130 | the waiver may be in the log, and `tl status` shows whether it is | 128 and the number of the signal, or 130 |

   - If the script cannot write the output of `check waive` to stdout, it says
     on stderr that the output is lost. When `check waive` exited 0, the
     script also says that the waiver is in the log, and the script exits 1.
     In the other rows the exit status stays as in the table. The script
     prints no traceback for the lost output, neither when it writes nor when
     Python closes stdout at the end of the script.

   In a trial on 2027-01-01 the coordinator ran these rules in eleven cases,
   among them two interrupts in a row and an interrupt after the waiver. All
   eleven gave the result of the table.
6. The first line of `evidence.py` becomes `#!/usr/bin/env -S python3 -E`.
   Python then ignores `PYTHONPATH` and the other variables whose names start
   with `PYTHON`. The first line has an effect only when the coordinator
   starts the file itself, as in `tools/coordinator/evidence.py close ...`,
   and none with `python3 tools/coordinator/evidence.py close ...`. The README
   has to tell the coordinator to use the first way.

   The script gives `tl status`, `tl next`, and `tl check waive` an empty
   stdin. A review and a close keep the stdin of the script.
7. `evidence.py check --tl <tl> <evidence.json>` is a new command. It reads
   the current tree with `tl status` and checks all the evidence as `close`
   does. When all the checks pass, it prints one line with the tree and exits
   0. Otherwise it refuses as `close` does. It never runs `tl next` or a
   command of `tl` that writes. The name `check` is already a key of the
   evidence file, so the README has to say that the command and the key are
   different things.
8. `ci_mutants.py` does not read the log of a successful run. `runner.py`
   exits 0 only when the control survived and every mutant was killed, and
   `mutants.yml` has no step that may fail without failing the run. Every line
   of the report therefore follows from the conclusion `success`, and the
   script can write the lines itself. The script calls `gh run view` once for
   the status and the conclusion, and, when the run did not succeed, a second
   time with `--log`.

   - When the first call exits 0 and prints `completed success`, the script
     prints the report from `mutants.json`, in the order of that file, and
     then `RESULT completed success`. It makes no second call. The report has
     the form that `runner.py` prints. `<file>` is the name of the mutant's
     test file without its folder, and `<n>` is the number of mutants:

     ```
     MUTANT ok   control SURVIVED
     MUTANT ok   <name> KILLED <file>
     MUTANT total <n> and a control; 0 not as wanted
     ```

   - When the first call exits 0 and prints anything else, the script reads
     the log with the second call. It prints each text of the log that starts
     with `MUTANT `, where the text of a line is what follows the second tab,
     the time, and one space. It then prints the `RESULT` line and the last 60
     lines of the log, and exits 1, as today. The script puts U+FFFD in place
     of a byte of the log that is not UTF-8, so that such a byte does not stop
     the script. A person reads this output, and it can be incomplete: `gh`
     2.86.0 drops the rest of a log after a line of 65,536 bytes and still
     exits 0.
   - When the first call exits with a status other than 0, the script prints
     `RESULT UNKNOWN`, copies the stderr of `gh` to its own stderr, and exits
     1. It does so whatever `gh` printed on stdout. `evidence.py` refuses that
     output. When the second call exits with a status other than 0, the script
     prints the `RESULT` line of the first call, says on stderr that the log
     is missing, copies the stderr of `gh` there, and exits 1.

   Before it pushes, the script refuses a mutant that does not list exactly
   one test file, because the conclusion does not say which of several files
   killed the mutant. The script also refuses a mutant whose whole name does
   not have the form `[A-Za-z0-9][A-Za-z0-9._-]*`. A line feed at the end of a
   name is refused too. Every mutant of dogfood-58 meets both conditions.
9. The implementer rewraps `ci_mutants.py`, `runner.py`, and the line of
   `evidence_tl.py` that is too wide to 80 columns. The behavior and the
   messages of these files change only where rulings 1 to 8 ask for it.
10. A new test, `test/tools/python-limits.test.ts`, fails for a Python file
    under `tools/` with more than 250 lines or a line of more than 80
    characters. The test counts lines and characters in the way that
    `eslint.limits.rules.js` does. The test searches the folder itself and
    does not ask git, so it also finds a file that the implementer has just
    added. It has one exemption, `tools/prose/tell_lint.py`, because that file
    is a copy from the owner's Skills repository. The owner approved this
    exemption, so the rule in `AGENTS.md` against new allowlist entries does
    not forbid it. No other exemption is allowed. The test also fails when the
    exempt file no longer breaks either limit, so that the coordinator removes
    the exemption after Skills fixes the file. The test also fails when it
    finds fewer than eight files, the number that `tools/` has today, so that
    a broken search does not pass.
11. In `test/docs/backlog-rules.ts`, a cell of the Queue needs exactly one
    space on each side. `queueProblems` checks the spaces before it decodes
    the cell, and reports a cell with other spacing in the message `<line>: a
    cell needs one space on each side`. The other messages stay the same. A
    row with too many or too few cells gets only the message about the number
    of cells, as today, even when one of its cells has other spacing.

### Ruling 8: why the log is not read

In the first version of ruling 8, `ci_mutants.py` looked in the log for lines
in the form of the report. In the second version, `runner.py` put a random
code in front of each line of the report. On 2027-01-01 one agent tried to
break the first version and another agent the second, and each approved its
version with changes. The second agent found that `gh` can drop the end of a
log without an error. With either version, `ci_mutants.py` would then refuse a
good run. The second agent also pointed out that every line of the report
follows from the conclusion `success`. The coordinator checked that point in
`runner.py` and `mutants.yml`, and the owner agreed to the present ruling.

| Limit | What happens |
|---|---|
| A later change to `runner.py` or `mutants.yml` lets a run succeed although a mutant survived | the script prints a false report. The tests of `runner.py` check its exit status, and the test of fact 8 checks that no step of `mutants.yml` has `continue-on-error` or a condition |
| A run failed, and the evidence file lists its output without the line `RESULT completed success` | `evidence.py` accepts the output when every line that the evidence file lists for it is there once, as today. A line that starts with `MUTANT ` can then come from a test and not from `runner.py`. `tools/coordinator/README.md` gets a warning about this (see "Documents") |

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | With a wrapper `tl` on `PATH` and another in the current folder, every command refuses `--tl tl`, runs neither, and gives `./tl` as an example. With `--tl ./tl` the script runs the one in the current folder, and the test reads which one ran. With `--tl link/../tl`, in which `link` is a symbolic link to another folder, the script runs the wrapper that the system finds at that path. The empty string and `-x` are refused | a lookup on `PATH`; a path that is normalized before it is used |
| 2 | Every command refuses when the evidence file is a named pipe with no writer, or a folder. Every command that opens the saved outputs also refuses when the output under the key `check`, or the output of an entry of `required`, is such a pipe or a folder. The message says that it is not a regular file. The test fails when the script does not end in time. A symbolic link to a regular file is accepted in each place | a script that waits for the pipe; a refusal that comes only from the form of the text; a script that refuses every link |
| 3 | `review` and `close` end as `tl` does. The cases are: (a) exit status 0; (b) exit status 7; (c) `tl` sends itself SIGTERM, and the test sees the signal and not a status; (d) the same with SIGPIPE; (e) the same with SIGXFSZ; (f) SIGINT during a launch; (g) a wrapper that the system cannot start. In each of (a) to (f), `tl` has the process ID of the script. In (d) and (e) the stand-in is a shell script, because Python ignores both signals again when it starts. In (f) the test sends SIGINT to the process group. The stand-in for `tl` catches the signal, works for one more second, and then writes its last line, and the script does not kill it before that. In (g) the script gives the reason and exits 1 | a launch as a child process, even one that passes on statuses and ignores SIGINT; an `os.execv` without the defaults of ruling 5 |
| 4 | When stdout is closed, and when its reader has ended, `record` writes the waiver once, and says on stderr that the waiver is in the log. The test reads stderr while the script runs, and when the message arrives, the stand-in has already recorded the waiver. The script prints no traceback and exits 1. When the tree of the waiver is also wrong, the script says that too. When stdout is closed, and `check waive` prints a text and refuses with exit status 7, `record` says that the output is lost, does not say that a waiver is in the log, and exits 7 | a message before the write; a message about a waiver after a refusal; a lost output that the script does not mention |
| 5 | In every case but (c), the test sends SIGINT to the process group, after the stand-in has written a file to say that it is ready. (a) While `tl status` or `tl next` waits, the script says that nothing was written, and exits 130. (b) The signal arrives while `check waive` runs. In one run it ends the stand-in for `tl`, and in another run the stand-in catches it and exits 130. In both, `record` says that the waiver may be in the log, and exits 130. (c) SIGTERM ends the stand-in during `check waive`. `record` says the same as in (b), and exits 143. (d) The stand-in catches the signal and finishes the waiver, in one run after one SIGINT and in another after two. `record` prints the output of the stand-in and exits 0, and one waiver is recorded. (e) The stand-in prints more than a pipe can hold and ends. The test sends SIGINT while the script still waits to write that output, and then reads the output. `record` exits 0. In no case does the script print a traceback | a script that kills `tl` during the waiver; a handler that is removed when `check waive` ends; a claim that nothing was written when the waiver may be in the log |
| 6 | With a `json.py` on `PYTHONPATH` that exits 0, the script started as an executable file still does its work. The stand-in starts its own Python without that `PYTHONPATH`. The test gives the script a stdin that stays open and has one line. Wrappers that read stdin before they answer `status`, `next`, and `check waive` find it empty and do not wait. A review and a close read the line | the script started as `python3 evidence.py`; a stdin that the child processes share |
| 7 | The command `check` exits 0 and prints the tree for good evidence. It refuses in every case in which `close` refuses before it starts `tl session close`, with the same failures. The only command of `tl` that `check` starts is `tl status` | a command that reads only the output under the key `check` and skips the entries of `required`; a command that runs `tl next` |
| 8 | A run with the mutants `m1x` and `m1`, in this order, succeeds. `ci_mutants.py` prints the four lines of the report, then `RESULT completed success`. It never calls `gh run view --log`. `evidence.py` accepts that output. In `mutants.yml`, no step has the key `continue-on-error`, `if`, or `shell`, and the last step runs only `runner.py` | a script that reads the log of a successful run; a step that hides a failure |
| 9 | For a failed run, the script prints the line `MUTANT BAD  <name> SURVIVED`, with which `runner.py` reports a mutant that no test killed. It also prints `RESULT completed failure` and the last 60 lines of a longer log, and exits 1. A failing test's message that has a line of the report in it, as in run 53072850638, is not printed as a `MUTANT` line. A byte that is not UTF-8 does not stop the script. When the call for the conclusion prints `completed success` and exits 1, the script prints `RESULT UNKNOWN` without any `MUTANT` line and exits 1. `evidence.py` refuses that output. When the call for the log exits 1, the `RESULT` line is still there, and stderr has what `gh` said | a script that searches anywhere in the line; a script that ignores the exit status of `gh` |
| 10 | Before it pushes, `ci_mutants.py` refuses a mutant with two test files, and a mutant whose name is empty, has a space, starts with `-`, has a `/` in it, or ends with a line feed. It accepts the name `a.b_c-1` | a refusal after the push; a check only for spaces; a pattern whose `$` allows a line feed at the end |
| 11 | The limits test reports a file of 251 short lines, a file of few lines with a line of 81 characters, and an exempt file that keeps both limits, each from text that the test makes. It accepts 250 lines with a line feed after the last one, and a line of 80 code points of which one is outside the Basic Multilingual Plane. It counts CRLF, a lone CR, U+2028, and U+2029 as the end of a line, each in a case of its own. Its search finds a Python file that git does not track, in a folder that the test makes. The test reports a folder that has fewer than eight Python files | a limit that is off by one; a count of bytes or of UTF-16 units; a split at line feeds only; a search that asks git |
| 12 | `queueProblems` in `backlog-rules.ts` reports, with the message of ruling 11, a row in which the cell `spine` has no space on either side, a row in which a cell has no space on one side, and a row in which a cell has two spaces on one side | a parser that trims the cell and then decodes it; a refusal only by the schema |
| 13 | `runner.py` reports `KILLED` for a failure message in which the word `AssertionError` has text before and after it | a message that must start with the word |
| 14 | While `tl status` or `tl next` waits for two seconds, the script prints nothing and does not end, and it goes on after the answer. This test cannot rule out a time limit of more than two seconds, so the reviewer checks in the source that neither call has a `timeout` | a message while the script waits; a time limit of less than two seconds |

The tests are Vitest files under `test/tools/` and `test/docs/`. A test that
starts a script uses `test/tools/stand-ins.ts` and has the time limit
`scriptMillis`.

- `runScript` in that file starts a script with `python3` and does not return
  a signal. Add a helper that starts `evidence.py` as an executable file, in a
  process group of its own and with a time limit. The helper returns to the
  test the exit status or the signal that ended the script.
- The stand-in for `gh` always reports a successful run, and prints one log
  line without a step and a time. Let a test choose the conclusion, the log,
  and the exit status of each call, and let the log have the form of the
  example below.
- `test/tools/evidence-no-gate.test.ts` shows that `review` opens no saved
  output when no gate review is owed. In place of the outputs the test has
  named pipes that nothing writes to, so today a script that opens one waits,
  and the test fails. After ruling 4 such a script would no longer wait, so
  the test needs another way to detect that `review` opened a pipe. For each
  pipe, start a process that opens the pipe for writing. The system makes that
  process wait until somebody opens the pipe for reading. The test fails when
  one of these processes no longer waits.

- `test/docs/backlog.test.ts` has 249 lines, so put the tests of fact 12 in a
  new file, `test/docs/backlog-spacing.test.ts`.

The log of run 53072850638 has these two lines. In them, `<TAB>` and `<ESC>`
stand for a tab and an escape character. The first line is from a failing
test's message, and the second is from `runner.py`:

```
mutants<TAB>Run python3 runner.py "$RUNNER_TEMP/subject" mutants.json<TAB>2027-01-01T02:01:05.2004577Z <ESC>[31m+ required m1: the line b'MUTANT ok   m1 KILLED a.test.ts' is there 0 times<ESC>[39m
mutants<TAB>Run python3 runner.py "$RUNNER_TEMP/subject" mutants.json<TAB>2027-01-01T02:01:05.2611409Z MUTANT ok   control SURVIVED
```

## Documents

- `tools/coordinator/README.md`: describe the new command, the parts of
  rulings 1 to 6 that a user of the script needs, the source of the report of
  a successful run (ruling 8), and the meaning of `RESULT UNKNOWN`. Under
  "Limits of the script", say that the script can wait without end for `tl`
  (ruling 1). Say there too that the script does not detect it when somebody
  replaces the wrapper between two calls (ruling 2). Also say that a mutant
  lists exactly one test file, give the form of a mutant's name, and tell the
  coordinator to list `RESULT completed success` in every entry that must show
  a pass. Without that line, the script can accept the output of a failed run,
  in which a test may have printed the other lines.
- `docs/coordinating.md`, "Evidence and later edits": name `evidence.py check`
  as the way to check the evidence without starting a review or a close.
- `README.md` (F2 of `my9ny3cd-xbcu6y`): the README says that tarlatan can
  omit the reason why a review did not count for a settlement, and does not
  say when. The section "Settling a finding" in `docs/coordinating.md` lists
  four possible reasons, and three cases in which tarlatan gives none of them.
  Put the three cases in the README: no usable review on the current line ran
  after the coordinator logged the edit that settles the finding, the log does
  not say which tree the review was given, or none of the four reasons is
  true.
- `CHANGELOG.md` (F3 of the same review): say in which places of their JSON
  `status`, `next`, and `tl account` each print `notCounted`. `next --json`
  prints it only in the finding ledger. Check all three against the code.
- `docs/backlog.md`, by the coordinator: the work of Q17 that is left for the
  second session, and that the script refuses a bare name instead of finding
  it on `PATH`.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test.
- House style (`AGENTS.md`): readable-functional-code and effect-v4 for the
  tests, the module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Run every shell command from the worktree root. Run only quick checks of the
  files you change: their test files through `tl-test`, Prettier, the line
  width, and the prose linter. The new test of ruling 10 checks the width of
  Python files. For the other files, search for lines of more than 80
  characters. Do not use `bun run limits` for this, because it checks the
  whole project. Give the result lines of `tl-test` in the handoff. GitHub
  runs the checks of the whole project afterward.
- You cannot delete files. Do not create a scratch file in the repository.
- Do not edit `AGENTS.md`, `package.json`, `bun.lock`, `docs/backlog.md`,
  `tools/coordinator/ci-check.sh`, or anything under `.claude/`, `.github/`,
  or `tools/prose/`.
- If the sandbox refuses a check, say so in the handoff and finish the rest.
  The coordinator runs that check. Do not write `Work incomplete:` only
  because the sandbox refused a check.

## Done when

- The changed test files pass through `tl-test`, and no test is red at the
  handoff. The handoff lists every file changed and why, and says which test
  shows each fact.
- GitHub runs the full checks on the exact tree after the implementation, and
  again after each correction and each logged edit.
- Before each gate review, and before the close if the tree has changed since,
  the coordinator runs `ci_mutants.py` on GitHub with at least one mutant for
  each of facts 1 to 14. Before the first gate review, the coordinator records
  the list of mutants in a ruling.
- The coordinator runs its list of unusual inputs again on the final tree, and
  explains each difference from the run of 2027-01-01. The list and its
  results are `sweep.py` and `result.txt` in
  `~/Desktop/tarlatan-runs/dogfood-59`, outside the worktree. The coordinator
  adds `/dev/null` as an output to the list. The implementer does not need
  these files.
- Before the first gate review, the coordinator has an agent compare the
  documents and comments with the change. If the coordinator rewords a
  sentence after that, at any time before the landing, an agent compares that
  sentence too. The same agent also compares every sentence that the
  coordinator reworded in dogfood-57, from the change `my9m4nr8-690qd2` to the
  landing of that session, with the code and with the rulings of that session.

## Severities

- Major: the script starts a review or a close, or records a waiver, that it
  must refuse; it refuses good evidence in normal use; it loses work, or hides
  that it wrote to the log; or a test passes although its fact is false.
- Minor: any other wrong behavior, a statement in a document or comment that
  is false, or a fact with no test.
- Nit: wording and layout.

## Task review

Codex first reviewed the task at commit `52c8f5b` (`mydcpdxs-li0bfo`) and
raised eight major and five minor findings. The coordinator accepted all of
them:

- F1: `/dev/null` moves from fact 2 to the coordinator's list.
- F2: the limits test searches the folder (ruling 10, fact 11).
- F3 and F4: ruling 5 has a table of the results of `record`, and says from
  which point Ctrl-C no longer ends the script (facts 4 and 5).
- F5: the two signals go back to their defaults (ruling 5, fact 3). The
  coordinator repeated the reviewer's experiment with the same result.
- F6: under ruling 8, `ci_mutants.py` no longer reads the log of a successful
  run, so no step can print a line that the script takes for the report.
- F7: Python changes carriage returns in the log that it reads from `gh`. For
  a successful run the log is no longer read. For a failed run only a person
  reads the log, so this stays as it is today.
- F8: fact 7 and the text for `docs/coordinating.md` say what `check` starts.
- F9 and F10: some tests would have let a wrong script pass. Facts 1 to 14 now
  say what each test must observe.
- F11 and F12: the list after the table of facts says how the test helpers
  change and where the tests of fact 12 go.
- F13: "Done when" names the list of inputs, and the coordinator as the one
  who arranges the comparisons.

Codex reviewed the task again at commit `c5d2a96` (`myddrvei-7wsbix`) and
raised eight major and four minor findings. The coordinator accepted all of
them:

- F1: the test for `review` without a gate gets another sign that an output
  was opened (the text after the table of facts).
- F2: when `gh` fails to give the conclusion, `ci_mutants.py` prints `RESULT
  UNKNOWN`, which `evidence.py` refuses (ruling 8, fact 9).
- F3: `ci_mutants.py` no longer reads the log of a successful run, so no
  output of a test can take the place of a line of the runner. The owner
  agreed to this change of ruling 8.
- F4 to F7: facts 3 to 5 and 8 to 11 say more exactly what each test does.
- F8: a row with the wrong number of cells gets only the message about the
  number, as today (ruling 11).
- F9: the table of ruling 2 says which folders the script trusts.
- F10: the reviewer asked for a new review by an independent agent, because
  ruling 8 had changed after the first one. The second version had such a
  review. The present ruling has no invented procedure, so it needs none.
- F11: "Rules for the implementer" now lists the quick check of the line
  width.
- F12: fact 14 says what its test cannot show.

## Scope

In scope: the rulings, the facts in "Tests", and the changes in "Documents".
Out of scope: the two new scripts of the second session, new features of `tl`,
and any change in `src/`.
