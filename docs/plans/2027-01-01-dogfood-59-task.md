# dogfood-59: repair evidence.py and ci_mutants.py, and limit the Python files

Status: draft. The owner has not approved the session.

This is the first of two sessions on Q17 in `docs/backlog.md`. On 2027-01-01
the owner agreed to split Q17. In the second session, the implementer writes
two new scripts: one lists the sentences that changed after a comparison with
the code, and the other calculates the cost of a review.

Invented procedures: one, in ruling 8. Its review is under "Ruling 8: claims
and limits".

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
- `ci_mutants.py`: the text that `gh run view --log` prints for one run of
  `mutants.yml`. Each line has the job, a tab, the step, a tab, a time, a
  space, and the text that the step printed. Ruling 8 gives the exact form.
- The Python files in the folder `tools/`, in git or not.

## Rulings

The owner agreed to rulings 1, 7, and 10 on 2027-01-01, after the coordinator
recommended them. On the same day he agreed to two parts of other rulings:
what `record` says and how it exits when `check waive` is cut off (ruling 5),
and that ruling 8 reads the lines of every step. The coordinator made the
rest. The task reviewer may question the coordinator's rulings. The
implementer treats all the rulings as final.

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
   | Python's own modules | the Python installation | the standard library | nothing: Python ignores `PYTHONPATH`, and the script goes on (ruling 6) |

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
   Nothing in the script runs after either one, so the exit status, the
   signals, and the output are then those of `tl`. Python ignores SIGPIPE and
   SIGXFSZ, and a program started with `os.execv` would inherit that. The
   script therefore sets both signals back to their defaults first, as
   `subprocess.run` does for a child process. If the system cannot start `tl`,
   the script refuses with exit status 1. `record` still starts `check waive`
   as a child process, because `record` reads what `check waive` prints. In
   `record`:

   - Until `check waive` starts, Ctrl-C has the effect that ruling 1 gives.
     Just before the script starts `check waive`, it sets a handler for SIGINT
     that does nothing, and keeps it until the script ends. So Ctrl-C no
     longer ends the script or kills `tl`, and a second Ctrl-C changes
     nothing. The system resets the handler in the child process.
   - When `check waive` has ended, the script passes on its output. The result
     then depends on how `check waive` ended:

     | `check waive` | Message on stderr | Exit status of `record` |
     |---|---|---|
     | exited 0, and its output has the current tree | none | 0 |
     | exited 0, and its output has another tree or none that can be read | the waiver is in the log, and its tree is wrong or unknown, as today | 1 |
     | exited with a status other than 0 and 130 | none from the script about the log | that status, as today |
     | was ended by a signal, or exited 130 | the waiver may be in the log, and `tl status` shows whether it is | 128 and the number of the signal, or 130 |

   - If the script cannot write the output of `check waive` to stdout, it says
     on stderr that the output is lost. After exit status 0 of `check waive`
     it also says that the waiver is in the log, and exits 1. In the other
     rows the exit status stays as in the table. The script prints no
     traceback, also not when Python closes stdout at the end.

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
8. For a run that concluded `success`, `ci_mutants.py` copies a line of the
   log only when it has the form of a line that `runner.py` prints. The
   coordinator invented this procedure:

   - The script reads the log of `gh` as bytes and decodes it as UTF-8, with a
     replacement character for a byte that is not UTF-8. Today Python turns
     every carriage return in the log into a line feed. A line of the log ends
     at a line feed and nowhere else. It has the job, a tab, the step, a tab,
     an optional byte order mark, a time in the form
     `YYYY-MM-DDTHH:MM:SS.<digits>Z`, one space, and the text. A further tab
     belongs to the text. The script ignores a line that does not have this
     form.
   - When the run concluded `success`, the log must have exactly one text for
     the control, exactly one for each mutant in `mutants.json`, the list that
     the coordinator gives to the script, and exactly one for the total. These
     are the forms of the three kinds of text. `<name>` is the name of the
     mutant, `<rest>` is any text, and `<n>` is the number of mutants in the
     list.

     ```
     MUTANT ok   control SURVIVED
     MUTANT ok   <name> KILLED <rest>
     MUTANT total <n> and a control; 0 not as wanted
     ```

     The script then prints these texts in the order in which the log has
     them, and `RESULT completed success` as before. If one of these texts is
     missing, or is there more than once, the script prints none of them. It
     prints `RESULT UNREADABLE REPORT` instead of `RESULT completed success`.
     It then prints the last 60 lines of the log unchanged, even when they
     have `MUTANT` texts in them, and exits 1.
   - When the run did not conclude `success`, the script prints each text that
     starts with `MUTANT `. Then, as today, it prints the `RESULT` line with
     the status and the conclusion, prints the last 60 lines of the log, and
     exits 1.
   - Wherever the script prints the last 60 lines of the log, a line ends at a
     line feed only.

   The coordinator searched the source for another rule that picks out the
   runner's lines, and found only the pattern `(MUTANT .*)` in the function
   `report` of `ci_mutants.py`. This procedure replaces that pattern.

   Before it pushes, the script also refuses a mutant whose name does not
   match `[A-Za-z0-9][A-Za-z0-9._-]*`. Every name in the lists of dogfood-57
   and dogfood-58 matches it.
