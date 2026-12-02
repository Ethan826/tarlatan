# Design: `tl task review` (2026-12-02)

A v0.3.0 item, moved from v0.4.0 by the owner on 2026-12-01 (roadmap,
"`tl task review` moves to v0.3.0"). Status: revised after the design
review ([record](2026-12-02-task-review-design-review.md)); for the
owner's approval.

## Intent

Before a task enters the implement loop, an independent reviewer should
read it against the code and the documents it cites, and the owner's
answers should travel with the task into the session. Today the
coordinator spawns a Claude agent outside tarlatan, and the owner pastes
Pinnule's plans into Codex Desktop by hand. Neither is independent of a
Claude drafter, recorded in the log, or visible to `session open`. On
2026-11-30 and 2026-12-01 every such review found blocking problems
before any code was written, at 100,000 to 190,000 tokens each.

## Owner rulings (2026-12-01 and 2026-12-02)

1. **Reviewer: Codex only in v0.3.0.** In the controlled read-only
   environment `review` uses. The configuration's `taskReview.client`
   accepts only `codex` for now; a read-only Claude profile needs its own
   design and probe (review I7).
2. **Enforcement.** `session open` records and prints whether the task
   has a usable review at its current digest; with
   `taskReview.required`, it refuses with `TaskNotReviewed`. Not bound in
   the target binding, like test commands (coordinator's call, review
   M4; the owner may reverse).
3. **Rulings carry forward by path** (review B2). A task ruling belongs
   to the task's absolute, resolved path and stays in force across edits
   of the file, each shown with the digest it was made at. The
   task-review brief lists the rulings in force, so a re-review does not
   reopen them. `session open` copies every ruling in force into the
   session. `--supersedes` retires a ruling, within the path.
4. **Scope.** The reviewer works on the supervisor worktree at HEAD,
   read-only, and is told to read only inside it and the named includes.
   The task's text is embedded in the brief from the copy tarlatan
   publishes, so later edits do not matter. Include files are copied into
   the state directory and named by their copies' paths, not embedded.
5. **No pacing** (review I1). A task review takes no grant and no
   admission and has no `--waive`; Codex pacing does not apply, as every
   launch is effectively waived today. The pacing work may add it later.
6. **Concurrency** (owner). A task review may run while a session is
   open: it touches no session state. It records the HEAD it reviewed;
   `session open` prints that HEAD beside the current one. Task rulings
   may be added at any time and apply to later opens.
7. **Denials** (owner, 2026-12-01, Pinnule item 15). The implement and
   correct briefs say: Bash runs only the configured commands; reading
   and editing files inside the worktree is done with Read, Edit and
   Write, so a Bash denial of such an action means "use the file tools";
   a denial of the effect itself (a path outside the worktree, a
   protected path, the purpose of a denied command such as `git commit`)
   is a stop: quote it and stop. The review and task-review briefs carry
   only the stop half: a reviewer has no file tools to be routed to
   (review M5).

## The commands

- `tl task review <task file> [--include <file>]...`: the launch
  protocol below. Allowed with or without an open session.
- `tl task ruling add --task <task file> --text <text> [--supersedes <rulingId>]`:
  records a ruling for the task's path at its current digest. Ids are
  `T1`, `T2`, ... per path.
- `tl task status <task file>`: read-only; reviews and rulings for the
  path, each with its digest, the current digest marked, incomplete
  reviews shown as incomplete, and other paths whose bytes are the same
  noted (review M8).
- `session open` (changed): for the task's path, copies every task
  ruling in force into the new session, in the open batch after
  `SessionOpened`, as `RulingAdded` events with session ids `R1..Rn` in
  task order (`nextRulingId` continues after them), `supersedes`
  translated to session ids, and a field `fromTaskRuling { path,
  rulingId, taskSha256 }`; prints whether the task has a usable review at
  its digest, the reviewed HEAD and the current one, and any of the
  review's findings no ruling cites; refuses with `TaskNotReviewed` when
  required.
- `tl next` lists `task review` among the commands; `status` shows, for
  the open session, the review state of its task.

