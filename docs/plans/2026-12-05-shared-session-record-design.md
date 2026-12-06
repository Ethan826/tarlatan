# The shared session record: `tl check` and `tl change` (design for v0.3.0)

Status: draft for the owner's approval. The owner chose, on 2026-12-05:
gate strength (b), checks in a fresh export run unsandboxed (2), close
on the reviewed tree plus logged changes (b), and approach A (a check
step and a current tree in the session record). The builder check's
nine questions and corrections, and the adversarial review's fixes
(including an independent reviewer's nine findings), are folded in
(2026-12-05).

This is the second of v0.3.0's three projects (assisted-cycle plan,
"v0.3.0's scope and the TTY gate"). The first, coordinator plumbing
(quiet launches, `tl await`, step cost), landed as dogfood-19 to -21.
The third, authority (the delegation event, the TTY gate), follows it.

## Intent

Two things the reviewer and the close rely on happen outside the
session record today:

1. **The owner's check.** `~/.config/tarlatan/check.sh` runs `bun run
   docs`, `check` and `test` in the supervisor worktree between steps,
   unsandboxed, outside tarlatan. Its result reaches the session only
   when the coordinator writes it into a `ruling add` (R2 to R6 of
   dogfood-19). The reviewer judges the implementer's claims, not
   recorded results; Waxwing's 57 to 78 minute verify and durable-effect's
   long checks have no place to run (roadmap A2; durable-effect 5, 13).
   The result also depends on ignored paths (`node_modules`, `.build`)
   no reviewer saw.
2. **Hand edits.** When the owner or the coordinator edits the worktree
   between steps (the standing one-line test fix of 2026-12-04, for
   one), nothing records it. Before a review the edit silently becomes
   part of "the agent's diff"; after a review it makes `correct` and
   `close --finished` refuse with `TreeChanged`, and the only way on is
   a full re-review. The design's `Drift` hold (agent-supervisor design,
   "Drift and the clean-tree rule") is typed and has release rules, but
   nothing ever creates it, and `adopt` and `restore` were never built.

The owner ruled (2026-12-05) that hand edits are required to go through
a logged command, and (2026-12-04) that `tl check` records its results
on the session. This design gives the session one notion of "the tree
we are on", records how it got there, and ties check results to it.

## Goals

- G1. `tl check` runs the target's configured check commands on a fresh
  export of the session's current tree and records each command's
  outcome and output in the session record.
- G2. `review` and `close --finished` refuse unless a completed check,
  or the owner's logged waiver, is recorded on the tree they act on. A
  failing check does not refuse either; the review brief and the close
  show it.
- G3. `tl change --by <who> --note <reason>` records an edit made between
  steps: the paths, the diff, the reason, who, and the new tree.
- G4. Any step refuses when the worktree differs from the session's
  current tree, naming `tl change`.
- G5. `correct` and `close --finished` accept the last reviewed tree
  followed only by logged changes; close shows those changes beside the
  attestation.
- G6. `tl check` is a step: quiet launch, `--follow`, `tl await`,
  `status`, `next`, interruption handling.

## Non-goals

- A sandbox for checks. Commands run with the owner's rights, as
  `check.sh` does today (owner's choice 2). The Seatbelt check profile
  of the 2026-11-23 proposal goes to the roadmap.
- Verifying who ran `tl change`. `--by` is recorded as given; project 3's
  delegation event checks it.
- Parsing check output (test counts, failing test names). Exit status is
  the outcome; the output is evidence.
- Linux launches (agent-run tests ruling 8). The check step itself has
  nothing macOS-specific, but it is tested on macOS only, as launches are.
- Changing the agent's in-sandbox tests (`tl-test`). They stay the
  agent's feedback (agent-run tests ruling 1).

## Anti-goals

- A check whose result depends on what the agent left outside the
  reviewed tree. That is the gap this project closes.
- A second, unlogged way to change the tree: an "adopt" or "accept the
  worktree" command that records no paths, diff or reason.
- A check that blocks a review from seeing a failure. Failing checks go
  to the reviewer.
- A record that outlives the tree it is about: a check result or a
  review applying to a tree that has since changed.

## Constraints

- The project's architecture: Domain (pure, total), Features (decisions),
  Program (orchestration), Runtime (effects), facade with no logic
  (AGENTS.md). House limits: 250 lines per module, 80 columns, the
  declaration budgets, TSDoc on exports.
- Tarlatan does not signal processes, except through `tl-test`'s guarded
  process-group holder (`runtime/test-group.ts`, `killGroup` with
  `mayKillGroup`), which is on the process gate's list.
- The log format rises from 4 to 5 for the new events (`knownLogVersion`
  in `domain/store-version.ts`); v0.2.x and v0.3.0-before-this refuse a
  format-5 log, as format 4 was refused by v0.2.3 (dogfood-20).
- Everything a launch reads is inside the session's worktree or the state
  directory (lesson of dogfood-16).
- The check holds the project lock for its whole run, as `task review`
  holds it for its Codex run (the owner was told, 2026-12-02).

## Approaches

The owner chose A on 2026-12-05.

| Approach | What it gives | Cost | |
|---|---|---|---|
| A. A current tree in the session record; `tl check` as a step kind | Results keyed to tree ids; one drift rule for every step; check awaitable, resumable, in status | Most of the design below | Chosen |
| B. Same record; `tl check` as a plain owner command outside the step machinery | Smaller: no attempt events, no interruption handling | A 70-minute run holds a terminal, cannot be awaited, an interruption leaves nothing to resume | Rejected |
| C. Each `tl change` committed onto the session branch | Changes visible in git history | Moves the worktree's HEAD, which the design treats as drift; coordinator commits in the target's history before close | Rejected |

Where the checks run, the owner chose (2) of three:

| Option | Result depends on | Cost |
|---|---|---|
| 1. In the supervisor worktree, unsandboxed | The tree and every ignored path in it | Cheapest; incremental builds stay warm |
| 2. A fresh export of the snapshot tree, no git directory, unsandboxed (chosen) | The tree and a configured setup command | Waxwing's build starts cold; agent code runs with the owner's rights, as now |
| 3. As 2, under a Seatbelt check profile | As 2, and the profile bounds what tests reach | About twice the project: profile, cache grants, hostile-test live case; macOS only |

## Design

### 1. The current tree

The session fold (`foldSession`, `features/session.ts`, with its steps
in `features/session-*.ts`) gains `currentTree: Option<Revision>`,
computed, never stored. It is defined only in the states where some
command compares against it (section 3): `OpenNoAttempt` and
`AwaitingHandoff` with a usable attempt. In an unusable
`AwaitingHandoff`, `Interrupted` and `Rejected` the worktree holds work
nobody accepted, and no command of section 3 runs there. Its value is the tree of the latest of
these on the session's current line (`features/session-line.ts`), in log
order:

| Event | Current tree becomes |
|---|---|
| `SessionOpened` | the tree the session opened on (`KeptAtOpen`) |
| a usable finished `implement` or `correct` attempt on the line | its end tree (`KeptAtEnd`) |
| `ChangeRecorded` (new, section 2) after that point | its `to` tree |
| a completed restore (retry, back-up) | the tree it restored |

A review and a check never move it. A restore sets the current tree
outright, so the changes recorded before it no longer bear on the
current tree; they stay in the log as history and still count in
section 5's accepted set, which is about trees, not about positions.

When the tree that would be current was not kept (a usable attempt
whose end snapshot failed, which status lists in `noKeptEndTree`), the
current tree is none. Every command of section 3 then refuses with
`CurrentTreeUnknown`, naming `back-up` or `close --abandoned`. `tl
change` refuses too: logging the agent's whole step as a hand edit
would misattribute it (adversarial review, finding 8).

Every `ChangeRecorded` tree is kept on a private ref, as attempt trees
are (`domain/kept-snapshots.ts`); `KeptPoint` gains a change kind.

### 2. `tl change`

```
tl change --by owner|coordinator --note <reason>
```

Preconditions, each a typed refusal:

- a session is open in `OpenNoAttempt`, or in `AwaitingHandoff` with
  a usable attempt (`usable` true). An unusable attempt's partial work
  is never logged as a hand edit (adversarial review, finding 1);
- the worktree's HEAD is the session's base (`headOnBase`): a commit in
  the worktree is not a change;
- the snapshot passes the raw checks;
- the snapshot differs from the current tree (`NothingChanged`).

`--by` and `--note` are required; the note is one non-empty line (the
builder states its bound in the docs). There is no protected-path rule:
the design's protected-digest compare and `release-protected` were
never built, and this project does not build them.

Under the project lock, `tl change` takes the snapshot, keeps it on a
private ref, computes the change with `git diff-tree` between the
current tree and the snapshot (each path with its status: added,
modified, deleted, type or mode changed; and the patch), publishes the
patch as a state file with its SHA-256, and appends `ChangeRecorded {
sessionId, opId, by, note, from, to, paths, patchFile, patchDigest }`.
Stdout is one JSON object: `opId`, `from`, `to`, `paths`.

`tl change` launches nothing: no grant, cost or approval hold. It is an
owner act, and under project 3 it falls under the TTY gate and the
delegation; the coordinator's use of it rests on a standing
authorization, as the one-line test fix does today. That standing rule
(2026-12-04) changes from "record it with `ruling add`" to "record it
with `tl change --by coordinator --note <the rule and what changed>`".
The assisted-cycle plan and the memory are updated when this lands.

### 3. Drift

`implement`, `correct`, `review`, `check`, `check waive` and `close
--finished` take a snapshot under the lock and compare it with the
current tree. (`implement`, `review` and `correct` already take one; the
others gain it. For `implement` the current tree is the opened tree or
a change logged before the first step, since `tl change` is allowed in
`OpenNoAttempt`.) A difference refuses the command with `Drift { current, found,
paths }`: `paths` lists the differing paths (`git diff-tree` between the
two trees), at most 50, with the count beyond. The refusal names `tl
change --by … --note …` to log the edit, or putting the edit back by
hand.

`back-up` checks drift where the current tree is defined
(`OpenNoAttempt`, usable `AwaitingHandoff`): there it runs from an
accepted state, and an unlogged edit would be discarded with nothing
recorded (`BackedUp` carries no paths). In an unusable
`AwaitingHandoff` and in `Rejected` it does not, and `retry` (only from
`Interrupted`) never does: the worktree then holds an attempt's
unfinished or rejected work, and the restore exists to discard it. A
hand edit made in those states is discarded with it, unlogged; both
commands require the owner's `--attest`. The design states this in the
docs as a limit. `close --abandoned`,
`--interrupted` and `--unconverged`, `ruling add`, `overrule`, `rounds
grant`, `reject` and `step-ended` do not check it either, as they do
not check the tree today.

Drift is a refusal computed by each command, not a stored hold: nothing
is appended for it. The design's `Drift` hold type, its `Adopted` event
and their release rules in `features/holds.ts` stay as they are, unused
by this project (they decode existing logs; removing them is a separate
cleanup).

`status` and `next` keep their contract of writing nothing
(`program/README.md`, status), so they do not take a snapshot and do not
report drift. A drift refusal is how the coordinator learns of it. The
builder may propose a read-only probe as a later item.

`back-up` is not refused for an unknown current tree (it is the way out
`CurrentTreeUnknown` names); it still needs its target's kept tree, as
today. The docs state two limits: the quiescence limit (a hand edit
made while a step runs is folded into that step's end tree, unlogged)
and the restore limit (a hand edit made in an unusable or rejected
state is discarded by the restore, unlogged). Amended with dogfood-22's
task review (finding F4).

Blind spot: the snapshot covers what git covers. An edit to an ignored
path is not drift and is never logged. The check's fresh export does not
see ignored paths, so such an edit cannot change a check result; the
agent's own in-sandbox runs can see it, and that is accepted.

### 4. `tl check`

```
tl check [--again] [--follow]
tl check waive --note <reason>
```

**Configuration.** The target's configuration (`tarlatan.json`) gains a
`checks` block. It is configuration, not part of the binding: the
binding is written once and has no rebind route
(`program/target-binding.ts`), so a bound list could never be edited.
Instead every `CheckIntended` records the commands it ran, and the
brief and status show them, so a changed list is visible per check.

```json
"checks": {
  "setup": { "argv": ["cp", "-cR", "/Users/…/tarlatan/node_modules", "."],
             "timeoutSeconds": 300 },
  "commands": [
    { "name": "docs",  "argv": ["bun", "run", "docs"],  "timeoutSeconds": 600 },
    { "name": "check", "argv": ["bun", "run", "check"], "timeoutSeconds": 900,
      "stopOnFailure": true },
    { "name": "test",  "argv": ["bun", "run", "test"],  "timeoutSeconds": 1800 }
  ]
}
```

`setup` is optional. `commands` has at least one entry, with unique
names under `domain/member-name.ts`'s rules. `stopOnFailure` (default
false) ends the run after that command fails; the rest are recorded as
skipped. A configuration without `checks` cannot run `tl check`, and
the check gates of section 5 do not apply to its sessions (drift and the
accepted-tree rule do).

**Not an attempt.** A check is modeled on `task review` (dogfood-17),
not on a session attempt: its own `CheckIntended`, `LauncherRecorded`
(for `tl await`'s liveness rule, dogfood-21) and `CheckEnded`, never in
`OpenSession.attempts` or on the line, never a session state of its
own. A check without `CheckEnded` is read with `tl await`'s liveness rule
(dogfood-21): its launcher record and the process listing. While its
launcher or its holder's process group is alive, `status` shows it in
progress and a new `tl check` refuses with `CheckStillRunning`, naming
the group (the project lock alone does not show this: it is released
when `tl` dies, and the holder's group can outlive a SIGKILL of `tl`).
Once neither is alive it reads as `NotRun(Interrupted)`, blocks
nothing, and the next `tl check` removes its leftover directory with
`runtime/remove-tree.ts` before it exports.

**Admission.** The states of section 2 (`OpenNoAttempt` is excluded:
nothing has been built yet), no drift, and no completed
check on the current tree already (`AlreadyChecked`, naming it), unless
`--again`, which the intent records. No grant, ledger charge or approval
hold.

**Run.** Under the project lock:

1. Append `CheckIntended { sessionId, opId, tree, setup, commands }`
   and `LauncherRecorded`.
2. Export the kept tree into `<state>/checks/<opId>/tree` with `git
   read-tree` into a temporary index and `git checkout-index -a
   --prefix`, so the directory holds no git directory. `TMPDIR` for the
   run is `<state>/checks/<opId>/tmp`.
3. Run `setup`, then each command, in order, in the export directory,
   each through `tl-test`'s process-group holder
   (`runtime/test-group.ts`) with its time limit. The holder writes
   stdout and stderr to one output file, as for `tl-test`; the check
   keeps that one combined stream (a terminal's view of the run). The
   environment is tarlatan's clean launch environment minus every
   `GIT_*` variable, with `TMPDIR` as above and the owner's `HOME`;
   stdin is `/dev/null`.
4. After each, publish its output file as a state file and append
   `CheckCommandRecorded { opId, index, name, argv, ending, durationMs,
   outputFile, outputDigest }`, where `ending` is `Exited(code)`,
   `TimedOut`, `Signaled(signal)`, `NotStarted(reason)` or `Skipped`.
5. Append `CheckEnded { opId, outcome }`:
   - `Passed`: setup, if any, exited 0, and every command exited 0;
   - `Failed`: setup, if any, exited 0, every command has an ending, and
     at least one did not exit 0;
   - `NotRun(reason)`: the export failed or setup did not exit 0.
   An interrupted check is `NotRun(Interrupted)` by reading (above). A
   `NotRun` is not a completed check.
6. Remove the check directory with `runtime/remove-tree.ts`.

Stdout: one JSON object, `{ opId, tree, outcome, commands: [{ name,
ending, durationMs }] }`. `--follow` copies the output to stderr as it
arrives. `tl await <opId>` waits for `CheckEnded`.

**Waiver.** `tl check waive --note <reason>` appends `CheckWaived {
sessionId, opId, tree, note }` on the current tree: an owner act that
satisfies the check gates of section 5 for that tree only, for a check
that cannot run (a broken toolchain, an outage). `review --waive` does
not skip the check gate; this is the one way past it, logged and tied to
one tree.

### 5. The gates

Let *R* be the tree of the review `reviewedTreeOf` names today
(`features/session-line-reviewed.ts`), and the **post-review changes**
every `ChangeRecorded` appended after that review's launch. The
**accepted set** is the smallest set of trees that holds *R* and, for
each post-review change whose `from` is in the set, its `to`. Today
`correct` and `close --finished` need the snapshot to equal *R*
(`onReviewedTree`). The new rule, `onAcceptedTree`, replaces it for
both: the current tree is in the accepted set. With no drift (section
3), the snapshot is then the current tree.

The rule is about trees, not about the order of events, so today's
paths through a restore keep working, with or without post-review
changes. A retry of an interrupted correction restores the correction's
start, which was the current tree when it launched and so accepted; a
back-up to the review restores *R*. A `correct` that finished usable
moves the current tree to its end, which no logged change produced, so
the rule fails and a new review is needed, as today. (A first draft
required every current-tree move after the review to be a change; the
oracle below showed it refuses both restore paths, 389 valid paths of
length 8 or less.)

**A back-up to the step before an attempt restores that attempt's
start.** The documented route after a rate-limited correction is a
back-up to the preceding step (`features/README.md`, rate-limited),
which today restores that step's tree (*R* for a review). With a
post-review change logged before the correction, that would discard it.
So a back-up whose target is the last attempt's parent position
restores the last attempt's `KeptAtStart` instead: the current tree
when that attempt launched, which `correct`'s own rule had accepted.
With no change logged the two trees are equal, so today's behavior is
unchanged; the line moves exactly as today. A back-up to any earlier
target restores that target's tree as today, discarding later changes
(they stay in the log and on their kept refs), with the owner's
`--attest`. Changes are not back-up targets of their own: they have no
line position, and defining one is not needed for this (adversarial
review, finding 3, which showed a change target leading to an
unreviewed tree).

| Command | Requires (new or changed) |
|---|---|
| `review` | no drift; when checks are configured, a completed check (`Passed` or `Failed`) or a `CheckWaived` on the current tree |
| re-review after an overrule (`awaitsReReview`) | as `review`, with `onAcceptedTree` in place of `onReviewedTree` (`reviewSnapshot`, `features/command-rules-review.ts`), so a change logged after the overrule can be reviewed |
| `correct` | no drift; `onAcceptedTree` (replaces `onReviewedTree`) |
| `close --finished` | today's rules with `onAcceptedTree` in place of `onReviewedTree`; no drift; when checks are configured, a completed check or a waiver on the current tree |

A failing check refuses nothing. `close --finished` prints, beside the
attestation, each command's ending in the check on the final tree, and
each post-review change's `by`, `note`, paths and patch digest.

`ReviewChecked`, appended by `correct`'s batch I and documented as
written only when the snapshot equals the reviewed tree
(`domain/session-events.ts`), keeps that meaning: it is appended when
they are equal, and a correct after post-review changes appends it with
the current tree beside the reviewed one (the builder chooses
between a new field and a sibling event, and states it).

These rules apply to every session from the release that carries them,
including one open when it lands: an open session without a check on
its current tree runs `tl check` before its next review, or before
`close --finished` when its review has already passed. No per-session
marker is recorded.

### 6. Briefs, status and next

- **Review brief.** A section "Checks on this tree": the commands run
  (from `CheckIntended`), each one's ending and duration, and the last
  120 lines of its output (the builder may tune and state the count), or
  the waiver's note. A section "Logged changes since the last review"
  (since open for a first review): each change's `by`, `note`, paths and
  its patch inline up to 400 lines, else the paths and "patch in the
  session record". The agent's work is the rest of the diff.
- **Correction brief.** The post-review changes, as above, so the
  implementer does not undo them.
- **Status.** The current tree; the latest check on it with each
  command's ending, or "no check on this tree", or the waiver; a check
  in progress; the post-review changes. No drift (section 3).
- **Next.** With checks configured and no completed check or waiver on
  the current tree: `tl check`. After one: `review`, or `close
  --finished` when the gate allows. The existing suggestions otherwise.

### 7. The log format

`ChangeRecorded`, `CheckIntended`, `CheckCommandRecorded`, `CheckEnded`
and `CheckWaived` need format 5 (`formatNeeded`), and so does a
`SnapshotKept` whose point is the new `KeptAtChange` (dogfood-22); the log rises when the
first of them is appended, as format 4 rose with the first step cost. A
format-4 log is read unchanged.

### 8. Verification

The new rules are a safety property over the event log, checked three
ways:

1. **Bounded model.** `research/model/shared-session-record-oracle.py`
   (amended 2026-12-05 with the owner's approval: this oracle, not M3,
   is the bounded model, since the rules are about the session line and
   M3 models holds, quota and tranches). It explores implement, review,
   re-review, correct of each outcome, retry, back-up to every target
   kind, hand edits and fixes, change and check, and judges each close
   and correct against semantics written apart from the rules:
   - P1. `close --finished` succeeds only when every difference
     between the final tree and *R* is a hand edit a post-review change
     showed (no agent edit, no unlogged edit), and (with checks
     configured) a completed check or waiver is on it.
   - P2. A review is launched only on a tree with a completed check or
     waiver (with checks configured).
   - P3. No `correct`, `review`, `check` or `close --finished` proceeds
     while the worktree holds an unlogged edit.
   - P4. A check result or waiver gates only the tree it records.
   - P5. A `correct` never runs while the current tree's provenance
     (the event that made it current) is a usable correct with no review
     since; stated by provenance, not tree id, since a correct's end
     tree may equal a logged change's (restriction 3).
   - P6. No logged change is lost silently: a logged change is
     discarded only by a restore the owner attested, and after an
     unusable correction the back-up to the preceding step keeps it.
   Each property gets a mutation run (the rule dropped or weakened)
   that must report a violation, per gate-integrity; for P5 the plan
   adds the provenance check to the oracle. The plan keeps the oracle's
   runs as a recorded result, and a change to these rules reruns it.
2. **Property tests** (fast-check) on the fold and the rules: generated
   event sequences, the fold's `currentTree` against a reference fold
   written separately in the test, and the gates against P1 to P5 over
   the sequence.
3. **Live cases.** A tracked edit between steps refuses the next review
   with `Drift`; `tl change` logs it and the review brief lists it. An
   edit to an ignored file (`node_modules/x`) leaves a check result
   unchanged. A timed-out command records `TimedOut` and ends `Failed`.
   A check killed mid-run reads as `NotRun(Interrupted)` and the session
   goes on. The retry of an interrupted correction after a post-review
   change, and a back-up to the review, are both followed by `correct`
   without a re-review. One real session (dogfood-22 or later) runs with
   `tl check` in place of `check.sh`.

### 9. Interactions

- **Back-up and retry** restore a kept tree, which becomes current. A
  check recorded earlier on that tree applies again: results are keyed
  by tree id. A changed `checks` configuration does not void it (the
  configuration is not bound); the brief shows the commands that ran.
- **Rounds and corrections.** A change is not a correction and does not
  count toward the limit.
- **Task review** is unchanged.
- **Machine output.** Every new command prints one JSON object on stdout.

## What's left to the builder

- Module placement and names within the architecture, and the split
  into slices (the plan decides; likely: current tree and drift; `tl
  change`; the check step; gates, briefs and status; the model).
- The exact refusal and event field encodings, following the existing
  tagged classes.
- The tail and inline-patch bounds of section 6, stated in the docs.
- How the export reuses the existing kept-ref reads and the temporary
  index code of `runtime/snapshot.ts`.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Tree identity, kept refs | git tree objects; the existing snapshot and kept-snapshot code | Faithful |
| Export without a git directory | `git read-tree`, `git checkout-index --prefix` (git documentation) | Faithful |
| Change paths and patch | `git diff-tree` (git documentation) | Faithful |
| Timed command runs | `tl-test`'s process-group holder (POSIX process groups), one combined output file | Faithful reuse |
| Event log fold | the existing append-only log and session fold | Faithful |
| Current-tree, drift, accepted-set and gate rules (sections 1, 3, 5) | none | Invented; bounded model and adversarial review |
| Bounded model checking | explicit-state exploration with a safety monitor (Clarke, Grumberg and Peled, *Model Checking*), as M3 already does | Faithful reuse |

## Adversarial review (2026-12-05)

Scope: the invented rules of sections 1, 3, 4 and 5 (current tree,
drift, the accepted set, the check gates, the interrupted check). The
oracle is `research/model/shared-session-record-oracle.py`. An
independent Opus reviewer tried to break the first version; its nine
findings and their dispositions are below, and the ledger reflects the
design after them.

### Claims ledger

| # | Claim | Backing |
|---|---|---|
| C1 | `close --finished` succeeds only when every difference between the final tree and *R* (an added or a removed edit) was shown by a post-review change, and a completed check or waiver is on the final tree | Oracle, widened grammar: 0 unsound closes up to length 9 (9,046 closes); P1 in M3 (plan) |
| C2 | `correct` and re-review run only on *R* or a tree reached from it by logged changes | Oracle `probe_correct` and `rereview`: 0 unsound up to length 9 |
| C3 | Every valid close and correct is allowed, including retry and back-up after a post-review change and a hand fix to the agent's own lines | Oracle: 0 incomplete up to length 9; the first draft's chain rule 856 incomplete and today's equality rule 150 at length 8 |
| C4 | No command of section 3 proceeds on an unlogged edit | Oracle mutant `nodrift_any`: 1,304 unsound at length 7; the reviewer's single-rule mutant (drift dropped, accepted set kept) 419 at length 7 on the first grammar; P3 in M3 |
| C5 | The check gate is needed | Oracle mutant `nocheck`: 26 unsound at length 7 |
| C6 | The accepted-set rule is load-bearing | **Settled: it is not, given the state rules and drift; it stays as a guard.** Oracle version 2 (line-aware, every back-up target kind): the mutant `any` gives 0 unsound over 43,614 judged closes and corrects at length 9. Induction over every move into or within the states that allow `correct`, re-review and close: a review launches on the current tree (it becomes *R*); a change goes from an accepted tree to the next; a retry or the back-up after an unusable correction restores a correction's start, accepted at its launch with no change possible since; a back-up to a review restores its *R*; every other back-up lands where none of the three is allowed. So the rule holds whenever those commands run, as long as every restore into a review state restores an accepted tree. The rule stays as the stated meaning of `correct` and close and guards a future restore kind; the plan's tests reach its refusal with hand-built logs, since no command sequence can |
| C7 | A check result or waiver gates only the tree it records | By construction (keyed by tree id); P4 in M3; the reviewer found no counterexample |
| C8 | An interrupted check reads as `NotRun(Interrupted)` only once its launcher and holder group are gone | Argument, not yet checked; live case (section 8): kill `tl` with SIGKILL mid-check, then `tl check` refuses while the group lives |
| C9 | No logged change is lost silently (P6) | Oracle version 2 judges P6: 0 violations at length 9 with section 5's restore of the attempt's start; the mutant without it (`set no`) 167, e.g. `impl check review_changes hand_edit change correct_ratelimited backup:1`. A property test in the plan checks the code's back-up target |

### Restrictions

| Restriction | Why believed harmless | Challenge example |
|---|---|---|
| Drift compares tracked and untracked, not ignored, paths | Checks run on an export that never sees ignored paths | A hand edit to `node_modules` changes the agent's in-sandbox test runs, unlogged. Accepted; the recorded check is unaffected |
| Equality of trees, not history | Same content is the same thing to review | A hand edit reverted by hand before the next command is never logged. Accepted: nothing of it reaches the tree |
| The accepted set is by tree id | A tree a logged change produced was shown to the owner | A usable `correct` whose end tree equals a post-review change's `to` passes without re-review. The content is what the owner logged and close shows that change; accepted (P5 is stated by provenance for this reason) |
| "Post-review" is by log order, not by line | Acceptance only grows from *R* through changes whose `from` is accepted | A change on a branch a back-up superseded, with `from` *R*, stays accepted. Its content is *R* plus the owner's logged edit, shown at close; accepted |
| Quiescence during a running step (review limit L02) | Owner and coordinator do not edit during a step | A hand edit while `correct` runs is folded into the agent's end tree, unlogged. Unchanged from today; stated in the docs |
| No drift check in unusable or rejected states, or on `retry` | The worktree then holds work the restore exists to discard | A hand edit after a rate-limited correction is discarded by the back-up, unlogged. Stated in the docs as a limit; the owner attests the restore |
| Check results ignore the setup's inputs | The setup is configured by the owner | `node_modules` in the owner's checkout changes between two checks of one tree; the earlier result still gates. Accepted; the brief shows when the check ran |
| An orphaned holder group may run after its `tl` died | A new check refuses while it lives (section 4) | An orphaned test writes through an absolute path into the worktree. The next command's drift check refuses |

### Soundness pass

Tried: a hand edit before review, before correct, before close, during
a check, and after a check followed by `tl change` (each refused by
drift or by the check gate on the new tree); a change and its reverse;
a usable correct then close; a back-up from every usable state with
and without an unlogged edit; a hand fix that removes an agent line;
the reviewer's sequences (findings 1 to 3), each now refused or no
longer expressible. The oracle covers these.

### Completeness pass

Built by hand from the semantics, then run: implement, check, review
(pass), close; review (changes), owner change, correct; review (pass),
hand fix, change, check, close; review (changes), change, correct
interrupted, retry, correct; review (changes), change, correct
rate-limited, back-up to the preceding step (restoring the correct's
start), correct; review (changes), overrule, change, check, re-review.
All allowed.

### Distinguishing examples

- Accepted set against today's equality: `review_pass, hand_edit,
  change, check, close` (equality refuses).
- Accepted set against the first draft's "every move is a change":
  `review_pass, backup_review, close` (the draft refuses).
- Check gate against no gate: `review_pass, hand_edit, change, close`.
- Drift against no drift: `impl, hand_edit, check, review_pass, close`.
- Accepted set against no tree rule: none in the oracle (C6).

### Oracle

Grammar, fixed before the first run: `impl`, `review_pass`,
`review_changes`, `correct_ok`, `correct_interrupted`,
`correct_ratelimited`, `retry`, `backup_review`, `backup_change`,
`hand_edit` (at most two unlogged), `hand_revert`, `change`, `check`,
`close`, and every sequence of enabled actions up to the length bound;
contents are sets of edit labels. Changes after runs, each labeled:

1. `probe_correct` added after the first run, since a refused `correct`
   showed only as an unreachable close. Results before and after were
   the same for `set` (0 and 0).
2. After the independent review: `hand_fix` (replace an agent label by a
   hand label) added; the semantics changed from "every differing label
   is a hand label a change showed" to "every differing label a change
   showed" (finding 4: the first would call the standing one-line test
   fix unsound); `backup_review` enabled from every usable state, with
   drift, as `back-up` runs today (findings 2, 3); `backup_change`
   replaced by `backup_start` (section 5's restore of an unusable
   correction's start); `rereview` added (finding 5). Before: `set` 0
   and 0 at length 9 (2,429 closes). After: `set` 0 and 0 at length 9
   (9,046 closes); `any` 0 and 0 at length 9; `eq` 150 and `chain` 856
   incomplete at length 8; `nodrift_any` 1,304 and `nocheck` 26 unsound
   at length 7.

3. Version 2, after approval (open items C6, C9): a session line with
   back-up to every target kind (`backup:<i>`: the open, each usable
   implementation or correction, each review), *R* read from the line as
   `reviewedTreeOf` reads it, re-review appending a review node, unlogged
   hand fixes that revert to the agent's line, and P6 judged. Results at
   length 9: `set` 0 unsound, 0 incomplete, 0 P6 over 43,614 judged
   closes and corrects; `any` the same; `set no` 167 P6. At length 7:
   `eq` 25 and `chain` 273 incomplete; `nodrift_any` 1,898 and `nocheck`
   1,748 unsound.

4. P5 by provenance, before slice D: every `correct` is judged against
   the event that made the current tree current. Mutants `await_set`
   and `await_any` let `correct` run straight after a usable
   implementation or correction. Results at length 8: `set` 0 P5;
   `await_set` (state rule dropped, accepted set kept) 0 P5 and 0
   unsound; `await_any` (both dropped) 1,437 P5 and 14 unsound, e.g.
   `impl check review_changes correct_ok correct_ok`. Each of the two
   rules alone keeps P5, so the accepted set is load-bearing once the
   state rule is weakened (C6).

Not modeled: overrule as an action (a close from `review_open` stands
for one), reject, unusable reviews and implementations, retry of a
review or implementation, back-up to the open or to an implementation,
rounds and waivers. Bounded evidence, not a proof.

### Independent review

| # | Finding | Verified | Disposition |
|---|---|---|---|
| 1 | `tl change` in an unusable `AwaitingHandoff` logs the agent's partial work as a hand edit; with a back-up to the change it reached close unreviewed (the reviewer's oracle copy: 8 unsound at length 8) | Yes: `domain/session-state.ts:154-175` | `tl change` and `tl check` only in `OpenNoAttempt` (change only) and usable `AwaitingHandoff`; current tree undefined elsewhere |
| 2 | `back-up` runs from every state without an incomplete attempt, and its result lists no reset paths, so an unlogged edit is discarded silently | Yes: `features/session-phases.ts:46-49`, `domain/retry-events.ts` (`BackedUp` is `{sessionId, target}`) | `back-up` checks drift where the current tree is defined; the remaining case is stated as a limit |
| 3 | Changes as back-up targets have no line position, and a change target could lead to an unreviewed tree | Yes, by the reviewer's sequence | Changes are not back-up targets; the back-up to the preceding step restores the attempt's start |
| 4 | The oracle's semantics called a hand fix to agent lines unsound; the grammar had no such action | Yes | Semantics and grammar widened (oracle change 2) |
| 5 | Re-review after an overrule keeps `onReviewedTree`, refusing a logged change | Yes: `features/command-rules-review.ts:45-49` | Re-review uses `onAcceptedTree` |
| 6 | The lock does not show a check's holder group is gone | Yes: `runtime/project-lock.ts` | Liveness by launcher record and process listing; `CheckStillRunning`; leftover directory removed by the next check |
| 7 | `reviewedTreeOf` can name an unusable review | Yes: no usability filter | Unreachable for `correct`, re-review and close, whose state rules need a usable review; no change-target back-up remains to reach it |
| 8 | `tl change` with `from` none would log a whole correction as a hand edit | Yes | `CurrentTreeUnknown` names `back-up` or `close --abandoned`; `tl change` refuses |
| 9 | P5 contradicts restriction 3; the upgrade paragraph forgot close | Yes | P5 stated by provenance; the paragraph names close |

### Decision

Approve with fixes, all made above (owner, 2026-12-05). C6 and C9 were
settled after approval by oracle version 2 (above). Open for the plan:
C8 (real-process test and live case), C9's property test on the code,
and P5's provenance check in the oracle.
