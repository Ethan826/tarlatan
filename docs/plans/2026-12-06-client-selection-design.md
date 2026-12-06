# Choosing the client for each step (design for v0.3.0)

Status: approved by the owner on 2026-12-06. The owner chose, that day:
Codex for the task review, the first review and a final gate review,
with a Claude Opus reviewer for the rounds between, scoped to the
changes since the last review (option b); the choice configurable at
every level (a plain role map, the default schedule, per task, per
round, and the coordinator's own choice for a stated reason); the full
role-by-client selection defined now, with Codex's editing profile
deferred and refused until it exists; and approach A (the policy
recorded at session open, the client resolved per launch from the log).
The builder check's six questions and two corrections, and the
adversarial review's ten findings, are folded in (2026-12-06); the
review's report is at the end.

This is the roadmap's "Using Codex selectively" (owner, 2026-12-06),
which the owner placed ahead of the shared session record's slices E to
G; v0.3.0 holds both (assisted-cycle plan, "v0.3.0's scope cut").

## Intent

The owner moved to the $200 Claude plan and the $20 Codex plan, so
Codex is the scarce client and Claude's recorded dollars are nominal.
Today every review is Codex, of the whole tree: `review.ts` takes its
client from the hard-coded `defaultRoleClients`, and the brief asks for
a review of the whole change. Dogfood-22 spent nine Codex runs (a task
review and eight reviews), each reading 1.0 to 2.2M input tokens. Its
reviews 1 to 4 found real defects (a parse error in `--note --follow`, a
quadratic decoder, broken tests); reviews 5 to 8 found stale docs and
test strength.

The owner wants Codex spent where it finds what Claude would not: the
task review, the first look at a slice, and a final whole-tree gate.
The rounds between verify corrections, which a fresh Claude reviewer
can do on the diff since the last review. Who fills each role must be
configurable at every level, with the agreed schedule as the default,
and tarlatan, not the coordinator's memory, must hold the gate.

## Goals

- G1. Each role (implementer, corrector, reviewer) is filled by a
  client chosen per step, at five levels, each overriding the one
  before: the default schedule, the project configuration, the session
  (`session open` flags), the launch (`--client`), and the coordinator's
  departure from the schedule, which must carry a reason.
- G2. The default, with no configuration and no flags: Claude implements
  and corrects; Codex reviews first, on the whole tree; after a review
  that asked for changes, Claude reviews next, on the changes since the
  last review; after a passing review that is not a gate review, Codex
  reviews the whole tree as the gate.
- G3. A plain role map (`reviewer: codex`) gives today's behaviour:
  every review by that client, on the whole tree, any passing one able
  to close.
- G4. `session open` records the resolved policy in the log, so the
  log alone decides who reviews next and whether the gate is owed;
  editing the configuration under an open session changes nothing.
- G5. `session close --finished` refuses while the gate is owed, naming
  the gate client; `--without-gate` with a non-empty `--note` closes
  anyway and records the note.
- G6. A Claude reviewer runs read-only, in its own profile, and records
  findings exactly as Codex's review does.
- G7. A review scoped to the changes since the last review gets a brief
  with the last reviewed tree, the paths changed since it, and the last
  review's findings with their rulings, and is asked to verify those
  and review the new changes.
- G8. `status` and `next` name the next review's client and scope and
  whether the gate is owed.
- G9. Every launch records which client ran (already true: `Intended`
  holds `client`) and, for a departure, the reason.

## Non-goals

- Codex as implementer or corrector. The selection allows it in shape,
  but configuration and flags that ask for it are refused until a Codex
  editing profile exists (its sandbox write rules, agent-run tests under
  Codex, a verified pin and live probes; about dogfood-9 and -11 in
  size). A later slice adds it.
- Claude as task reviewer. `taskReview.client` stays Codex only; the
  task review runs before a session exists, outside the session policy.
- Reasoning effort per role. Codex keeps its verified `medium`; the
  evidence below decides whether the gate wants more.
- Pacing by Codex's usage window. It stays with v0.5.0's pacing policy;
  a usage-limit stop is handled as today (the coordinator may switch the
  round's client with a reason).
- Who may depart from the schedule. Every command is equal until
  v0.4.0's authority work; the owner approves each launch by its command
  line, and the departure and its reason are on that line.

## Anti-goals

- A session that closes finished unless the gate client passed a
  whole-tree review of a tree that reaches the closing tree by logged
  changes only, or the owner wrote why not.
- A session left with no allowed step but abandonment.
- A policy that can change under an open session.
- A scoped review that silently replaces a whole-tree one: the brief
  says which it is, and the log records the scope.
- Spending more Codex than today on a target that keeps the plain map.

## Constraints

- Format 5 is not yet released (no tag past v0.2.3), so new events join
  format 5 with no further raise, as the shared session record's plan
  already does for slices E to G. A build from between two slices
  therefore gives no clean refusal of a log written by a later slice (it
  fails to decode instead of failing with `StoreVersionNewer`); the dev
  `tl` always runs the newest `main`, and released targets are
  unaffected. Logs written before this change hold no policy; a session
  with no recorded policy resolves as the legacy plain map (Codex
  reviews every round, whole tree), which matches what those sessions
  did.
- Decision-core layers (AGENTS.md): the policy, its resolution and the
  gate are Domain and Features, pure and total; the profile, the brief
  and the configuration decoding sit where their neighbours do.
- House limits (250 lines a module, 80 columns, declaration budgets).
- The shared session record's slices E to G change the close (the
  reviewed tree followed by logged changes) and add `tl check`. The gate
  rule here asks only that a passing gate review stand (no correction
  after it on the line), so it composes with either form of close's
  tree rule, which judges the trees.

## Approaches

The owner picked A.

- **A. The policy recorded at session open; tarlatan resolves the
  client per launch.** `session open` resolves configuration and its
  flags into one policy and records it; one pure function gives each
  launch its client and scope from the policy and the session's line;
  the gate is a close rule. Medium to large (two slices); it changes the
  review procedure, so it needs the adversarial review at the end. The
  only approach
  in which the default and the gate hold without anyone remembering them.
- **B. Configuration chooses at each launch; nothing recorded.**
  Cheaper (no new event), but the gate would depend on a file that can
  change under an open session, and a later reader could not tell from
  the log which policy held.
- **C. Tarlatan takes only `--client`; the schedule lives in the
  coordinator's guidance.** Smallest, but "no switches gives the default"
  would be the guidance's promise, not tarlatan's, and nothing holds the
  gate.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Layered settings, the most specific wins (default, project file, session, command line) | git config's system, global and local levels with `-c` overriding; the usual CLI convention | Faithful |
| A final required review that a later change makes stale | GitHub branch protection: required reviewers and "dismiss stale approvals when new commits are pushed" | Adapted: the gate is one designated client, and a passing review by another client never satisfies it; a correction makes the gate stale, but a logged `tl change` does not |
| The next-review rule | A small state machine over the session's line, specific to tarlatan | Invented; the adversarial review at the end tried to break it, with two bounded oracles over line shapes (one without trees, one with trees and `tl change`) |
| Scoped re-review | Incremental code review (reviewing the interdiff since the last reviewed revision, as Gerrit's "diff against patch set N" and GitHub's "changes since your last review") | Faithful in what the brief shows; the reviewer may still read the whole tree |

## The policy

Domain gains a `ClientPolicy`:

```
implementer: Client          // claude only, for now
corrector:   Client          // claude only, for now
review:
  first:   Client            // the first review of the session
  between: Client            // after a review that asked for changes
  gate:    Client            // whose passing whole-tree review closes
  betweenScope: "since-last" | "whole"
```

A review is a **gate review** when its client is `review.gate` and its
scope is whole. A review **passes** when it is usable and either
succeeded with no findings or asked for changes, recorded at least one
finding, and has every recorded finding overruled: exactly the
predicate `awaitsClose` uses today (the v0.2.0 rule for closing after
overrules), which `nextReview` reuses rather than restates. A gate
review **stands** when it passes and no correction follows it on the
line; logged changes after it do not unseat it.

The default policy: implementer and corrector Claude; first Codex,
between Claude, gate Codex, between scope since-last.

The plain map `reviewer: X` expands to first, between and gate all X,
between scope whole. With that policy every review is a gate review, so
any passing review closes: today's behaviour (G3).

### Configuration

The configuration file gains an optional `clients` key, in either form:

```json
"clients": { "implementer": "claude", "corrector": "claude",
             "reviewer": "codex" }
```

```json
"clients": { "implementer": "claude", "corrector": "claude",
             "review": { "first": "codex", "between": "claude",
                         "gate": "codex", "betweenScope": "since-last" } }
```

`reviewer` and `review` together are refused, as is any unknown key
(the file is strict today). Each key left out takes the default. An
editing role naming `codex` is refused at decoding with a reason that
says Codex has no editing profile yet. With no `clients` key the
default policy applies, which changes a target's behaviour on upgrade:
the changelog says so, and says that `"reviewer": "codex"` restores the
old behaviour.

### Session

`session open` takes the same settings as flags, each overriding the
configuration for this session: `--implementer`, `--corrector`,
`--reviewer` (the plain form), or `--first-reviewer`,
`--between-reviewer`, `--gate-reviewer`, `--between-scope`. `--reviewer`
with any of the other three reviewer flags is refused. This is the
"per task" level, since a session carries one task.

`session open`'s batch gains `PolicyRecorded { sessionId, policy,
sources }`, where `sources` says for each field whether it came from
the default, the configuration or a flag, so `status` can show where
each setting came from.

### Launch

`implement`, `correct` and `review` take `--client <client>`; `review`
also takes `--scope whole|since-last`. `since-last` with no usable
review on the line is refused (`NoReviewedTree`): there is nothing to
diff against. Each launch first resolves its
**scheduled** client (and, for a review, scope) from the recorded
policy and the line. A flag that differs from the schedule is a
**departure** and needs `--reason <text>`; without it the command is
refused (`DepartureNeedsReason`, naming the scheduled client and
scope), before anything is staged. A `--reason` with no departure is
refused too (`NoDeparture`), so a reason in the log always marks a
departure. A departure's batch I holds `ClientChosen { opId,
scheduled, chosen, reason }` before `Intended`; `Intended` keeps its
`client` field, now the chosen client.

Every review's batch I also holds `ReviewScoped { opId, scope,
sinceTree }`, departure or not (`sinceTree` present for since-last),
so whether a review was a gate review is a lookup of its `Intended`
client and its `ReviewScoped` scope, never a replay of the schedule. A
review with no `ReviewScoped` (written before this change) was whole.

## The next-review rule

`nextReview(policy, line)` in Features, pure and total, gives `{ client,
scope, gateOwed }` or `NoReviewOwed`. It reads the session's line (the
accepted attempts, so a restored or backed-up attempt does not count)
and its rulings. Let *last* be the line's last usable review.

1. No usable review on the line: `first`, whole.
2. A correction follows *last* on the line: `between`, `betweenScope`,
   the since-last base being *last*'s reviewed tree. This holds whether
   *last* asked for changes or passed with every finding overruled and
   was corrected anyway.
3. *last* passes and a gate review stands: no review owed; close may
   run. The standing gate review need not be *last*: a passing gate
   review followed, with no correction, by another passing review still
   stands.
4. *last* passes and no gate review stands: `gate`, whole; the gate is
   owed.
5. *last* does not pass, with no correction after it (a re-review after
   some of its findings were overruled): `between`, `betweenScope`,
   whose since-last diff holds only logged changes and whose brief
   carries the rulings.

An unusable review (crashed, out of turns, rate limited, unclassified)
is never *last*, so the step it was meant to be is still owed: a gate
review that crashed leaves the gate owed.

Under the plain map, rules 2, 4 and 5 name the same client with the
whole tree and rule 4 never applies (every passing review is a gate
review), so the schedule is today's: review, correct, review until one
passes.

## When `review` may run

Today `review` runs after a usable implement or correct, or after a
review that asked for changes once one of its findings is overruled
(`reviewable`, `src/features/session-phases.ts`). A review that passed
with no findings leaves only close. That makes rule 3 unreachable, so
the command rules change:

- `review` also runs when the session awaits close (the last review
  passed) and `nextReview` owes the gate (rule 4). It reviews the
  current tree with the snapshot rules of a review after an edit (the
  snapshot passes and shows no drift from the session's current tree),
  not with `ReviewChecked` against the reviewed tree: a logged `tl
  change` after the passing review (the doc sweep's fixes, say) must not
  make the gate unrunnable. Its `HandoffApproved` approves the passing
  review it follows.
- When no review is owed (rule 2), `review` runs only where today's
  rules allow it (a re-review after an overrule); its scheduled client
  is the gate client on the whole tree, so the owner's optional extra
  review is the gate again, not a departure.
- `NoReviewOwed` otherwise refuses `review`, naming close.

## The gate at close

`session close --finished` refuses with `GateReviewOwed { gate }`
unless a gate review stands. The last review must still pass, and the
trees are judged as today: the reviewed tree now, and after slices E to
G the reviewed tree followed by logged changes. Since only a correction
unseats a standing gate, the closing tree is always the standing gate
review's tree followed by logged changes only. The gate rule is judged
from the log alone, with the other log-only refusals and before any
observation.

`session close --finished --attest --without-gate --note <text>` skips
that one rule. The note is required and non-empty with
`--without-gate`; it is both `SessionClosed`'s note and the waiver's,
and the close batch adds `GateWaived { sessionId, note }`.
`--without-gate` when a gate review stands is refused (`NoGateOwed`), so
the log never records a waiver that waived nothing. Every other close
rule still holds. The gate client's quota running out is the expected
use.

## The Claude reviewer

A new profile beside `claudeEditingArgv`: `claude -p <brief>
--output-format stream-json --verbose --model <pinned reviewer model>
--permission-mode dontAsk --permission-prompts none --settings
<review-settings-file> --setting-sources project,local
--strict-mcp-config`.

The review settings file is rendered like the editing one
(`claude-profile.ts`, `format/claude-settings.ts`) for the session's
recorded git identity, with no write allowed anywhere in the worktree
or the git directories: Read, Grep and Glob allowed; Edit, Write,
NotebookEdit, WebFetch and WebSearch denied; Bash limited to read-only
commands in the sandbox. Whether Claude's sandbox can run read-only
Bash with all writes denied is the roadmap's open probe ("read-only
Bash runs in the editing profile"); slice 0 runs it. If it fails, the
reviewer has no Bash, and the brief says to use Read and Grep.

The pinned model is a constant beside `verifiedReviewProfile`, at first
`claude-opus-5-5`, which slice 0's probe confirms. The Claude version
is checked as for `implement` (the configured pin against the binary,
`PinMismatch`); there is no verified-version refusal for Claude, so a
routine Claude update does not block reviews.

Switching the reviewer's client reaches beyond the provider in
`review.ts`: the Codex pin check, `prepareCodexHome`,
`reviewerEnvironment`, `codexDecoded`, `rolloutEvents` and `next`'s
client per step (`src/program/next-checks.ts`) all become per client.

The handoff is the stream's final result text, read as `implement`
reads it; the findings block decodes with `findingsOfMessage` and
records `FindingsRecorded` as a Codex review does. The draft is
published the same way. Its cost comes from the stream, as for the
implementer; the Codex rollout events are not written. Quota holds,
grants and waivers already key on the provider, so a Claude review
reserves against Claude's windows.

## The scoped brief

A since-last review's brief is the whole-tree brief with one section
added after the changed paths, "Since the last review":

- the last reviewed tree and the current tree;
- the paths changed between them, from `git diff-tree -r --name-status`
  between the two trees, through the pinned runner;
- the findings the correction was asked to fix: the owner's findings
  file that `correct` received (its hash is on `HandoffApproved`), so a
  finding the owner deleted is not checked; when no correction came in
  between (a re-review after an overrule), the last review's recorded
  findings; in both cases the owner's rulings on them;
- the instruction: check that each finding is fixed or ruled on;
  review the changed paths and what they touch; read other files only
  to follow a change; report new findings in the same block.

The whole-tree changed paths (base to tree) stay, so the reviewer can
see the slice's extent. The brief's recorded hash covers the section.

## Status and next

`status` shows the recorded policy with each setting's source, and the
next review's client and scope, with "gate owed: codex" when rule 4
applies. `next` prints the scheduled command; when the gate is owed it
says so.

## The coordinator's choice

The coordinator departs from the schedule with `--client` and
`--reason` when it has a compelling reason. The guidance names the
reasons that count: the scheduled client is out of quota or near a
window's end; the findings in play are of a kind the other client has
found and this one missed (concurrency, performance, proof); a
correction that only touched docs; the owner asked. It also says what
does not count: saving the scarce client on a first review or a gate.

The guidance is written once, as a section of `docs/how-it-works.md`,
in the words the v0.5.0 plugin's coordinator skill will carry (the
roadmap's "MCP facade and plugin" row gains a line saying so). Tarlatan
ships no coordinator skill before the plugin.

## Practice that needs no tarlatan change

Starting with the next slice, under the owner's approval:

- **Doc sweep.** Before each review, and always before the gate, the
  coordinator runs a Sonnet subagent that lists every doc sentence the
  diff made false; the fixes go into the next correction's rulings, or
  in through `tl change` (landed in slice D). Before slice E lands, a
  `tl change` after a review makes close refuse with `TreeChanged`
  (today's limit, which slice E removes), so until then sweep before the
  review, not between a passing review and close.
- **Check triage.** The owner's check failures become a ruling with the
  failing tests and their cause (as R1 to R5 of dogfood-22 did), for the
  correction, with no review round.
- **Evidence.** Slice 0 counts findings by round, severity and kind
  over dogfood-19 to -22 from the records, to set the expectation for
  how many Codex rounds the new schedule saves; the slices after it are
  measured the same way.

## Slices

- **Slice 0 (coordinator, no tarlatan change).** The Claude reviewer
  probe: the argv, the read-only settings, read-only Bash in the
  sandbox, that Edit and Write are denied, the model flag; the evidence
  tally.
- **Slice 1 (dogfood-23).** The Claude reviewer profile, the scoped
  brief, `review --client`, `--scope` and `--reason`, `ClientChosen`
  and `ReviewScoped`, the review rule change, and the gate at close with
  `GateWaived`, all against the legacy plain map (every review Codex,
  whole; so any Claude or scoped review is a departure with a reason and
  the gate is a passing whole-tree Codex review), and `next`'s checks
  per client (`src/program/next-checks.ts`), so `next` does not judge a
  Claude review by Codex's pin and quota. Carries dogfood-22's
  findings (roadmap, "Carried from dogfood-22"). After it the
  coordinator runs Claude between rounds by hand and tarlatan holds the
  gate.
- **Slice 2 (dogfood-24).** `ClientPolicy`, configuration and `session
  open` flags, `PolicyRecorded`, `nextReview` with the default schedule,
  `--client` on `implement` and `correct`, status and next, the
  guidance. Its own review runs on slice 1's manual schedule.

Slices E to G of the shared session record follow as dogfood-25 to -27.
Dogfood-22 cost about $98 of Claude; slices 1 and 2 are each smaller,
estimated $40 to $70 of Claude each, and about three Codex runs each
(task review, first review, gate) where dogfood-22 took nine.

## Left to the builder

- Module placement and names within the layers, and the error types'
  fields beyond those named here.
- The exact read-only Bash allowlist, from slice 0's probe.
- How `status` lays out the policy and its sources.
- The wording of the scoped brief's instruction and of the guidance,
  within what is said here.

## The coordinator's calls (for the owner to check)

- Session-level settings are `session open` flags, not a block in the
  task file: the task file stays opaque text to tarlatan.
- The plain map's between scope is whole, so it reproduces today
  exactly.
- `--reason` without a departure is refused.
- The gate waiver is a flag on close, recorded with its note.
- Codex's effort stays `medium` until the evidence says otherwise.
- Slice 1 before slice 2, so the manual choice is usable a slice early,
  with the gate in slice 1 so no session between them can close on a
  Claude review alone.
- Every review records its scope (`ReviewScoped`), so the gate is a
  lookup.
- After a passing gate review, a further review is allowed only where
  today's rules allow one, and it is scheduled as the gate.
- The scoped brief checks the findings file the corrector received.
- No verified-version refusal for the Claude reviewer.
- A correction after a review that passed with every finding overruled
  is followed by a `between` review, then the gate (rule 2).
- `--without-gate` needs a non-empty note and is refused when no gate is
  owed.
- New events stay in format 5; builds between slices get no clean
  refusal of a later slice's log, as for slices E to G.

## Adversarial review (2026-12-06)

The coordinator wrote the claims, the restrictions and a first oracle;
an independent Opus reviewer was asked to find a false statement or a
missing case, and built the tree-aware oracle; the coordinator re-ran
every result it relied on before acting.

### Claims ledger

| Claim | Backing |
|---|---|
| C1. Close finished (without the waiver) only when a gate review stands and its tree reaches the closing tree by logged changes only (sound) | Tree oracle, `postE current`: 0 unsound; `preE`: 0 unsound |
| C2. Close is allowed whenever C1's condition and today's close rules hold (complete) | Tree oracle, `postE current`: 0 incomplete. Before slice E, 852 lines are refused only by today's `TreeChanged` limit on a logged change after the review |
| C3. No session is left without a step other than abandonment, a back-up or another `tl change` while its last review passes | Tree oracle, `postE current`: 0 stuck. Before slice E, all 1,407 stuck lines have a `tl change` after the last review: today's limit, which slice E removes |
| C4. The plain map behaves as today | Line oracle (`client-selection-oracle.py`): 0 mismatches on schedule-following lines; by construction every passing review under it is a gate review |
| C5. Under the default with passing reviewers, a correction is followed by one Claude review and one Codex gate | Line oracle's P4 check: [codex whole, claude since-last, codex whole] |
| C6. An unusable review never satisfies or owes differently than the step it replaced | Argument: `nextReview` reads only usable reviews on the current line; the code requires a back-up or retry after an unusable step. Not modelled separately |
| C7. Restore, back-up and retry cannot leave a standing gate whose tree differs from the closing tree other than by logged changes | Argument, not yet checked by an oracle: `nextReview` reads the current line (`currentLine`, `withRetry`, `withBackUp`); the reviewer traced the routes |
| C8. Slice 2 never misreads what slice 1 recorded | Argument: a slice-1 session has no `PolicyRecorded` and stays on the plain map; `ClientChosen.scheduled` is never re-derived |

### Restrictions

| Restriction | Why believed harmless | Challenge example |
|---|---|---|
| Only a correction unseats a standing gate; a logged `tl change` does not | The owner already ruled that close accepts logged changes after review (shared session record, choice (b)) | Gate passes on T, a hand edit makes T'; close accepts T' with no gate on T'. Accepted by that ruling, shown at close beside the attestation |
| The gate-owed review checks the current tree, not the reviewed tree | It is a whole-tree review, so it should see the current tree | F1 below: with the reviewed tree, a doc-sweep `tl change` strands the gate |
| A review's scope is recorded, never inferred | It costs one event per review | A since-last Codex review under the plain map would otherwise read as a gate review |
| Departures are judged against the schedule, not against what the owner meant | The reason is on the command line the owner approves | A coordinator departs with a weak reason; the log shows it |

### Soundness and completeness passes

Soundness: the reviewer tried lines that reach close with no Codex
whole-tree review of the closing tree's ancestry: departures at the
gate (Claude whole, Codex since-last), a gate client different from the
first client, a gate that crashed, a correction after an all-overruled
gate, a since-last review by the gate client. Each left the gate owed.
Completeness: from valid finished sessions built by hand (gate passes,
then a logged change, then close; gate passes, then a departure
re-review that passes; a back-up to a passing gate after a rate-limited
re-review), each closed.

### Distinguishing examples

- Gate stands vs gate is last (run 1): Codex whole passes with findings
  overruled, then a Claude re-review passes. "Last review is a gate"
  demands a second Codex run; "a gate stands" closes.
- Reviewed tree vs current tree for the gate-owed review (F1): Codex
  asks changes, correction, Claude since-last passes, `tl change`. The
  first strands the session; the second runs the gate.
- Rule 2 vs rule 4 (F3): Codex asks changes, all overruled, correction.
  Scheduling the gate at once spends Codex on an unverified correction;
  rule 2 schedules Claude first.
- "Every recorded finding overruled" with none recorded (F4): a review
  that asked for changes with no findings block never passes.

### Oracles

- `research/model/client-selection-oracle.py` (the coordinator's; no
  trees). Grammar: reviews (2 clients, 2 scopes, 4 outcomes), overrules
  and corrections, up to 6 steps, over 18 policies. Run 1 (gate = last
  review): 72,732 incomplete lines, fixed by "a gate stands". Run 2:
  4,738,999 lines, 0 unsound, 0 incomplete, 0 stuck, 0 plain-map
  mismatches. The reviewer showed its semantics restate the procedure in
  a grammar where only a correction changes the tree (F2), so it backs
  C4 and C5 only.
- `research/model/client-selection-tree-oracle.py` (the reviewer's,
  revised for F3 and F4). Grammar: reviews (2 clients, 2 scopes, 4
  outcomes including asked-for-changes with no findings), overrules,
  corrections and `tl change`, with tree ids; up to 6 steps; three
  policies (default, plain Codex, Claude first with a Codex gate);
  semantics judged by trees; close's tree rule before and after slice E;
  the gate-owed review's tree check as the reviewed, accepted or current
  tree. With the design's choice (current), after slice E: 68,389 lines,
  0 unsound, 0 incomplete, 0 stuck, for every policy.

The evidence is bounded at six steps and three policies; it is not a
proof.

### Findings and their resolution

- F1 (strands a session): a `tl change` after a passing between review
  made the gate review unrunnable. Fixed: the gate-owed review uses the
  snapshot rules of a review after an edit. Doc sweep timing noted for
  before slice E.
- F2 (oracle fidelity): the first oracle's semantics restated the
  procedure. Fixed by the tree oracle, which is the backing for C1 to
  C3.
- F3: a correction after an all-overruled review scheduled the gate.
  Fixed: rule 2.
- F4: "passes" was looser than `awaitsClose`. Fixed: the same
  predicate, reused.
- F5: the waiver's note could be empty and the waiver could waive
  nothing. Fixed: a required note and `NoGateOwed`.
- F6, F7: the gate's wording in Constraints and G2. Fixed.
- F8: new events in format 5 give a between-slices build no clean
  refusal. Recorded as a constraint, consistent with slices E to G.
- F9: slice 1's `next` judged Claude reviews by Codex. Fixed: per-client
  next checks move into slice 1.
- F10: the GitHub analogy's fidelity. Fixed in the provenance table.

### Open items

- C6 to C8 rest on argument and the reviewer's tracing, not on an
  oracle. The plan's tests pin them: a crashed gate leaves the gate
  owed; a back-up past a gate unseats it; a slice-1 session read by a
  slice-2 build resolves as the plain map.
- Each finding above is closed in the document; the plan turns each
  distinguishing example into a test, which is what closes it.

### Decision

Approve with the fixes above, which are in the document.