9. The implementer rewraps `ci_mutants.py`, `runner.py`, and the line of
   `evidence_tl.py` that is too wide to 80 columns. The behavior and the
   messages of these files change only where rulings 1 to 8 ask for it.
10. A new test, `test/tools/python-limits.test.ts`, fails for a Python file
    under `tools/` with more than 250 lines or a line of more than 80
    characters. It counts as `eslint.limits.rules.js` does. It searches the
    folder itself and does not ask git, so it also finds a file that the
    implementer has just added. It has one exemption,
    `tools/prose/tell_lint.py`, because that file is a copy from the owner's
    Skills repository. The owner approved this exemption, so the rule in
    `AGENTS.md` against new allowlist entries does not forbid it. No other
    exemption is allowed. The test also fails when the exempt file no longer
    breaks either limit, so that the coordinator removes the exemption after
    Skills fixes the file. It fails when it finds fewer than eight files, the
    number that `tools/` has today, so that a broken search does not pass.
11. In `test/docs/backlog-rules.ts`, a cell of the Queue needs exactly one
    space on each side. `queueProblems` checks the spaces before it decodes
    the cell, and reports a cell with other spacing in the message `<line>: a
    cell needs one space on each side`. The other messages stay the same, also
    the one for a row with too many cells.

### Ruling 8: claims and limits

On 2027-01-01 an agent that had not worked on ruling 8 tried to find a log for
which the ruling fails. This reviewer ran the real `runner.py` with a stand-in
for `bun`, and applied the ruling to the output. Its verdict was "approve with
changes". After the review, the coordinator corrected the statements about the
ruling, and added the form that a mutant's name must have. The rest of ruling
8 is the version that the reviewer tested, so the reviewer's results still
apply to it.

| Claim | Evidence |
|---|---|
| For a successful run whose log has every line that `runner.py` printed, the script prints exactly those lines or refuses | each line of the runner has its own form, and each form may have only one text; the coordinator's and the reviewer's comparisons, below; facts 8 and 9 under "Tests" |
| A text that has none of the three forms never causes a refusal | the reviewer's comparison; fact 8 |
| The logs of two runs of dogfood-58, 53072850638 and 53084886552, each have the seven lines that `runner.py` printed in that run, and ruling 8 finds exactly those | the ruling applied to both logs |

Before that review, the coordinator wrote ruling 8 as a program, called the
trial script here, and ran it on made-up logs. Each log had the lines of a
runner with one or two mutants, up to two extra texts from a list of ten, and
in most cases one of the runner's lines left out. A second program made the
logs. It recorded which lines it had put in as the runner's, and compared them
with the output of the trial script. There were 6,327 logs, 6,180 of them
different:

- In 1,332 logs every line of the runner was there. The trial script printed
  exactly those lines for 642 of them. It refused 690, each with an extra text
  in one of the three forms.