A usable review is a `TaskReviewRecorded` whose outcome is `Success`,
or `ChangesRequested` with decoded findings (review I6). Task findings
are settled by task rulings citing their qualified ids; there is no task
`overrule` (review M6).

## The launch protocol (review B3)

A task review is not a session attempt; it reuses the reviewer's parts,
not the attempt plan. In order, under the project lock:

1. Read the log; run the rules for the `TaskReview` command: the lock,
   any held restore, the worktree check, no non-quota hold (review I2).
2. The Codex pin check (`review.ts:137`).
3. Prepare the Codex home and check its login (`prepareCodexHome`).
4. Publish a copy of the task and of each include (`task-review.<opId>.task.md`,
   `task-review.<opId>.include-<n>`), hash the copies, and publish the
   brief, all flat in the state directory (review M1).
5. Append `TaskReviewIntended`.
6. Launch Codex with `codexReviewArgv` and `reviewerEnvironment` in the
   worktree; publish its raw output, handoff and the findings draft
   (`task-review.<opId>.findings-draft.md`).
7. Find the rollout, as `review` does.
8. Append `TaskReviewRecorded` and the rollout event in one batch.

Skipped: admission and grants, the snapshot and kept refs, the session
line, rounds and handoff approval. Classification uses the reviewer's
(`Roles.Reviewer`). A crash leaves an intended review with no record;
`task status` shows it as incomplete, and the Codex process's group id is
recorded in a `TaskReviewLaunched` event so an orphan is visible (review
M3).

## The log (review B1, I5)

Each event has a minimum log format, `formatNeeded(event): 1 | 2 | 3`;
an append raises the log to the highest minimum in its batch, and a v0.2
event never raises a log at 2. Format 3: `TaskReviewIntended { opId,
taskPath, taskCopy, taskSha256, includes: [{ source, copy, sha256 }],
headRevision, client }`, `TaskReviewLaunched { opId, pgid }`,
`TaskReviewRecorded { opId, outcome, findings }` (with the rollout
events, extended to name a task review), `TaskRulingAdded { rulingId,
taskPath, taskSha256, text, supersedes }`, and a `RulingAdded` that
carries `fromTaskRuling`. A v0.2.x reader refuses a log at 3 as newer,
so it never drops the field silently. Usage is not recorded here; per-step
cost is its own v0.3.0 item (review M2).

## The task-review brief

A fixed brief, ending with the findings block `review` uses:

1. Can the implementer carry it out inside its sandbox, with every input
   inside the worktree? What only the coordinator or owner can provide?
2. Is it faithful to the documents it cites? Contradictions and gaps.
3. Each fact in its tests table: does the counterexample separate the
   fact from its nearest weaker variant? Missing facts.
4. Existing tests and gates the change will break that it does not list.
5. Anything that needs the owner's decision rather than a text fix.

It embeds the task's text and the task rulings in force, names the
include copies, and carries ruling 7's stop rule and the instruction to
read only the worktree and the includes.

## Configuration

`taskReview: { client: "codex", required: boolean }`, optional; absent
means Codex and not required. v0.2.x's strict decoder refuses a
configuration naming it; the CHANGELOG says so (review M4).

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Reviewer launch and environment | Tarlatan's `review` step (v0.2.0) | Adapted: its own launch protocol, no attempt plan |
| Findings format, decoder, draft | Tarlatan's findings (v0.2.0, dogfood-14) | Reused |
| Rulings | Tarlatan's `ruling add` (v0.2.0) | Adapted: keyed by path, digest recorded |
| Content addressing | SHA-256 of the published copies' bytes, as `session open` does | Faithful |
| The checklist | The coordinator's task-review briefs, 2026-11-30 to 2026-12-01 | Invented, small; owner approval |

## Non-goals

- Reviewing designs and plans other than the task file: includes are
  context; findings are about the task.
- An agent correcting the task: the coordinator or owner edits and
  reviews again.
- A read-only Claude reviewer (ruling 1), pacing (ruling 5).
