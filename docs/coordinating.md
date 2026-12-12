# Coordinating a session

This page is for the person or agent who runs tarlatan's commands for
the owner, called the coordinator. The [README](../README.md) lists the
commands and [how it works](how-it-works.md) says what each one decides.
This page puts them in the order a session uses them, says where each
result is written, and names the refusals a coordinator meets most and
what to do about each. Names in angle brackets are yours; `tl` stands for
`bun <tarlatan>/src/facade/main.ts --config <file>` or the wrapper you
run it through.

## Before a session

Write the task as a file in the target repository and commit it. A
session hashes its task at `session open`, so a change to the file
afterward means a new session. A task that converges states:

- the problem with what was observed, and the files and lines involved;
- its input domain: which inputs and repository states the change must
  handle, and what it does outside them;
- its rulings, numbered, each saying who decided it;
- its tests as a table, each row a fact and a counterexample the test
  must not pass;
- the steps, the rules the agent works under, and when it is done.

Bring the supervisor worktree to the commit that contains the task before
anything reads it. `task review` and every launch read that worktree
and never your checkout, so a stale worktree gets a stale review.

Then run the task review and record the owner's answers:

```sh
tl task review <task file> [--include <design file>]... > task-review.out 2>&1
tl task ruling add --task <task file> --text <answer> --settles <opId>:<findingId>...
tl task status <task file>
```

The findings are in `<stateDir>/task-review.<opId>.last-message.txt`,
with a JSON block at the end. When you revise the task to answer them,
the task's digest changes and the review no longer matches the task.
`session open` then prints `task review: no usable review`. That line is
expected. To record that the findings were answered, add a ruling with
`--settles` for each finding, recorded against the revised file; `task
status` shows it in force on the current digest.

## The loop

```sh
tl session open --tranche <id> --task <task file>
tl implement --waive            > implement.out 2>&1
tl review --waive --attest      > review1.out 2>&1
tl correct --findings <file> --waive --attest > correct1.out 2>&1
```

Open with no client flags. The configuration's `clients` block records
the session's policy: who implements and corrects, who reviews first,
between rounds and at the gate, and on what scope
(see the default schedule in [how it works](how-it-works.md)). A review
launched with no flags runs what the schedule owes; restating the
schedule with `--reason` is refused with `NoDeparture`.

Before each launch, run `tl next`. It lists every command with
`allowed` or the reasons it would be refused, and names the review the
schedule owes. `tl status` gives the whole state as JSON.

Send each launch's output to a file and read the result at the end of
the file. A launch prints one `{"_tag":"Launching","opId":...}` line on
stderr when it records its intent, then its result alone on stdout; `--follow`
adds the client's stream on stderr. If you lose the terminal, `tl await
<opId>` waits for the same result.

Where each step's output lands, in `<stateDir>`:

| File | Holds |
|---|---|
| `<session>.<opId>.brief.md` | what the agent was told |
| `<session>.<opId>.handoff.md` | the agent's final report |
| `<session>.<opId>.last-message.txt` | a Codex step's last message (a review's findings block) |
| `<session>.<opId>.raw.jsonl` | the client's raw output |
| `<session>.findings-draft.md` | the findings of the last review |

Between steps, run the project's checks on the session's tree with `tl
check`, or record a waiver with `tl check waive --note <reason>`. When
a `checks` block is configured, a review waits for a check or a
waiver (`CheckRequired`). Tarlatan refuses to rerun a check whose setup
failed, with `AlreadyChecked`; `tl check --again` runs it once more. If you run
the checks yourself instead, run them on the supervisor worktree, and
keep the machine awake for the whole run: a check that spans a sleep can
fail by the hundred on timeouts.

## Findings

Check each finding against the code before acting on it. Then:

- pass it to the corrector in the findings file: your notes, then the
  review's findings block verbatim;
- first record any decision the corrector would otherwise guess, with
  `tl ruling add --text <text>`, so the corrector and every later
  reviewer see it;
- record a result of your own, such as a failed check, the same way;
  the next review reads it in its brief;
- overrule a finding that is wrong or out of scope with `tl overrule
  [<reviewOpId>:]<findingId> --note <reason>`, when the owner agrees;
- bring a product question to the owner.

A correction follows a review that asked for changes. After a review
with no findings, `correct` is refused; put the requirement in a ruling
and let the next review raise it. Corrections are limited per session;
`tl rounds grant <n> --note <reason>` adds more, and `session close
--unconverged` ends a session that will not converge.

## Edits between steps

The worktree is the session's record. After an edit the agents did not
make, by the owner or the coordinator, tarlatan refuses the next launch
as `Drift` until the edit is logged:

```sh
tl change --by owner|coordinator --note <why>
```

The change and its patch then appear in the next review's and
correction's briefs. To return to an earlier point, use `tl back-up`
rather than editing files by hand.

## Refusals a coordinator meets

| Refusal | Meaning | What to do |
|---|---|---|
| `QuotaHeld` | the pacing policy holds the client's window | launch again with `--waive` when the owner allows it |
| `LockHeld` | another command holds the project lock, usually a running launch | wait for it; `ruling add` fails the same way during a launch |
| `Drift` | the worktree differs from the session's tree | log the edit with `tl change`, or undo it |
| `NoDeparture` | `--client`, `--scope` or `--reason` restate the schedule | launch without them |
| `CheckRequired` | a review needs a check or waiver on this tree | `tl check`, or `tl check waive --note` |
| `GateReviewOwed` | `close --finished` needs a gate review that stands | run the review `tl next` names, or close `--without-gate --note` with the owner's agreement |
| `PinMismatch` | the installed client is not the pinned version | restore the pinned binary; never edit the pin to match |

## When a launch does not return

A launch waits until the client's output closes, which can be later
than the client's exit when a process it started still has its
output open. Tarlatan never signals a client. Interrupt tarlatan, read `tl
status`, and once the client's processes have stopped, record that with
`tl step-ended <opId> --grant <grantId>`; then close the session
`--interrupted` (see how a coordinator waits in
[how it works](how-it-works.md)).

## Closing

`tl session close --finished --attest` needs the owner's decision, and so
does every push, tag and release. Apply the session's work to the target's
branch, run the full checks there, and stage named files, never a
directory.

## Traps

- Each launch needs the target's dependencies in the supervisor
  worktree (for a Bun project, `node_modules` copied in), refreshed when
  the lockfile changes.
- The pinned Claude must be the one on `PATH`. An updater that replaces
  it makes the next launch refuse `PinMismatch`.
- Never run `codex` directly against `<stateDir>/codex-home`: it plants
  files there, and the next Codex launch refuses `CodexHomeRefused`.
- A subagent or script that runs git for you should name the repository
  on every call (`git -C <absolute path>`), so that no git command runs
  in the wrong repository.