- In 4,995 logs a line of the runner was missing. The trial script refused
  4,434 of them, and printed a test's text for 561.

The reviewer made 7,137 other logs with every line of the runner. The trial
script printed a wrong line for none of them.

| Limit | What happens |
|---|---|
| A test prints a whole line in one of the three forms | the script refuses a good run, and refuses it again until the test stops printing the line. If the line is a `KILLED` line, the coordinator can give the mutant another name and start `ci_mutants.py` again. The lines of the control and the total have no mutant's name, so for those the coordinator reads the log by hand |
| A test ends its output without a line feed just before the report | the script refuses a good run |
| GitHub's log lacks a line of the runner, and a test printed a text of the same form | the script prints the test's text, which can give the name of the wrong test file after `KILLED`. The run concluded `success`, so the runner had found every mutant killed |
| A run failed, and a test printed a text that starts with `MUTANT ` | the script prints the text and exits 1. `evidence.py` accepts such an output unless the entry's `lines` have `RESULT completed success`, as it does today (see "Documents") |
| A step other than the one that runs `runner.py` prints a whole line in one of the three forms | the script refuses a good run. The ruling does not look at the name of the step. The other steps only prepare the run. None of them printed such a line in the two logs |
| `gh` changes the form of its log lines | the script refuses every successful run |

The reviewer recommended another rule. Of all the texts in the three forms of
ruling 8, that rule looks only at the last ones, as many as the report has
lines. They must be the control, each mutant in the order of the list, and the
total. With that rule the script would refuse fewer good runs. In some of the
reviewer's logs, a test printed a text in one of the three forms during or
after the report. For some of those logs, a script with the recommended rule
printed a wrong line. With ruling 8 the script printed no wrong line for any
of them: it printed the right lines or refused. The coordinator therefore kept
ruling 8.

## Tests

| # | Fact | Counterexample the test must reject |
|---|---|---|
| 1 | With a wrapper `tl` on `PATH` and another in the current folder, every command refuses `--tl tl`, runs neither, and gives `./tl` as an example. `--tl ./tl` runs the one in the current folder, and the test reads which one ran. A path `link/../tl`, in which `link` is a symbolic link to another folder, runs the wrapper that the system finds there. The empty string and `-x` are refused | a lookup on `PATH`; a path that is normalized before it is used |
| 2 | Every command refuses when the evidence file is a named pipe with no writer, or a folder. Every command that opens the saved outputs also refuses when the output under the key `check`, or the output of an entry of `required`, is one of these. The message says that it is not a regular file. The test fails when the script does not end in time. A symbolic link to a regular file is accepted in each place | a script that waits for the pipe; a refusal that comes only from the form of the text; a script that refuses every link |
| 3 | `review` and `close` end as `tl` does: with exit status 0, with 7, and by SIGTERM that `tl` sends to itself, where the test sees the signal and not a status. `tl` has the process ID of the script. A wrapper that sends itself SIGPIPE ends by it. The test sends SIGINT to the process group during a launch. The stand-in for `tl` catches the signal, works for one more second, and then writes its last line, and the script does not kill it before that. When the system cannot start the wrapper, the script gives the reason and exits 1 | a launch as a child process, even one that passes on statuses and ignores SIGINT; an `os.execv` without the defaults of ruling 5 |
| 4 | When stdout is closed, and when its reader has ended, `record` writes the waiver once. Its message says that the waiver is in the log, and when the message appears, the stand-in has already recorded the waiver. It prints no traceback and exits 1. When the tree of the waiver is also wrong, the script says that too. When `check waive` refuses with exit status 7 and stdout is closed, `record` exits 7 and does not say that a waiver is in the log | a message before the write; a message about a waiver after a refusal |
| 5 | The test sends SIGINT to the process group after the stand-in has written a file to say that it is ready. While `tl status` or `tl next` waits, the script says that nothing was written. While `check waive` runs and the signal ends the stand-in, and when the wrapper exits 130, `record` says that the waiver may be in the log. In these cases the script prints no traceback and exits 130. When the stand-in catches the signal and finishes the waiver, `record` passes on its output, and exits 0 with one waiver recorded. An interrupt after `check waive` has ended does not change the result | a script that kills `tl` during the waiver; a claim that nothing was written when the waiver may be in the log |
| 6 | With a `json.py` on `PYTHONPATH` that exits 0, the script started as an executable file still does its work. The stand-in starts its own Python without that `PYTHONPATH`. The test gives the script a stdin that stays open and has one line. Wrappers that read stdin before they answer `status`, `next`, and `check waive` find it empty and do not wait. A review and a close read the line | the script started as `python3 evidence.py`; a stdin that the child processes share |
| 7 | The command `check` exits 0 and prints the tree for good evidence. It refuses in every case in which `close` refuses before it starts `tl session close`, with the same failures. The only command of `tl` that it starts is `tl status` | a command that reads only the output under the key `check` and skips the entries of `required`; a command that runs `tl next` |
| 8 | For a log with the line of run 53072850638, in which a failing test's message contains a line of the report, `ci_mutants.py` prints each line of `runner.py` once, in the order of the log, and nothing of the message. With two mutants `m1` and `m1x`, the output has the whole line of each. An extra text `MUTANT BAD  m1 SURVIVED` in a successful run changes nothing. A report line with a byte order mark before its time is found. One without a time, or with a word before `MUTANT`, is not | a script that searches anywhere in the line, or compares a name only by its start |
| 9 | When the log of a successful run lacks the control, a mutant's line, or the total, has a total with another number, or has two lines for the control, for one mutant, or for the total, `ci_mutants.py` prints `RESULT UNREADABLE REPORT` with no `MUTANT` line before it, and exits 1. The two lines for one mutant have different test files. After that the script prints exactly the last 60 lines of a longer log, with a carriage return in one of them unchanged. `evidence.py` refuses that output. For a failed run, the script prints the `BAD` line and `RESULT completed failure`, and exits 1 | a script that takes the first of two lines, or removes repeated texts; a tail of 59 or 61 lines |
| 10 | `ci_mutants.py` refuses a mutant whose name is empty, has a space, starts with `-`, or has a `/` in it, before it pushes. It accepts `a.b_c-1` | a refusal after the push; a check only for spaces |
| 11 | The limits test reports a file of 251 lines and narrow lines, a short file with a line of 81 characters, and an exempt file that keeps both limits, each from text that the test makes. It accepts 250 lines with a line feed after the last one, and 80 characters of which one is not ASCII. Its search finds a Python file that git does not track, in a folder that the test makes, and reports a folder with fewer than eight | a limit that is off by one; a count of bytes; a search that asks git |
| 12 | `queueProblems` in `backlog-rules.ts` reports, with the message of ruling 11, a row in which the cell `spine` has no space on either side, a row in which a cell has no space on one side, and a row in which a cell has two spaces on one side | a parser that trims the cell and then decodes it; a refusal only by the schema |
| 13 | `runner.py` reports `KILLED` for a failure message in which the word `AssertionError` has text before and after it | a message that must start with the word |
| 14 | While `tl status` or `tl next` waits, the script prints nothing and does not end. The stand-in says that it is ready, waits for two seconds, and then answers, and the script goes on | a message or a limit of the script |

The tests are Vitest files under `test/tools/` and `test/docs/`. A test that
starts a script uses `test/tools/stand-ins.ts` and has the time limit
`scriptMillis`. `runScript` in that file starts a script with `python3` and
does not return a signal. Add a way to start `evidence.py` as an executable
file, in a process group of its own, with a time limit, and with the signal
that ended it. The stand-in for `gh` prints one log line, without a step and a
time. Change the stand-in so that it prints a complete report in the form of
ruling 8, and change no test to accept the old form. Keep the test that
`review` opens no output when no gate review is owed.
`test/docs/backlog.test.ts` has 249 lines, so put the tests of fact 12 in a
new file, `test/docs/backlog-spacing.test.ts`. These are two lines from the
log of run
53072850638. `<TAB>` and `<ESC>` stand for a tab and an escape character. The
             first line is from a failing test's message, and the second is
             from `runner.py`:

```
mutants<TAB>Run python3 runner.py "$RUNNER_TEMP/subject" mutants.json<TAB>2027-01-01T02:01:05.2004577Z <ESC>[31m+ required m1: the line b'MUTANT ok   m1 KILLED a.test.ts' is there 0 times<ESC>[39m
mutants<TAB>Run python3 runner.py "$RUNNER_TEMP/subject" mutants.json<TAB>2027-01-01T02:01:05.2611409Z MUTANT ok   control SURVIVED
```

## Documents

- `tools/coordinator/README.md`: the new command, rulings 1 to 6 where a user
  of the script needs them, and the meaning of `RESULT UNREADABLE REPORT`.
  Under "Limits of the script", say that the script can wait without end for
  `tl` (ruling 1), and that it does not notice a wrapper that somebody
  replaces between two calls (ruling 2). The README also gives the form of a
  mutant's name, and says to list `RESULT completed success` in every entry
  that must show a pass.
- `docs/coordinating.md`, "Evidence and later edits": name `evidence.py check`
  as the way to check the evidence without starting a review or a close.
- `README.md` (F2 of `my9ny3cd-xbcu6y`): the README says that tarlatan can
  omit the reason why a review did not count for a settlement, and does not
  say when. The section "Settling a finding" in `docs/coordinating.md` lists
  four possible reasons, and three cases in which tarlatan gives none of them.
  Put the three cases in the README: no usable review on the current line ran
  after the edit that settles the finding, the log does not say which tree the
  review was given, or none of the four reasons is true.
- `CHANGELOG.md` (F3 of the same review): say in which places of their JSON
  `status`, `next`, and `tl account` each print `notCounted`. `next --json`
  prints it only in the finding ledger. Check all three against the code.
- `docs/backlog.md`, by the coordinator: what Q17 still has, and that the
  script refuses a bare name instead of finding it on `PATH`.

## Rules for the implementer

- Do not loosen, delete, or skip an existing test.
- House style (`AGENTS.md`): readable-functional-code and effect-v4 for the
  tests, the module and declaration limits, 80 columns, TSDoc on exports, no
  lint-disable comments.
- Run every shell command from the worktree root. Run only quick checks of the
  files you change: their test files through `tl-test`, Prettier, and the
  prose linter. Give the result lines of `tl-test` in the handoff. GitHub runs
  the checks of the whole project afterward.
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
  documents and comments with the change, and again compare each sentence that
  changes after that. The same agent also compares every sentence that the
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

Codex reviewed the task at commit `52c8f5b` (`mydcpdxs-li0bfo`) and raised
eight major and five minor findings. The coordinator accepted all of them
except one part of F6:

- F1: `/dev/null` moves from fact 2 to the coordinator's list.
- F2: the limits test searches the folder (ruling 10, fact 11).
- F3 and F4: ruling 5 has a table of the results of `record`, and one point
  from which Ctrl-C has no effect (facts 4 and 5).
- F5: the two signals go back to their defaults (ruling 5, fact 3). The
  coordinator repeated the reviewer's experiment with the same result.
- F6: ruling 8 still reads the lines of every step. The reviewer asked for the
  step to be specified, or for the wider refusal to be stated. It is now in
  the table of limits. A rule about the step's name would change the procedure
  that an agent has already tested, and would depend on the name that `gh`
  prints.
- F7: the script reads the log as bytes (ruling 8, fact 9).
- F8: fact 7 and the text for `docs/coordinating.md` say what `check` starts.
- F9 and F10: the facts say what each test must observe.
- F11 and F12: the text after the table of facts.
- F13: "Done when" names the list of inputs, and the coordinator as the one
  who arranges the comparisons.

## Scope

In scope: the rulings, the facts in "Tests", and the changes in "Documents".
Out of scope: the two new scripts of the second session, new features of `tl`,
and any change in `src/`.
