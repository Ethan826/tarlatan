# Roadmap: from dogfooding to running reliably in another repository

ARCHIVED 2026-12-25 by the owner's direction. The plan of record is
[the backlog](../backlog.md). An item below binds only where
docs/backlog.md cites it. To revive one, anyone proposes it as a new
backlog item with evidence of a new instance of the problem, and the owner
admits it. The "Versioning" rules are now in [Releasing](../releasing.md).

Status: proposal, 2026-11-24, written at the owner's request. Each item
needs its own task and authorization. Order is a recommendation.

To reach dogfooding quickly, the assisted cycle was built with edge
cases left to the owner and the coordinator. This lists what remains,
split by what reliable assisted use in a second repository needs (the
owner still approves each step) and what the design's unattended mode
needs. Sizes are rough: S is one foreman cycle like dogfood-3b or 4, M
is two or three, L is more, with a design revision first.

## A. Assisted use in another repository

### A1. Repositories tarlatan refuses today

| Item | Today | Needed | Size |
|---|---|---|---|
| Attribute sources | The allowance admits no line or Waxwing's one line (ruling B06); any other `.gitattributes`, `core.attributesFile` or `includeIf` refuses `worktree create` (B11c). | A general allowance: which attribute lines are safe under the clean environment, decided per target and recorded in the binding. Needs a design revision. | M |
| Repository shapes | Gitlinks, nested repositories, special files and non-SHA-1 object formats refuse the snapshot (B08, M14). | Decide which to support (submodules most likely) and how the snapshot covers them. | M |
| The target's toolchain in the sandbox | Tarlatan's own tests cannot spawn processes inside the editing sandbox (`spawn EPERM`, 2026-11-24 probe), so its check commands are `bun run docs` and `bun run check` only. | A probe per target before its first cycle, recorded with the target, and a list of in-sandbox failures the task can name. Find which tests fail here and why (follow-up). | S per target |

### A2. Manual steps in every cycle

| Item | Today | Needed | Size |
|---|---|---|---|
| Pacing | `nowMono` is not wired and no usage reading is taken automatically, so every launch needs `--waive` (O11). L1 and L2 showed both clients' readings can be read. | Wire the monotonic clock and the Claude and Codex readings into admission; enter the Codex windows into the default policy. Borrow the fail-closed rules noted in the prior-art lessons. | M |
| Commit and branch movement | The owner (or coordinator) commits in the supervisor worktree, fast-forwards the owner's branch and `main`, and fast-forwards the supervisor branch before the next session. | B11's commit procedure: a temporary index, `update-ref` with the old value, the protected digest, and a recorded step that advances the supervisor branch to a new base. | M |
| Tests and checks | The owner's `check.sh` runs the full suite outside tarlatan, unsandboxed, in a worktree whose ignored paths no reviewer saw. | The approved check step ([proposal](2026-11-23-check-step-proposal.md)): tarlatan runs configured checks on a fresh checkout of the snapshot tree under its own profile, records them and passes them to the reviewer. | L |
| Rulings re-raised in review | The owner's findings file and rulings reach the corrector but not the reviewer, so a ruling is raised again each round (dogfood-2, 2b, 3a). | Carry the session's owner rulings (and the previous findings file) into the review brief. | S |
| Corrections budget | Each cycle allows two corrections; precedence between coexisting failures used most of them. | Revisit after the rulings item, with data from the next cycles. | S |

### A3. Containment gaps

| Item | Today | Needed | Size |
|---|---|---|---|
| Bash reads | Claude Code 2.1.331 runs read-only shell commands no allow rule names (`cat`, `ls`, `find`, recursive `grep`), and the sandbox denies no read, so files outside the worktree are readable (dogfood-4 finding). | `sandbox.filesystem.denyRead` for secrets (`~/.ssh`, tokens, `~/.claude`, the state directory), plus an L3 case for reads. | S |
| Codex review configuration | The review loads the owner's `~/.codex/config.toml` and rules files. | `--ephemeral --ignore-user-config --ignore-rules` ([prior-art lessons](2026-11-23-prior-art-lessons.md)), with an X-case rerun. | S |
| Nested protected names | Protected names below the top level are denied to the Edit tool only, not to code run in the sandbox. | Deny them in the sandbox too, or snapshot-check them. | S |
| Ignored paths | `node_modules`, `site` and `.build` never reach review, and the owner's check runs them. | Covered by the check step's fresh checkout (A2). | with A2 |
| Claude session persistence | Sessions are saved to disk and resumable. | `--no-session-persistence` (prior-art lessons). | S |

### A4. Process control

| Item | Today | Needed | Size |
|---|---|---|---|
| Ending a step | Tarlatan never signals; an interrupted or hung launch leaves its processes (orphans ran for days in November); the owner's rule is manual. | B12: each step in its own process group that tarlatan can end; B14: startup recovery that checks for survivors with a signal-0 probe and holds. | M |

### A5. Client drift

| Item | Today | Needed | Size |
|---|---|---|---|
| Pinned versions | Claude updated itself once (2.1.330 to 2.1.331); the pin refuses until the owner moves it, and the evidence for a new version was a full L3 rerun. | A cheap compatibility smoke (stream shape, profile flags, one sandbox denial) run before a pin moves, with the full L3 kept for profile changes. | S |

## B. The unattended design

B13 (the launch loop as `run`), B15 (requests: reconcile, restore,
approve against a new base), B17 (allocations and the rate fit), B18
(alerts to the owner's phone), the review worktree, and L4 (crash and
restart, live). Each is in the [implementation plan](2026-11-15-implementation-plan.md).

## Recommended order

1. Waxwing onboarding: its configuration, its sandbox probe, a first
   real task (A1's toolchain item for Waxwing; W1 covers its attribute
   line).
2. Rulings in the review brief (A2), small and saves rounds at once.
3. Pacing (A2), so launches stop needing waivers.
4. The containment items of A3, in one profile change with one L3
   rerun.
5. Process control (A4).
6. The check step (A2).
7. The commit procedure (A2).
8. The general attribute allowance and repository shapes (A1), before
   a second repository with `.gitattributes` or submodules.

Items 1 to 3 make Waxwing work comfortable; 4 to 8 are what "pretty
reliably in another repository" needs.

## Up next after dogfood-42 (owner, 2026-12-18)

Give tarlatan's own configuration a `checks` block. Its configuration
has only `checkCommands`, the commands agents may run in their sandbox,
so its own sessions never use the check gate that dogfood-26 and
dogfood-27 built: `review` and `session close --finished` are not
refused `CheckRequired`, and the coordinator runs
`~/.config/tarlatan/check.sh` by hand and records each result with
`ruling add`. The block would run that script's three steps
(`bun run docs`, `bun run check`, `bun run test`) with `stopOnFailure`
and time limits that fit the full suite, plus a `setup` if the exported
tree needs `node_modules`. First find out why the block was never
adopted here (for example the suite timing out in the export), then
edit the configuration with the owner's OK between sessions, and run
one `tl check` on the landed tree before relying on it.

Done (2026-12-19), from dogfood-42's live Claude task review
(`mxtxv92p-lfq26v`): `taskReview`'s "Fails with" comment in
`src/program/task-review.ts` now names `ClientUnpinned`, which
`reviewerPin` raises for either client.

Done by dogfood-47 (durable-effect's coordinator, 2026-12-19; de-21
implement 1, op `mxuslvz8-qowrw8`, lost to it, as dogfood-16 lost one
in 2026-12): a task that tells the implementer to read a path outside
the worktree (de-21's task ruling 12 named
`~/.claude/skills/effect-v4/SKILL.md`) fails at the first read, since
the editing profile allows reads only inside the worktree ("Permission
to use Read has been denied because Claude Code is running in don't
ask mode"). `tl task review` lists absolute and home-relative paths
cited outside the worktree in the task and its rulings for the reviewer
to judge. A configuration key for extra read paths would widen the profile,
which needs its own probe and the owner's ruling.

Small, from the Skills coordinator (2026-12-20, skills v4.0.0, four
tarlatan sessions S01a to S01d):

- Checks under `CI=true`. The first GitHub CI run caught a defect no
  local check or review had: typescript-eslint infers single-run mode
  when `CI=true`, and the audit crashed; local checks never set `CI`.
  A `checks` option that sets `CI=true`, or a line in
  `docs/coordinating.md` telling the owner's check to run once with it,
  would close the gap. Answered 2026-12-20 (dogfood-48, docs only):
  check commands inherit the owner's environment, so an argv can start
  with `env`, `CI=true`; the Skills target's checks now do, and
  `docs/coordinating.md` says so under "Traps".
- Codex editors cannot run Bun in the delegated runner, so every Bun
  check went through coordinator rulings; in S01d the coordinator had to
  find a root cause before launch, and refused the implementer's request
  to record test oracles from its own build. Test commands (`tl-test`)
  for the skills target, or a documented way for a Codex editor to run
  Bun checks, would remove that load.

Small, carried from dogfood-49b1 (2026-12-21, review 3 F1, minor):
`src/runtime/snapshot-refs.ts:21` re-exports `excludePath` and
`readExcludeDigest` from `snapshot-exclude.ts`; their callers should
import them from the defining module, as the Runtime README's layout
rule asks, and the re-export go.

Small, carried from dogfood-49b2 (2026-12-22, coordinator): the first
`spawnSync` overload in `test/lint/child-process.d.ts` and the one in
`test/program/raw-spawn-sync.d.ts` declare stdout and stderr always
present. Both are undefined when the child never starts (reproduced
under Bun 1.5.0 and Node), so the types should say so, as the overload
`runBun` uses now does.

Small, carried from dogfood-52 (2026-12-25, gate F2, minor): name two
inline callbacks, as rule 2 of readable-functional-code asks: the
`onSome` of `directoriesIn` in
`test/program/editing-zsh-prefix-fixtures.ts`, and the one
`temporaryEnvironment` in `src/program/codex-editing-launch.ts` passes to
`Arr.map`.

Candidate (2026-12-25, coordinator): `tl check` runs its commands on this
machine, whose load makes timing-sensitive tests fail. The owner ruled
that full checks run on GitHub's runners. For now a script outside the
repository pushes the exact tree to a throwaway `ci/` branch, and the
coordinator records the result with `tl check waive`. A check command
that does this itself would record a real result instead of a waiver. CI
runs Linux only, so a macOS job is part of the question.

Small, carried from dogfood-53 (2026-12-25, gate 2, two minors), tests
only:

- F1: the generator of the finding ledger's property
  (`test/features/finding-ledger-history.ts`) puts overrules inside a
  review's finish batch and a task review without its intent and launch.
  Place overrules after the batch, and give the task review all three.
- F2: `reviewed` in `test/program/account-ledger-fixtures.ts` records
  `Success` for a review with findings, where production records
  `ChangesRequested`. The retry history of fact 12 then needs its retried
  correction completed before the later review.

Small (2026-12-25, from a question of Waxwing's coordinator):
`check-parallel.yml` repeats `check.yml`'s commands by hand, and nothing
fails when one gains a command the other lacks, or when a test shard is
missing. A test beside `test/docs/check-workflow.test.ts` should parse
both files and require the same commands, every shard from 1 to n once,
and no `if` or `continue-on-error`. Landing does not depend on it, since
`land.yml` waits for `check.yml` alone; a `ci/` branch's green does.

Done by dogfood-52 (2026-12-25), which puts that line in Claude's
"Denials" (owner ruling 3) as advice; tarlatan does not detect or
remove the directory. Candidate, from dogfood-49b2 (2026-12-22):
Claude Code creates an empty
`.claude/.cc-writes/` directory in its shell's working directory. When
that directory lies inside a bundle whose verifier refuses extra
entries, the check fails and the editor cannot delete the directory,
since `.claude` is protected. It cost one implement launch ($5.79). A
line in the implement and correct briefs to run shell commands from the
worktree root only would prevent it; the session used a ruling.

Small, from the Skills coordinator (2026-12-21, skills v5.0.0 sessions):

- `session close --finished` pruned `refs/tarlatan/<session>/*` for the
  closed session. The objects stayed, so the coordinator applied the
  slice from the commit id, but a landing that reads the session's refs
  after the close finds none.
- A session opened with no client flags ran on the default policy
  silently; the coordinator abandoned it and reopened with flags. A
  `session open` result that names the resolved policy, or a per-target
  default in the configuration, would have caught it.

Small, from the dogfood-49b1 task review (2026-12-21): `writeThrough`
in `src/runtime/test-stdout.ts:127-131` makes its first write while the
effect is built, not when it runs (the review's probe saw offset `[0]`
after construction alone). Dogfood-49b1 keeps that timing. Whether the
first write should be suspended like the rest is open; any caller that
builds the effect and runs it later, or twice, sees the difference.

Done (2026-12-20, coordinator, docs only), small, docs (Heald's coordinator, 2026-12-19): `docs/coordinating.md`
says a flagless review runs what the schedule owes, but not that after a
correction the owed review is since-last and the whole-tree gate is a
further plain `tl review` (`tl next` shows "gate owed"), nor that a gate
launched with `--client`, `--scope whole` and `--reason` restating a
`--gate-reviewer` choice is refused `NoDeparture`. One or two sentences
near lines 62-68; the prose loop applies.

## Progress

### Waxwing onboarding (2026-11-24)

- Waxwing's checkout was on `r005b-replan`, whose commits are all on
  Waxwing's `main`. The unlanded work was `scope-a-impl` (Scope A,
  2026-11-14). With the owner's approval the coordinator merged `main`
  and `research/effect-kinds` into it as `integrate/scope-a`, carried
  the loose notes over and moved non-Waxwing files to
  `~/Desktop/waxwing-loose/`. The merge does not build: `main` renamed
  `Add` to `Arith` and three Scope A modules still match `Add`.
- Tarlatan for Waxwing runs from a release: tag `v0.1.0` (1c564bd,
  local), checked out at `~/Desktop/tarlatan-release/v0.1.0`, through
  `~/.config/tarlatan/tl-waxwing` with `waxwing.json` (project
  `waxwing`, state `~/Desktop/waxwing-state`, supervisor
  `~/Desktop/waxwing-wt/work` on `tarlatan/work`, base faf4c6bb, the
  shared ledger `~/.tarlatan`). Dogfooding stays on the checkout with
  `tl`. The ledger has no schema version, so a ledger change needs a
  new release and, first, a version check (follow-up).
- `worktree create` accepted Waxwing's attribute line and its 15
  symbolic links.
- Sandbox probe (production's profile and argv, Claude 2.1.331, one
  run, $0.20): `node scripts/build.mjs` (spago and purs),
  `node scripts/width.mjs`, `purs-tidy check src tools/style/src`,
  `node --test test/width.test.mjs` and `go run bootstrap/answer.go`
  all ran in the sandbox; only the build failed, on the three known
  errors. The worktree was unchanged. The check commands are the first
  three. Correction (found by the durable-effect session): the probe's
  command used `\|` alternation in a basic sed regex, which macOS sed
  does not support, so it stripped no `CLAUDE*` or `GIT_*` variable and
  the probe ran with the coordinator session's environment. The
  cycles, launched through `tl`, ran the same three commands in the
  sandbox, so the conclusion stands. The reusable
  `~/.config/tarlatan/probe.sh` uses `sed -E` and is fixed. The full
  `verify` runs outside through
  `~/.config/tarlatan/check-waxwing.sh` (logs in
  `~/Desktop/waxwing-checks/`).
- First task: [waxwing-1](2026-11-24-waxwing-1-task.md), the build
  fix. Implement succeeded ($1.58). The owner interrupted the review
  (its output streams through `tl`'s stdout and would flood the
  coordinator's context), and the session could only close
  interrupted. Getting back to review cost a second session,
  [waxwing-1b](2026-11-24-waxwing-1b-task.md), and an implement launch.

### New items from Waxwing-1 (owner, 2026-11-24)

| Item | Today | Needed | Size |
|---|---|---|---|
| Retry and back up | An owner-ended attempt leaves only `session close --interrupted`; a step cannot be re-run. | After `step-ended`, the session returns to its state before that attempt, so the step can run again. Each step's snapshot is kept as a commit on a private ref (`refs/tarlatan/<session>/<opId>`), so a session can resume or back up to any logged step. Design with the commit procedure (A2). Needs a design revision. | M |
| Quiet stdout | `tl` passes the client's event stream through to stdout. | Print only tarlatan's result; keep the stream in the state directory, as the raw files already are. | S |
| Ledger version | Done in v0.1.1 (dogfood-5 and 5b): both stores carry `PRAGMA user_version`; a newer store is refused, `status` reports versions. | | S |
| Task review and structured rulings (includes "rulings reach the reviewer") | The task file is drafted and reviewed outside `tl`: no log entry, no admission, no record tying the approved task to the review it passed. The owner's findings file reaches the corrector, not the reviewer; in waxwing-1b the third review flagged the owner's ruling O4 as a major violation of the task's O1, and with corrections spent the session could only end abandoned. The pre-session task review caught three blocking problems in waxwing-1's draft. | (1) `tl task review <draft>`: a fresh read-only reviewer against the base, its findings recorded and the draft hashed; `session open` requires a reviewed draft of that hash, or the owner's waiver. (2) Rulings as structured data: a section `tl` parses and carries into every brief (implement, review, correct), and a logged command for adding a ruling mid-session that reaches the next reviewer; an owner override cites a ruling by id. Drafting the task and approving it stay with the owner and the coordinator (no approval by a model). A design note first, citing the prior-art lessons. Owner ruling needed on the form. | M |
| Owner overrules a finding | Only a review with no findings allows `close --finished`, so a finding the owner overrules forces `--abandoned` and a commit by exception (dogfood-2, 3a, waxwing-1b, durable-effect de-1). The two-correction limit (`maxCorrections`) has no override either: dogfood-5 hit `CorrectionsExhausted` on a minor finding and needed a second session. | A recorded owner override, such as `close --finished --overrule <finding> --note`, logged with its reason. Owner design ruling needed: which findings may be overruled, and whether the override needs a fresh review. | S-M |
| Pin selects the binary | The pin is checked against whatever `claude` is first on PATH. Claude Code updated itself mid-session; the check refused the launch (fail closed), and recovery needed a PATH entry in the wrapper. | The pin names the executable (a path or a version directory), so tarlatan launches that build and checks it. | S |
| Agent-run tests | Check commands are exact Bash rules, so the agent cannot run one test file, and the full suite outruns a Bash call. Six of waxwing-1's failures surfaced only in the owner's verify. | With the check step (A2): an allowed argument pattern for a test runner, limited to the target's test files, examined for containment first. | M |

Recommended order: retry and back up, then task review and structured
rulings and the owner override, before item 2 below. The fresh task
review before each session caught three blocking problems in
waxwing-1's draft and stays part of the procedure.

### Stage 1: the store version check (2026-11-25)

Dogfood-5 and 5b built the version check and shipped it as v0.1.1
(record in the assisted-cycle plan). Lessons for the items above:

- The pre-session task review (Opus, 145k tokens) found eight
  important problems and no blocking ones; one proposed ruling came
  back from review 2 as wrong (an equality check between two version
  reads), and the coordinator replaced it mid-session.
- The reviewer cannot see what the coordinator verified outside the
  loop: review 3 asked again for a mutation run the coordinator had
  already done. This belongs with "rulings reach the reviewer".
- Neither the implementer nor the reviewer could run a test in the
  sandbox (`EPERM` on temporary directories, or the command refused),
  so every mutation check ran in the coordinator's isolated copy. This
  strengthens "Agent-run tests".
- The supervisor worktree lost its copied `node_modules`, and the first
  implement step ran without checks. A preflight in `session open` or
  `implement` should refuse a worktree whose check commands cannot
  start (A2).
- The owner gave a standing authorization for the non-automated loop
  (review and correct to exhaustion without per-step approval), which
  removes most of the friction until the run loop exists.

### Feedback from dogfood-9b (2026-11-30)

- The editing sandbox cannot delete a file, so a correction that
  should remove one leaves it, and the next review flags it again
  (dogfood-9b review 4). The coordinator's removal changes the reviewed
  tree, which blocks re-review, so the finding had to be overruled for
  a follow-up commit. Want: a way for the agent to delete a file inside
  the worktree under the same protections as `Edit` (with "Read-only
  text tools" below).

### Feedback from durable-effect (2026-11-24 and 25)

The durable-effect session's log
(`~/Desktop/tarlatan-feedback/durable-effect.md`, ten items) ranks:
(1) an owner override at close, which has now forced an abandoned close
on every target ("Owner overrules a finding"); (2) mid-session rulings
the reviewer and corrector see ("Task review and structured rulings");
(3) read-only text tools in the editing profile: the profile blocks
`sed` and `awk`, so de-1's agent retyped 1,101 lines of a verbatim move
and could not check its own column limit (new item, S); (4) long checks
outside the Bash limit ("Agent-run tests"); (5) a model-free probe (the
probe cost $1.16 against a $0.20 estimate) and `tl init` and
`tl config check` for onboarding (A2).

### Feedback from the targets (2026-11-26 to 28)

Waxwing's log (`~/Desktop/tarlatan-feedback/waxwing.md`, waxwing-2 to
waxwing-4 on v0.1.1, with its summary of Tasks 3 to 5) and durable-effect's items 11 to 22 with its
coordinator's report standing in for an owner
(`~/Desktop/tarlatan-feedback/durable-effect.md`) ask for overlapping
things. Each want, with where it stands:

| Want | Asked by | Status |
|---|---|---|
| Owner override at close; minor findings after the last correction close `finished`, not abandoned | durable-effect 9, 15, 19 and report; Waxwing-3 item 2 | Built on `main` (`overrule`, dogfood-6b); ships in v0.2.0 |
| Rulings the reviewer sees | durable-effect 8, 14; Waxwing-3 item 2 | Built on `main` (`ruling add`); first live use in dogfood-6f |
| More rounds when a session converges slowly | durable-effect 15, 19 | v0.2.0 slice 2 (`rounds grant`, `close --unconverged`) |
| Retry and back up a step | Waxwing-1 | v0.2.0 slice 3 |
| The coordinator's check results attached to the session and carried into the next brief (command, tree, exit, summary, log path) | Waxwing-2 item 1 (twice, one correction spent); durable-effect 13 and report point 2; dogfood-5 review 3 | New candidate, v0.3.0. Until then `ruling add` can carry a summary of results into every brief, as dogfood-6f did for a coordinator ruling |
| A logged owner change (paths and reason), shown to the reviewer apart from the agent's diff | Waxwing-2 item 3, Waxwing-3 item 6 | New candidate, v0.3.0 |
| One shared session record that implementer, reviewer and corrector read | durable-effect report point 2 | Partly met by rulings in every brief; the two items above complete it |
| The pre-session task review as a `tl` step, its findings and usage recorded | Waxwing-2 item 4 and the Tasks 3 to 5 summary item 1 (215k, 221k and 242k tokens; each found at least one blocking problem); durable-effect 11, 17 | Already on this roadmap ("Task review and structured rulings", part 1); confirmed as the most valuable step by both targets |
| A lint at session open: check commands against the allowlist, rulings against each other and against the base | durable-effect 12, 14, 18; Waxwing-3 item 2 ("anywhere" rulings) | New candidate, small; durable-effect's 30-second script is the prototype |
| Loop-level approval as a feature (approve the plan once, run the loop) | durable-effect report point 1 and 19 | Today a standing owner authorization recorded in each project's plan; a candidate to make a `tl` feature with the run loop |
| Long checks run by tarlatan between implement and review, results attached | durable-effect 5, 13 and report point 4; Waxwing's 57 to 78 minute verify | Already on this roadmap (A2, the check step); joins the evidence item above |
| Per-step cost in `status`, and clarity on Claude's repeated result events | Waxwing-2 item 2; durable-effect 19 | New candidate, small |
| Agent-run tests (named test files) | Waxwing-2 item 2 ($7.62 implement reasoning by hand); Waxwing-4 item 2 (one correction round on two tests only the owner's run saw); the Tasks 3 to 5 summary items 2 and 4 (wall clock dominated by hour-long verify rounds; agent-run tests named as the largest lever); dogfood-8 (implementer could not run its tests) | Already on this roadmap ("Agent-run tests") |
| Check scripts that run every phase and report signal deaths as killed | Waxwing-3 items 4, 5; the Tasks 3 to 5 summary item 2 | The owner's check scripts in `~/.config/tarlatan/`, not tarlatan; noted for the owner |
| A task review that asks whether the checks a task relies on back the claims made about them | durable-effect owner feedback (de-1) | For the task-review step's brief |
| Tasks that state their input domain (or threat model), and a review brief that asks the reviewer to class each finding as inside or outside it; findings outside go to the owner as notes, not blockers | durable-effect 21 (de-5: three reviews of inputs no program reaches); dogfood-8 to 8a4 (eight reviews of git states tarlatan never writes, until the owner's fail-closed scope ruling of 2026-11-28) | New candidate, v0.3.0, with the task-review step; until then a scope ruling with `ruling add` |
| A delegation event: the owner approves a loop for a tranche (allowed commands, a cost cap, the stop points) and every later event records whether the owner or the coordinator acted; a command outside the delegation is held for the owner | The coordinator's review of the tl and coordinator fit (2026-11-28): `--attest`, `--waive`, `ruling add` and `overrule` are owner acts the coordinator performs under prose authorizations tl cannot see | New candidate, v0.3.0; the owner decides whether it precedes the run loop |
| Pacing policy for both clients, so a waiver is rare again | The same review: every dogfood-8 launch carried `--waive` | Waits on the Codex windows entering the default policy |
| A machine output mode (one JSON result on stdout, the client stream to a file by default) and a way to await a launch | The same review; the tl operating rules (every launch redirected to a file, completion by polling) | New candidate, small |
| Findings triage in the review brief: each finding classed against the task's input domain and rulings, and marked when it needs the owner | The same review (most coordinator calls in dogfood-8 to 8a5 were triage); durable-effect 21 | New candidate, with the input-domain row above |
| Coordinator workload against the owner's: the Waxwing coordinator's count of Tasks 3 to 5 (about three short approvals a task, one real decision in three tasks, no touches during the loop) | Waxwing, after the owner's question on human bandwidth (2026-11-28) | Evidence for the delegation pattern; no baseline from before tarlatan |
| A controlled reviewer environment: a tarlatan-provisioned `HOME` and `CODEX_HOME` holding only authentication and a pinned runner configuration (model and effort pinned beside the version), the isolating flags, no inherited MCP servers, the vendored skills exposed where Codex reads them (`.agents/skills`), and the rollout's path and digest recorded with the review | Codex's answer of 2026-11-29 (`research/live/codex-discovery-2026-11-29.md`): every review so far ran with the owner's user model, effort, 37 user skills and two MCP servers, unrecorded | Owner ruling 2026-11-29: before v0.2.0 ships, one cycle after dogfood-8c |
| A stated threshold for work too small for a session, or a logged "coordinator change" for small work done outside one | Waxwing summary item 3 (R018's one-line fix and D001 Task 7 done directly, cheaper than a session) | New candidate; joins the logged owner change above |
| A measured target as a check command for performance tasks (a short benchmark with a threshold) | durable-effect 22 (a ruling cost most of a speed-up; only the owner's timing run caught it) | For the task-review step's brief and the task template |
| A minor finding after the last correction that does not spend a correction | Waxwing-4 item 3 | Answered by `overrule` and `rounds grant` (v0.2.0) |
| The owner's reasoning carried to the reviewer, so a settled point is not raised again | durable-effect 20 (de-4's first clean finish put it in a code comment) | Built on `main` (`ruling add`); ships in v0.2.0 |

The ledger-honesty point in durable-effect's report (accepted work
recorded as abandoned four times) is answered by `overrule` and
`close --unconverged`.

Waxwing's summary of Tasks 3 to 5 (item 4) puts the cost at about $22
of Claude launches, 680k tokens of task review and eight Codex reviews,
within the plan's estimate and not clearly under it: the quality gain is
clear, a speed gain is not, and no baseline from before tarlatan exists
to state efficiency as a number. Its largest lever is agent-run tests,
then the owner override (shipping in v0.2.0) and the every-phase check
mode.

### Feedback from Pinnule (2026-11-30 to 12-03)

Pinnule's log (`~/Desktop/tarlatan-feedback/pinnule.md`, from the
supervising session pinnule-99, on v0.2.1 and v0.2.2) restarts its item
numbers in its early sections, so items are named here by section: O1 to
O7 (onboarding, 11-30), I1 (T01 implement), R1 and R2 (T01 reviews), C1
(T02), L1 (T03's usage-limit correction), S1 and S2 (T03 reviews), the
11-30 summary's 4 and 5, then 6 to 16, then the dated notes of 12-02 and
12-03. The coordinator drafted this table on 2026-12-03 from the plans
and the code on `main` (be609c3); a status saying "candidate" is a
proposal awaiting the owner, not a ruling.

| Want | Asked by | Status |
|---|---|---|
| The probe script takes the release as an argument (or reads the `tl-<project>` wrapper) and times each command itself, since the editing profile denies `time` | O1, O6 | The owner's `~/.config/tarlatan/probe.sh`, not tarlatan; it still names `v0.1.1`. Noted for the owner |
| Onboarding docs: a fresh worktree's ignored build caches are empty and must be filled once outside the sandbox (and a new dependency cached before its task); the Codex home can be made and signed into at setup; moving the supervisor worktree between sessions (`git merge --ff-only` with no session open); rerunning the tests under a network-denying `sandbox-exec` as a free check before the paid probe | O2, O4, O5, O7 | New candidate, docs only. README and `src/facade/README.md` still say only `review` creates `codex-home`; O4 asks for a `codex-home create` command or that sentence changed |
| `CheckCommandRefused` suggests wrapping the command in a project script | O3 | New candidate, small; the error carries only the command today. Joins the session-open lint |
| `implement`'s stdout holds only the result, the client stream going to the raw file | I1 | Joins the machine output mode row (v0.3.0) |
| The reviewer can run the project's checks: a writable `TMPDIR` and a scratch copy of the snapshot, or the owner's check results stated in the review brief | R1, 7 | New candidate. The second form joins the check-results row (v0.3.0); the first is a change to the controlled reviewer environment and needs its own design |
| The review brief names the project checks deliberately unavailable to the reviewer (the denylist) | 8 | New candidate, small, a brief change |
| A convergence threshold: fix these and close unless the next review finds a major on the reference inputs | R2, S2, summary 4 | Answered in part by `overrule` and `rounds grant` (v0.2.0); the rest joins the input-domain and findings-triage rows (v0.4.0) |
| Earlier steps' evidence reaches later steps: a per-step command log (command, exit, denied or not) taken from the raw stream, and prior handoffs in the correct and review briefs | C1, 9 | New candidate; completes the shared-session-record row with the check-results and owner-change rows |
| A usage-limit exit classified as its own outcome, refunded, with the way out named | L1 | Built in v0.2.2 (dogfood-13): `RateLimited` with its windows and the `back-up` command in `status`. The refund still takes the owner's `back-up` |
| The review brief notes commits on the owner's branch since the session's base, so records outside the snapshot are not reported missing | S1, summary 5 | New candidate, a brief change |
| `QuotaHeld` gives each window's reset time and the way to retry | 6 (repeated at the v0.2.2 switch; durable-effect de-18, 2026-12-11: two failed launches before `--waive`) | New candidate, small; `QuotaHeld` carries only the provider today, and its message should name `--waive` while usage readings are not wired into admission (README "Status"). Near the pacing-policy row |
| Implementers see the tail of long check output (kept by the client, or a fixed `2>&1 \| tail -n N` allowed) | 10 | New candidate; to settle with agent-run tests' sandbox design |
| A configured check run after each step, its result in the outcome and `status` | 12 | Joins the check-step and check-results rows (v0.3.0) |
| Finding ids unique in the session; a short status; the findings draft named | 11, 13, 14 | Built on `main` (dogfood-14: qualified finding ids, `tl next`) |
| Whether a don't-ask Bash denial is routing or a stop | 15 | Owner ruling 2026-12-01 ("Denials in the editing profile" below); to build with the next brief change |
| A Codex review cut off by its usage limit is `RateLimited` with the reset time | 16 | Candidate for v0.2.x ("Codex's usage limit is `Unclassified`" below), found again in dogfood-17 |
| The recorded handoff is the step's substantive report, not a short last `result` replying to the agent's own background watchers | 12-02 note (P2-T04 correct 1) | New candidate; joins the "repeated result events" row. Not yet reproduced against tarlatan's handoff extraction |
| `tl-watch` treats a mid-step `result` (the agent waiting on a background command) as the end of the step | 12-02 note (P2-T04b correct 2) | The stopgap `~/.config/tarlatan/tl-watch`, not tarlatan; same cause as the row above, and the same trap for any await in the machine output mode |
| The project's formatter, style gate and slow tests run inside a step (`purs-tidy`, `node scripts/style.mjs`, `npm run test:slow`); without them steps hand off code that fails `npm run check` | 12-03 report (P2-T04b and earlier) | Configuration, not tarlatan: `checkCommands` lists only `check`, `test` and `denylist`. Pinnule told (2026-12-03) it may add exact commands between sessions with the owner shown the diff, and wrap globbed or redirecting commands in project scripts (see O3) |
| Deleting files inside the worktree from a step | 12-03 report | New candidate: the item-15 ruling routes `cp` and edits to the file tools, but no file tool deletes, so deletions fall to the supervisor |
| A client-made `.claude/.cc-writes` directory in the worktree makes a project gate fail with EPERM | 12-03 report | Done by dogfood-52: confirmed in dogfood-49b2 (the shell's working directory), and Claude's "Denials" now says to run each command from the working directory itself |
| A way to try `task review` without leaving v0.2.x: a dry run, a review recorded outside the target's log, or a documented upgrade path between tranches | 17 (12-03, a hand-run Codex review of P2-T04d's task on v0.2.3) | New candidate; the first task review moves the log to format 3, which v0.2.x refuses. For the v0.3.0 release notes at least |
| A configured pre-send check on every brief (the project's private denylist), refusing the launch when it fails | 18 | New candidate; today the supervisor scans briefs by hand. Applies to every role's brief, not only task review |
| Owner-side work committed before `session open` (P2-T04d's font build): whether the task review comes before or after it, and whether a HEAD change makes the review stale | 19 | For slice 2's `session open` output, which prints the reviewed HEAD beside the current one; the design does not yet call a review stale on a HEAD change |
| Include files labeled in the task-review brief as the drafter's claims to check, not established facts | 20 | New candidate, small; a wording change to the task-review brief, for slice 2 |
| A reviewer that can run the project's checks, against today's read-only one | 21 (a data point for R1 and item 7) | Joins the R1/7 row; Pinnule adds the run's outcome |
| The task file names the model for each role (with conditions on the paths a finding touches); tarlatan records it in each step's intent, refuses a launch that differs unless a reason is recorded, and escalates to the stronger model after a cheaper round's findings in the same area | 12-03 proposal (the Pinnule owner) | New proposal, needs a design and the owner's decision. Related: the reviewer's pinned model (controlled reviewer environment) and the pins check (`pinsMatch`) |

### Feedback from fourth-out (2026-12-03)

fourth-out (`~/Desktop/tarlatan-feedback/fourth-out.md`) onboarded on a
vendored v0.2.3 the same day. Besides the empty caches and the probe
script's hardcoded release (Pinnule's O1 and O2, above):

| Want | Asked by | Status |
|---|---|---|
| A guard for a release run from a copy vendored inside the target's own checkout, which a branch switch or a landed edit can change | fourth-out onboarding | The target's wrapper checks the copy against its `VENDORED.json` digests before each run; the coordinator advised running a copy outside the repository. New candidate: tarlatan verifies its own tree at startup |
| Rebinding a target whose owner checkout moved before any session opened | fourth-out (checkout moved from `~/Desktop/baseball`) | No rebind in v0.2.3; the binding is never replaced. The owner declined the rename cutover's path and approved a one-time hand repair (2026-12-03): the coordinator backed up the state directory, rewrote `ownerCheckout` in the binding and `gitDir` and `commonDir` in the log's only event (`WorktreeCreated`), and `status` then showed `TargetBound` with the worktree check passing. New candidate: a `rebind` allowed only when the log holds no session, rewriting both records |

## Version map (proposed 2026-11-29)

The coordinator's mapping of the candidates above to releases, one theme
each, discussed with the owner on 2026-11-29. v0.2.0's contents are the
owner's rulings; the owner ruled the same day that agent-run tests come
soon, in v0.3.0; the rest of v0.3.0 and v0.4.0 is proposed. v0.5.0 is
provisional and is planned only after v0.3.0 ships.

| Version | Theme | Contents | Status |
|---|---|---|---|
| v0.2.0 | Recovery and owner rulings | On `main`: findings in the log, `ruling add`, `overrule`, re-review, `rounds grant`, `close --unconverged`, snapshots kept by ref, the restore. To land: dogfood-8b (the line, `retry`), dogfood-8c (`back-up`), the controlled reviewer environment. Then the release steps | Owner rulings |
| v0.2.x | Fixes only | The `ps -A` stall: list only tarlatan's process groups | Proposed |
| v0.3.0 | Agent-administered tl, agent-run tests, and the shared session record | `tl task review`; agent-run tests (named test files), offline; a machine output mode with `await`; `tl next`; per-step cost in `status`; using Codex selectively (owner, 2026-12-06); the shared session record, whole: `tl change` and drift, the accepted set, `tl check` and its gates, one raise to log format 5 (slices D to G). Scope cut by the owner on 2026-12-06: authority moved to v0.4.0 | Proposed |
| v0.4.0 | Authority, and better work before and during the session | the delegation event with the acting principal recorded, and owner acts gated on a TTY (moved from v0.3.0 by the owner, 2026-12-06); the efficiency analysis run (owner, 2026-12-05: learn from v0.3.0's cost records); the session-open lint; tasks that state their input domain and reviewers who triage findings against it; Linux launches for implement and correct, with agent-run tests under bubblewrap probed on a Linux machine (owner, 2026-11-30: v0.4.0 or later) | Proposed |
| v0.5.0 | Distribution and autonomy | The MCP facade and plugin; pacing policy for Codex; the run loop (B12 to B18) | Provisional |

Why this order: v0.3.0 makes the coordinator pattern the targets and
tarlatan already use safe and cheap, settles what an approval means
before anything builds on it, and brings the largest cost lever
(Waxwing's summary item 4: agent-run tests) forward, by the owner's
ruling. Widening the implementer's sandbox still gets its own design
pass before its cycle. The `ps` fix is a bug and does not
wait for a theme.

v0.5.0 is not plannable yet:

| Candidate | What exists | What it waits on |
|---|---|---|
| MCP facade and plugin | The architecture allows a second facade; Codex's discovery (`research/live/codex-discovery-2026-11-29.md`) shows how a plugin ships skills; the coordinator's guidance for choosing a client (`docs/how-it-works.md`, "Choosing a client", dogfood-24) is written for its coordinator skill | v0.4.0's delegation model for its tool permissions (authority moved there on 2026-12-06), and the machine output mode for its tools |
| Pacing policy for Codex | L2 read Codex's usage windows (2026-11-16) | A design for the windows in the default policy, and data on pacing decisions (every launch is waived today) |
| The run loop (B12 to B18) | The approved design, revision 6.1 | L4 (crash and restart) waits on B13 to B15; the loop should automate what v0.3.0 and v0.4.0 settle, not the coordinator's present manual rules |

Two signals would move an item earlier: the targets' coordinators asking
for typed tools (the MCP facade), or the reviewer-environment work
showing that the pinned Codex model changes review quality materially
(pacing and model choice for Codex).

## Follow-ups from dogfood-11 (owner ruling R5, 2026-12-01)

- Check `testCommands` patterns by their effective meaning: escaped and
  grouped forms (`\-x`, `(-a|a)`, `\/tmp`) pass the raw-prefix check today;
  `tl-test`'s file-argument check (D1) still refuses dash-leading arguments.
- Detect extended-glob syntax in context, so a bracket class or an escape
  holding those characters is not refused.
- Map a failed working-directory or user lookup during launch preparation
  to `TestLaunchPathRefused` instead of a defect.
- From the targets (2026-11-30): a usage-limit exit recorded as
  `Unclassified` and counted, with `retry` refused (`WrongState`); Pinnule
  recovered with `back-up`. Candidate for a v0.2.x fix.

## Network grants for agent-run tests (deferred, owner 2026-12-01)

Probe 3 showed sandboxed code can read the owner's GitHub credential from
the keychain through `git-credential-osxkeychain`, silently; `denyRead`
cannot cover a Mach service. Grants (the plan's slice 3, dogfood-12) wait
for a design that shuts keychain access off for the sandbox: research
whether Claude Code's sandbox can deny the Security service's Mach
lookups, or run agents as a user without the owner's keychain. Until
then, the residual without network is stated in the design.

## Found in dogfood-14 (2026-12-01)

- **`back-up` and `retry` fail in a worktree with a large ignored tree.**
  The restore's pre-check runs `git ls-files --others --ignored` through
  `execFile` with the default output buffer; a copied `node_modules`
  overflows it ("stdout maxBuffer length exceeded"), so the restore is
  refused. Worse, Node kills the child with SIGTERM when that limit is
  hit, which breaks "tarlatan never signals" (the class review 4 of
  dogfood-11 found in the removal module). Fix: drain git's output
  without an output limit in `src/runtime/git.ts`, and test a listing
  larger than the old limit. Candidate for v0.2.3. Workaround: move
  `node_modules` out of the worktree for the back-up.
- **`tl-watch` reads only the result's subtype**, so a usage-limit
  cutoff (`subtype: "success"`, `is_error: true`) shows as "ended
  success". Fixed in the stopgap script.

## Tech debt: finding ids (owner, 2026-12-01)

Restrict finding ids to `A-Z a-z 0-9 . _ -` when a review is recorded.
Dogfood-14's reviews kept finding ways a reviewer-recorded id could
display like another (a newline, shell quoting, a lone surrogate beside
U+FFFD, the literal `<findingId>`, spaces before the severity). `tl next`
offers copyable arguments only for ids in that alphabet (R8), and
`--json` keeps every id exactly, but the text and the findings draft can
still show two hostile ids alike. The risk needs a reviewer coaxed into
recording such ids, and its worst outcome is a logged overrule of the
wrong finding. Rejecting the ids at recording removes the class; it is a
recording change, so it belongs with v0.4.0's reviewer triage.

## Tech debt: architecture sanity checks (owner, 2026-12-09; after 1.0)

A read-only audit (`~/Desktop/tarlatan-runs/arch-audit/report.md`, at
7991869) found drift from the decision-core rules that every current
gate misses: the gates check imports, closed vocabularies, syntax and
size, not what a string means, what a function passed into the core
does, or where a branch or an error class lives. Each item gets its
gate, with must-fail fixtures and a baseline that may only shrink, in
this order:

1. Sync disk reads in "pure" core code (High): Program passes
   `lstatSync` and `realpathSync` lookups into Domain, Features and
   Format (4 sites, 6 modules). Read the facts as an Effect first, or
   make the lookup an Effect capability. Gate: no Runtime value as an
   argument to a core call.
2. Core imports (Med): Domain imports `picomatch`, though the layer
   rule's message says the core imports only `effect`. Gate: Domain and
   Features import `effect` and relative paths only; Format lists its
   packages, each with its reason.
3. Refusals decided in Runtime (High): `runtime/test-paths.ts` builds 5
   `TestRefused`. Runtime returns facts and Features decides.
4. Duplicated tokens and rules (Med): 13 tokens defined in 2 to 8
   modules each (the temporary-variable lists in 3 layers), and path
   containment by text written 4 times, case-folded once and
   case-sensitive three times. Gate: one defining module per outside
   token.
5. Outside tokens in Domain and Features (High/Med): Codex's argv, flag
   lists and environment variable names (`src/domain/profiles.ts`,
   `codex-flags.ts`, `review-temporary.ts`; AGENTS.md: "The outside
   token stays a constant in its decoder"); values Claude, Codex, `ps`
   and `node` print, compared in Features; 55 more file names,
   environment names and git modes. Format decoders return Domain facts.
   `Clients.Codex` and the decisions that depend on the client stay in
   Domain. Gate: an ESLint `no-outside-token` rule and a ban on regex
   literals in Features.
6. The layer READMEs disagree on whether Program decides anything; fix
   the sentences and pin them in the README test.
7. Refusal and hold errors defined in Program (13) and Format (3) move
   to Domain. Gate: a refusal-style suffix only in Domain.
8. 16 Program modules that are pure tables and decisions (two with no
   test) move to Features, with 12 Program branches on closed
   vocabularies. Gate: each Program module exports something Effectful.
9. git exit codes compared in Program and Features (38 comparisons) move
   into one Format decoder per command. Gate: `.exitCode` comparisons in
   Format only.
10. Policy in Format: the denied and allowed command lists and refusals
    built inside renderers. Needs the owner's ruling on where profile
    policy lives.
11. Core tests that import Runtime or Program (23): the layer table
    applies to `test/` too.

Left as judgment, not gates: the protected-name set, the persisted cost
field names (dogfood-20), the CLI's flag-combination rules and bare
words such as `exec`. Each move is a refactor with no behavior change,
proved by the existing goldens.

## `tl task review` moves to v0.3.0 (owner, 2026-12-01)

The owner asked for a reviewer of the plan or task before it enters the
implement loop, above all when Claude drives `tl` and helps draft the
task. Today the coordinator spawns a fresh Claude agent outside tarlatan,
and the owner pastes Pinnule's plans into Codex Desktop by hand. Neither
is independent of the drafter when Claude drafts, recorded in the log,
or tied to `session open`. Every task review on 2026-11-30 and 2026-12-01
found blocking problems before code (dogfood-11's `/bin/rm -rf` and op-id
order, dogfood-13's `null` decoding and replay change, dogfood-14's
unobservable verdict inputs, dogfood-15's gate that missed its own bug),
each for 100,000 to 190,000 tokens.

Sketch, for the design: `tl task review <task file>` before `session
open` launches the reviewer (Codex by default, in the controlled
read-only environment `review` uses) with a task-review brief (faithful
to the design and plan, implementable in the sandbox, rulings stated,
each fact with a separating counterexample, existing tests that break,
work only the coordinator can do), on the task and the documents it
cites; records the review, its findings and its usage against the task's
digest; the owner's answers become rulings the implement brief carries;
`session open` reports whether the task was reviewed at its current
digest. Open for the design: the reviewer's client and configuration,
whether `session open` refuses an unreviewed task, rounds of task
review, and targets whose plans live outside the repository.

## Denials in the editing profile (owner ruling, 2026-12-01)

Pinnule's item 15: in don't-ask mode the client denies a Bash command
such as `cp` or an edit script and points to Read, Edit or Write, and
agents' baselines ("never reach a denied effect another way") then
disagree with reviewers on whether using the file tools is a
workaround. Owner ruling: it is routing within the profile. The
implement and correct briefs will say that Bash runs only the configured
commands, that reading and editing files inside the worktree is done
with Read, Edit and Write, so a Bash denial of such an action means
"use the file tools", and that a denial of the effect itself (a path
outside the worktree, a protected path, the purpose of a denied command
such as `git commit`) is a stop: quote it and stop. The review brief
says the same. To build with the next brief change (with `tl task
review`, or sooner as a patch); targets may put the rule in their
AGENTS.md now.

## Codex's usage limit is `Unclassified` (found 2026-12-02)

Dogfood-17's review 2 hit Codex's usage limit. Codex 0.170.0's stream
ends with `{"type":"error","message":"You've hit your usage limit. …
try again at 10:15 PM."}` and a `turn.failed` carrying the same message,
and the review was recorded `Unclassified`; v0.2.2 classifies only
Claude's limit. Wanted: the same treatment for Codex (`RateLimited`, the
way on named by `status` and `tl next`), from the error event's text,
since Codex's events carry no structured code here. The way on today is
`back-up` to the step before the review. Candidate for v0.2.x.

## Follow-ups from dogfood-17 (owner ruling R5, 2026-12-02)

Before or with slice 2 of `tl task review`: hash the tracked diff's raw
bytes (a non-UTF-8 diff today blocks the review); refuse, before
publishing, when an untracked file's contents cannot be read (today its
error text is hashed); anchor the diff to the recorded HEAD and detect a
move during the observation; keep the task copy's exact text, trailing
whitespace included, in the brief.

## Follow-ups from dogfood-18a (owner, 2026-12-03)

With slice 2 or before it: review 6's overruled findings (the pinned
invocation test builds its expected diff arguments with production's
`trackedDiffArgs`, so dropping `--no-ext-diff` goes unseen; the
refusal tests use only root-level paths, so a basename would pass; the
CHANGELOG and `regular-file-read.ts` say a file that grows after
`fstat` is refused, which holds only when the bytes read pass the cap).
Split `src/program/task-review.ts` (440 lines) under the 250-line
module limit (R5): done in the house-limits cleanup of 2026-12-04, with
every other module of the tree. Tell a completed task review from one that stopped
early (the first live run returned only a `BLOCKED` finding and counts
as usable under the approved rule, which the owner kept for slice 2,
2026-12-04). A typed refusal at `session open` when copied task
rulings would make a brief too large for one argument (today the
launch fails; owner, 2026-12-04). Corrected 2026-12-04: correction 3's
stream holds one `result`, of $2.63; the $0.0087 read earlier as a
second result is the Haiku share inside its `modelUsage` (coordinator
plumbing design, section 3).

## Follow-ups from dogfood-18 (owner, 2026-12-04)

Done in dogfood-19 (d63bbac, 2026-12-05): the first three items. The
fourth, a lint or review rule for variadic functions passed point-free
as callbacks, is the coordinator's, outside a session.

- `task ruling add` resolves the configured ledger directory while
  comparing the target binding, so a ledger directory whose ancestor
  lost search permission stops it (review 4, F1). Decide between
  comparing the binding and running on the recorded target as
  `step-ended` does.
- `tl next` on a brand-new configuration with no project log reports
  `NextStateMissing` instead of listing `task ruling add`, which can
  create the log (review 5, F1).
- The CLI test of `session open`'s stderr checks one unsettled id;
  check both in the case with two (review 5, F2).
- Production capabilities passed point-free to `Effect.forEach` receive
  the index too; `warn` and `show` now take exactly one line (R1). A
  lint or review rule for other variadic functions used as callbacks.

## Learning from rounds, models and cost (owner, 2026-12-04)

The owner asked for a learning aspect: the correlation between a task's
rounds, the model chosen for each role and the nominal cost, to aid tool
selection over time. v0.3.0's coordinator plumbing records what it needs
and the log cannot recover later: each step's cost with its per-model
breakdown, Claude's subagent models included
(`docs/plans/2026-12-04-coordinator-plumbing-design.md`, section 5).
Still open, for its own design: what the report shows, whether it reads
every target's log or the shared ledger, whether it seeds itself from
the raw files already on disk (about 240 Claude and 236 Codex runs on
2026-12-04), and whether it ever recommends a model. Related: Pinnule's
proposal that the task file name each role's model (above).

The owner's usage report of 2026-12-05 put one skill
(`gate-integrity`) at 26% of a day's usage, from a target's
coordinator, not from tarlatan's own steps. The learning record should
also say which skills each step loaded: both clients' streams show a
skill load as a tool call, so a step's cost can be set beside the skills
it read, and a skill that drives cost shows up per step and per role.

Pinnule's coordinator traced that 26% (2026-12-05): its task files told
every tarlatan Claude step to load seven skills up front,
`gate-integrity` last, and each stayed in context for the whole step
(one implement: loaded at turn 10 of 729). Its coordinator now loads
`gate-integrity` only when a task writes or changes a gate. Its caveat:
the report may credit a turn to the most recently loaded skill, so the
26% may be attribution, not the skill's own cost (about 17 KB); check
how the report attributes usage before reading the figure as spend.
Tarlatan's own tasks load the three skills AGENTS.md names, each
relevant to every code step.

### The efficiency analysis run (owner, 2026-12-05; v0.4.0)

The owner asked for a planned analysis run, in v0.4.0 or v0.5.0, to
learn from the observed usage and iterate toward less token spend and
less wall-clock time. Proposed for v0.4.0, once v0.3.0's cost records
have accumulated over a few cycles on tarlatan and the targets. Its
inputs: the project logs' `StepCostRecorded` per step and model, the
raw streams already on disk (about 240 Claude and 236 Codex runs on
2026-12-05, in five state directories), the Claude Code transcripts of
the steps and of the coordinators, and the owner's usage reports. Its
questions, to settle in its design: cost and rounds by role and model
(could implement or correct run on Sonnet?); what skills each step
loaded and what they cost; the review tail (dogfood-19 spent reviews
3 to 6 on test-strength findings once the source was settled, the
owner's standing rule of 2026-12-05 being the first response); what a
task review costs against the session rounds it saves; coordinator
context growth across long sessions; and Codex input, mostly cached
re-reads (1.05M to 2.2M input tokens per review in dogfood-19). Its
outputs: findings with their evidence, changes to configuration and
standing rules the owner approves, and tarlatan features (a model per
role, conditional skill loading in task templates, coordinator restart
points). A design comes first, with the analysis's method fixed before
the data is read.

## Carried to dogfood-20 (owner, 2026-12-05)

Review 6 of dogfood-19, overruled by the owner as test-strength gaps:
the live `--follow` fixture writes three lines before waiting on the
stderr sink, so a launch that buffered them would pass
(`test/program/launch-output-fixtures.ts`); the quiet review and quiet
task review runs lack the three-line fixture with a non-UTF-8 line
(`test/program/launch-output-steps.test.ts`).

## Carried to dogfood-21 (owner's standing rule, 2026-12-05)

Dogfood-20 review 5 F1: the status cost tests check Program's report,
not the JSON the production `status` prints, so a schema that dropped
`costs` would pass (`test/program/status-costs-history.test.ts`).

## Carried from dogfood-21 (owner's standing rule, 2026-12-05)

Dogfood-21 review 5, overruled as test-strength gaps: the launcher
tests count calls that construct the listing Effect, not runs of it, so
an Effect built once and run twice would pass the exact-one-listing
assertions (`test/program/launcher-record-fixtures.ts`); and the
inserting-transaction and rollback cases for `LauncherRecorded` start
from formats 1 and 3 but not 2 (`test/runtime/project-log-launcher.test.ts`).
Also untested: correction 3's fix of the await loop's stack growth
(rounds chained through `Effect.flatMap`), which rests on review; a
probe that drives many rounds and checks the heap stays flat would
cover it.

## Read-only Bash in the editing profile (found 2026-12-05)

Dogfood-20's implementer ran `ls`, `cat`, `grep`, `sed` and `cd` in the
don't-ask editing profile without a denial; a `for … cat` loop was
denied. The briefs say Bash runs only the configured commands, so
either Claude Code allows its own read-only commands regardless of the
profile's allow list, or the profile allows more than intended. Nothing
was written. To probe with the pinned client before v0.3.0 ships: which
commands run, from which settings, and whether the briefs or the
profile should change (containment, A3).

## `effect/cli` was never evaluated (found 2026-12-05)

effect 4.1.4 ships `effect/cli` (commands, flags, arguments, help,
completions; every module `@stability unstable`). Tarlatan parses argv
by hand in `src/facade/cli-*.ts` (about 1,380 lines) since the first CLI
commit (7ffa281), and dogfood-19 added to it. No record shows
`effect/cli` considered, and the stability watch does not track it. A
candidate for an evaluation under dependency-intake (does it express
the CLI's compatibility surface: exit 2 for usage errors, a repeated
flag refused, `back-up open|<opId>`, qualified finding ids, the task
file among `--include` pairs), with a spike on two or three commands.
The owner ruled (2026-12-05): after v0.3.0 ships.

## Coordinator restart points (found 2026-12-05)

Tarlatan renews the agent's context with every step, but the
coordinator sessions that drive it run for days (Pinnule's was five
days old on 2026-12-05, and this repository's coordinator ran across
two days of slices), so every turn re-sends a long context; the owner's
usage report ranked "start fresh when you switch tasks" first. Candidate
(after v0.3.0): when a session closes and its record is complete, `tl
next` says this is a good point to start a fresh coordinator, and one
command prints what a fresh coordinator needs to resume (the state in
force, the last records, the open questions for the owner). It belongs
with the agent-administered `tl` theme and the MCP facade.

## Carried from dogfood-22 (owner, 2026-12-06)

To dogfood-23's task (client selection's slice 1; owner, 2026-12-06). Review 5 F1 (overruled under the
standing rule): the session model's coverage flags for review and
restore (`test/features/session-model-tree-launch.ts`,
`session-model-tree-restore.ts`) count an unusable review or an unknown
prior tree; require two known, different revisions and a usable review.
Review 8 (overruled by the owner): F1, `src/program/handoff.ts`'s opening
comment states the check order of `close --finished` wrongly (the settle
runs before state and attestation when no restore is held and the tree
is known); F2, `src/program/README.md` and `docs/how-it-works.md`
describe waiver expiry on refusal wrongly (`SnapshotRefused` and
`TreeChanged` expire an armed waiver, `Drift` keeps it); F3,
`src/features/session-current-tree.ts` repeats the line's acceptance
predicates for `Finished` and `StepRetried` instead of sharing the
accepted-attempt lookup with `session-line.ts`.

## Carried from dogfood-23 (owner, 2026-12-06)

To dogfood-24's task (client selection's slice 2). Review 5 F2
(overruled under the standing rule): restore coverage in
`test/features/session-model-tree-restore.ts:83` counts a usable review
a back-up superseded; use the model's current-line membership and add
that counterexample. Review 6 F2: `src/facade/README.md:95` must say a
session review raises a log below 5 straight to 5 (`ReviewScoped`).
Review 6 F3: `README.md`'s opening and `docs/how-it-works.md` say the
client per role is configurable; slice 2 makes that true, and until it
lands they should describe slice 1's per-launch override.

## Carried from dogfood-24 (owner, 2026-12-07)

To dogfood-25's task (slice E). From the gate review (review 4), all
overruled by the owner: F1, `next` reports the re-review after a partial
overrule as allowed after a logged change while the command refuses it
with `TreeChanged`; slice E's accepted set makes the re-review run, and
dogfood-25 adds the tests that `next` agrees with the command there and
that an owed gate still runs after a logged change. F2, restore the
`session open --gate-reviewer gpt` case through `main` (exit 2, empty
stdout, stderr naming the flag and the value). F3, assert the whole
`report.state.session` from `status`'s output in
`test/program/recorded-policy.test.ts`. F4, `docs/how-it-works.md`'s
plain-map sentence holds for reviews that follow the plain schedule (a
Claude departure under `reviewer: codex` is not a gate review).

Also to dogfood-25: the scoped (since-last) brief tells the reviewer to
check the last correction's findings only. In dogfood-24 a Claude
since-last review passed (review 3) while a coordinator ruling (R3) left
a test failing; the brief should also ask the reviewer to report every
ruling still unresolved. Slice G's check gate makes this structural.

## Codex as implementer and corrector (owner, 2026-12-07; v0.3.0)

The owner ruled it part of v0.3.0, so a target can run with Codex alone.
Today `clients.implementer` and `clients.corrector` refuse `codex`
("Codex has no editing profile yet"). Needed: a Codex editing profile
(the write rules, git-directory denials, outward tools and configured
check commands of Claude's editing settings, in Codex's sandbox and
approval terms), `tl-test` under Codex, a verified Codex pin for
editing, live probes, then lifting the refusal. Design note first;
sized at about dogfood-9 plus dogfood-11 by the client-selection design.

## Codex review profile gaps (found 2026-12-07, Codex editing pre-work)

From the pre-work note (`2026-12-07-codex-editing-prework.md`), checked
by the coordinator: the Codex review argv never turns off web search,
which Codex 0.170.0 enables by default (`cached`); and the forbidden
argv list in `test/domain/profiles.test.ts` lacks three flags 0.170.0
added (`--approve-for-me`, `--dangerously-bypass-hook-trust`,
`--trust`, all present in `codex exec --help`). Both affect today's
review profile; fold them into the Codex editing slices, which change
the same argv and test.

## Editing agents can read the owner's secrets (found 2026-12-07)

Both clients' sandboxes let commands read the whole disk (Claude's
editing profile, and Codex's `":root" = "read"`), so an editing agent's
commands can read `~/.ssh`, the owner's real `~/.codex/auth.json` and
similar files and copy them into the worktree, where tarlatan keeps
them in snapshot refs. The Codex editing design (2026-12-07) denies
tarlatan's own Codex home; the rest is open. Candidate: deny-read
entries for the owner's credential paths in both profiles, and a
snapshot-time refusal of files that look like keys.

## Carried from dogfood-25 (owner, 2026-12-07)

Built in dogfood-26 (F1 and F2; the held check made reachable by R4's
generator fix). To dogfood-26's task (slice F, which touches the briefs). From the third
gate review (mxdm2yrz-yqzutc), overruled by the owner: F1, a valid UTF-8
patch holding a NUL (git's binary heuristic reads only a blob's first
8,000 bytes) passes the inline caps and makes the brief an invalid
process argument after batch I; render it as a pointer and test with a
real git snapshot. F2, `fittedBrief` (`src/format/brief-budget.ts`)
re-renders the whole brief per pointer (quadratic; its `Arr.range` bound
breaks readable-functional-code rule 11); measure each block once and
accumulate. Also: the C9 caller property's held check cannot tell a held
request from a fresh lookup in its generated runs (R9; the real held
rerun in `back-up-attempt-start.test.ts` covers it); and `correct`
publishes the findings copy before its `BriefTooLarge` check (review 8's
note; harmless, since the copy is named by its hash).

## Carried from dogfood-26 (owner, 2026-12-08)

To dogfood-27's task. From the second gate (mxene088-rc78xu), overruled
by the owner: F1, the `Review incomplete:` marker scan
(`src/format/review-incomplete.ts`) still misreads fences: a line of
three backticks whose info string holds a backtick opens a false fence
and hides the marker, and a `>` inside an open top-level fence can close
it. That was the third round of fixes to a hand-written CommonMark
subset; replace it with a published CommonMark parser and keep both
cases as regression tests. From the third gate (mxeo5liq-rcyp6s), all
minor and overruled by the owner: F1, status's liveness reread can pair
a newer check with the older current tree (build session and checks
from one log position); F2, `--follow` rescans the whole unfinished line
each poll (scan only new bytes); F3, `cli-check-c8` should probe cleanup
at export and kill `tl` after `CheckEnded` before cleanup; F4, tests for
`CurrentTreeUnknown` on `check` and `check waive` and for a successful
waive's exact stdout. Also untested wiring (R9, review 7):
`production-check.ts` passing `--follow` to `followerOf`, and
`status-fields.ts` passing the reread to `stateWithRereadChecks`.

## The editing profile cannot search (found 2026-12-07)

Dogfood-24's implementer reported that it could not search the
worktree: the pinned client (2.1.331) has no Grep or Glob tool, and the
editing profile allows no `rg`. It missed two tests it was asked to
update, which cost a check round. Built in dogfood-25 (ruling 10). Candidate was (small, v0.3.0 if a slice
touches the profile): allow `rg` (bare and with arguments) in the
editing profile, as the review profile does, and name it in the
implement and correct briefs.

## An incomplete review recorded as passing (found 2026-12-07)

Built in dogfood-26 (the `Review incomplete:` marker; its scanner's
remaining fence cases are carried to dogfood-27).

Dogfood-25's review 2 (Claude, since-last) stopped after four actions
when the review profile denied a compound Bash command (`f=$(find
node_modules/...); rg ...`). The brief tells the reviewer to stop on a
denial, and it must end with a findings block, so it wrote `[]` and said
in prose that the review was incomplete. Tarlatan classified it
`Success`, a passing review, and scheduled the gate. The owner backed up
to the correction to withdraw it, which (the running `tl` predating
slice E) discarded a logged change the coordinator then re-applied.
Candidates (small, v0.3.0): the review briefs take the owner's
2026-12-01 denial ruling, as the editing briefs did (a denied read is
routing: use another allowed command or Read; a denied effect is a
stop); and a reviewer that stops gets a way to say so that tarlatan
does not read as a pass, such as a status line beside the findings
block that classifies the review as unusable.

## No manual conditionals at Effect type boundaries (owner, 2026-12-08)

The owner: "look askance at manual conditionals, especially at
boundaries between Effect library types." Prompted by `standingCheckOn`
(`src/features/check-shown.ts`, dogfood-27): `facts.configured ? … :
Option.none()` is `Option.flatMap(Option.liftPredicate(facts,
isConfigured), …)`. About 116 conditional expressions in `src/` have an
arm that builds an Effect type (`Option.none` or `some`, `Result.succeed`
or `fail`, `Effect.succeed`, `fail` or `void`), and about 96 `if`
statements need the same look. The owner approved an ESLint rule in
`eslint.rules.js` (a change to lint configuration) that flags a
conditional expression or `if` whose branch constructs one of those
types and names the combinator (`Option.liftPredicate`, Effect's name,
since 4.1.4 has no `Option.fromPredicate`; `Option.filter`,
`Option.match`, `Result.fromOption`, `Effect.fromOption`, `Boolean.match`
imported as `Bool`). Built under gate-integrity: decided on the syntax
tree, with must-fail and near-miss fixtures, an empty allowlist, and a
sweep of every existing site in the same slice. Planned as its own slice
after the phase-table slice.

The owner (2026-12-08): what this teaches about Effect goes back into the
skills. The rule and the combinator catalog land first in the owner's
skills repository (github.com/Ethan826/skills): `effect-v4`'s SKILL.md
and its reference lint config (`skills/effect-v4/lint/`,
`checks/effect-v4-lint/`), and `readable-functional-code`'s
`typescript.md` (the two-arm rule extended to booleans). Tarlatan then
refreshes its vendored copies as `docs/dependency-intake.md` describes
(`.claude/skills/VENDORED.json`), never by editing a copy, and its
`eslint.rules.js` follows the reference config. The research behind it
(the coordinator's, 2026-12-08) is kept with the slice.

Research and owner rulings (2026-12-08; the research in
`~/Desktop/tarlatan-runs/research/conditionals-research-2026-12-08.md`,
to be committed with the slice): a parser pass found 721 conditionals in
`src/`, 246 ternaries with a branch that builds an `Option`, `Result` or
`Effect`. The owner's scope is every conditional where a combinator
exists and is not contrived, with our own small combinators where that
helps:
- generator guards (`if (bad) return yield* new E()`) are banned in
  favour of `yield* Effect.fromResult(Result.liftPredicate(value, ok, () =>
  new E()))` or `Effect.filterOrFail` (a `Result` is not yieldable in
  `Effect.gen` in 4.1.4: it does not compile); `effect-v4`'s guidance changes upstream to match;
- zero-or-one lists (`cond ? [x] : []`) become `Arr.filter` with a
  refinement, `Arr.liftPredicate` (data-last only in 4.1.4), or a Domain
  helper `when(cond, x)` for a bare boolean;
- tag dispatch (`Schema.is(X)(v) ? … : …`) moves to `Match`;
- plain-value ternaries with no Effect type or list stay allowed.

Per release, from v0.3.1 (owner, 2026-12-08; not blocking v0.3.0): an
idiom audit as a class sweep, a parser-based pass over `src/` for house
idioms no lint enforces yet, whose findings feed new lint rules. And an
independent pass over the skills (`effect-v4`, `readable-functional-code`
and the skills that review or gate code) to strengthen the rules, their
examples and their enforcement, proposed upstream for the owner's review.

## Review convergence, researched and adopted (owner, 2026-12-09)

Superseding the plan below where they differ: research in
`docs/plans/2026-12-09-review-convergence/` and design
`docs/plans/2026-12-09-review-convergence-design.md`. Adopted: a
severity-gated exit; blocking findings must be major, proof-carrying
and in scope (the task's criteria, facts or rulings, or a regression
the slice introduced; a pre-existing defect is carried, never lost);
a scoped re-gate on the corrections' diff; a two-gate budget; small
slices flagged at task review. Order: severity exit and budget first (a
patch), then scoped and proof-carrying findings and the scoped re-gate,
then slice size with the cause tags (cause, churn and scope on every
finding).
Codex economy (owner, 2026-12-09): Codex for the task review, the first
review and the first gate; a later scoped re-gate on Claude by default.
The scoped re-gate's scope is the corrections' diff since the gate, which
`tl` cannot name today: `since-last` means since the last usable review,
and after the scheduled Claude review of a correction that diff is empty
(durable-effect, de-10, 2026-12-09). Until a since-the-gate scope exists,
the practice note says to re-gate on Claude with `--scope whole`. Task
review is in scope too (owner, 2026-12-10): de-10's task took four task
reviews, each `ChangesRequested`, the later ones mostly finding defects
in the previous round's answers. Give task review the same severity
exit and budget. `task status` should say when to stop and open the
session.
Every knob configurable and discoverable (configuration and session
flags with documented defaults; `status`, `next` and `session open` show
the policy and why a review goes to a client; roles reversible by one
setting).

## Review convergence: findings by cause, class sweeps, a stopping rule (owner, 2026-12-08)

Motivating case: dogfood-27's gates 2, 3 and 4 each found a fresh
instance of one cause (`next` re-deriving each command's phase order),
and the loop's stopping rule ("the gate comes back empty") rewarded not
looking. An LLM reviewer samples the defects it could find; fixing one
instance does not shrink the population, so a clean rerun is partly luck.
Published practice: Orthogonal Defect Classification (Chillarege et al.,
IBM, 1992) classifies by defect type so a recurring type shows as a
signal; capture-recapture over two independent inspectors (Eick et al.,
ICSE 1992) estimates the defects left from their overlap; reliability
growth reads convergence from the rate of new discoveries.

- **v0.3.2 (owner; moved from v0.3.1 on 2026-12-08):** a cause on every finding. The coordinator or the
  reviewer tags each finding with a cause; `status` groups findings by
  cause, and a cause seen in two reviews is named as a class to sweep
  rather than offered another correction.
- **v0.4 (owner):** a class-sweep review kind (a stated class, an
  exhaustive inventory as its task); a scoped final gate that is given
  the session's dispositioned causes, so an instance of a carried cause
  is recorded as such and the gate looks for new causes and regressions;
  a convergence readout in `status` (overlap of Claude's and Codex's
  findings on one tree, new causes per round); and a task-review check
  that flags a ruling no mechanism enforces by construction (R9 was one).
  Stopping rule: every finding dispositioned by cause, each cause fixed
  with its sweep done or carried with a reason.

## `next` and the commands share one phase order (owner, 2026-12-08)

Before the v0.3.0 release. Owner ruling R9 of dogfood-27 (superseding
dogfood-14's ruling 2): `next` reports what the command reports, phases
included. Dogfood-27 made `next` follow the log phase, but three gate
reviews in a row then found another place where a command stops at an
earlier check than `next` copies: gate 3's F2 (Codex editor refusals
after the log phase, fixed), and gate 4's F1 (`close --finished` stops at
`WrongState` before reading HEAD; `next` adds `HeadMoved`) and F2 (a
Codex `implement` stops at `CodexPinUnverified` before the login; `next`
adds `CodexLoginMissing`), overruled by the owner and carried here. In
each case both refuse; `next` only lists more reasons. The fix is
structural: one phase table per command that both the command's
admission and `next` read, so they cannot drift. Start the slice with a
Codex review whose task is an exhaustive inventory of every place `next`
and a command disagree on phase order (the owner, 2026-12-08: treat
findings as the input to the design, not as a gate to get past), then
design from that list.

The inventory (`research/next-phase-inventory-2026-12-08.md`) found
fourteen gaps, five of which can flip the verdict. The owner then
(2026-12-08) moved the shared phase list to the v0.4 design and kept
before v0.3.0 only the verdict-level gaps the tree can observe (the Codex
reviewer, task review, close's HEAD), as dogfood-28, with construction
and file reads joining `next`'s stated presumed set.

## From the work machine (GitHub #1 to #8, filed 2026-12-08 and 09)

Filed by the owner from the Codex-only work machine (v0.3.0 with the
0.174.0 pin patch). Not yet scheduled; the coordinator's notes on how
each relates to current work follow each entry.

- **#1 Codex model selection.** DONE in dogfood-31 (v0.3.2): `models.codex`, the (version, model) pair in `acceptedPins`, a refused model on stderr; `ModelRefused` as an outcome is a v0.4 candidate. v0.3.0 hard-codes `gpt-6.2-sol`. That
  login does not offer it: the first `task review` ended `Unclassified`.
  A local change to `gpt-6-sol` ran every role, but that profile has not
  passed containment. Asked: a configurable model checked at admission
  (an unavailable model named with the alternatives), with a new model
  needing verification, never treated as equal to the pinned one.
  *Note:* this is `acceptedPins` (dogfood-29) for the model rather than
  the version. The verified profiles pair a version with a model and
  effort, so the natural extension is accepting a (version, model)
  pair. The probe (dogfood-44, renumbered 2026-12-19) should take the model as input; #1 itself is dogfood-31 (`2026-12-09-dogfood-31-task.md`). All E1 and E2
  evidence so far, 0.174.0's included, is for `gpt-6.2-sol` only. (Historical, as of 2026-12-08. On 2026-12-09 `gpt-6-sol` passed E1 and E2 on 0.174.0, `research/live/gpt-6-sol-vetting-2026-12-09.md`, and #1 became dogfood-31.)
- **#2 Managed approval policy.** Enterprise-managed requirements
  rejected `approval_policy="never"` and Codex fell back to `OnRequest`
  with only a warning. A non-interactive step that asks for approval
  has no one to answer. Asked: detect and report the effective managed
  policy before launch; define a safe outcome when it differs (above all
  for editing steps); status distinguishes "a read-only run succeeded"
  from "the approval behavior is verified". *Note:* a containment
  assumption the probes never exercised (they ran on a personal login).
  Dogfood-40's E1 should observe the effective policy.
- **#3 Source bundles.** A task review could not read external sources
  named in the task (the brief limits reads to the worktree), and
  `--include` of nine sources (~144 KB) passed the 131,071-byte brief
  limit. The owner copied them into the worktree with digests and later
  removed them with `tl change`. Asked: a per-tranche source bundle,
  digests recorded, the same bytes available to task review and the
  session, kept out of the delivered tree.
- **#4 `.agents` is not protected.** CONFIRMED by the coordinator:
  `protectedNames` (`src/domain/protected-names.ts`) lacks `.agents`,
  though Codex loads repository skills from `.agents/skills` (editing
  design, "Provenance"). So an editing agent can write a skill the next
  Codex agent loads, which is the gap D2 exists to close. Asked: protect
  `.agents`, plus a logged owner route to install a reviewed skill
  there (or link it to `.claude/skills`), with the installed tree
  checked before close. *Note:* the protection itself is a one-name
  change with tests and docs; the owner route overlaps #6. **Owner,
  2026-12-08:** the protection is in v0.3.1 as dogfood-30
  (`2026-12-08-dogfood-30-task.md`); the owner route stays backlog with
  #6.
- **#5 `tl check` holder deaths.** Under Node 20 the holder failed to
  load `src/runtime/test-holder.ts` (`ERR_UNKNOWN_FILE_EXTENSION`).
  Under Node 26 it died about 5 s into `./build.sh` after its opening
  timestamp, recorded `NotRun(CommandLost)`, and lint was skipped.
  `./build.sh` run directly exited 0. The owner waived the gate. Asked:
  a Node-version preflight, and the holder's exit or signal and stderr
  published with `RunHolderDied`. The Node 26 death still needs
  diagnosis (`root-cause-debugging`, raw data first).
  *Update (GitHub #5 comment, 2026-12-10, ENG-440, v0.3.3, Node 26,
  `tl-tillservice`):* two more deaths, one with `--follow` and one
  without: `build` `Lost(RunHolderDied)` after about 9 s with only the
  opening timestamp in its output, lint `Skipped`, `NotRun(CommandLost)`;
  waived after a direct focused Go test and lint passed. The skill entry
  `Exited(1)` first (Python lacks PyYAML; a local dependency, separate).
  Still none of the diagnosis plan's five items
  (`2026-12-09-holder-death-diagnosis.md`, "What to collect"); the
  holder's exit and signal are still not recorded.
- **#6 Review after a logged owner change.** After a passing review the
  owner logged a change moving the nine reviewed files into the
  protected skill path, adding a Codex skill link and an `AGENTS.md`
  note, and removing the source pack. `next` refused another review
  with `NoReviewOwed`, so the installed tree was compared by hand, not
  reviewed. Asked: an optional review after a logged owner change, its
  brief holding the change and the resulting tree, with a current-tree
  check or waiver first.

- **#7 Codex reviewer checks need tool caches** (filed 2026-12-09).
  On a Go target under v0.3.0, the Codex reviewer found no code issue,
  then ran `go test` and `golangci-lint run`, which failed before running
  because the read-only review sandbox could not create their caches
  (`operation not permitted`); the review ended `Unclassified`,
  incomplete. The configured `tl check` had ended `NotRun(CommandLost)`
  (#5), so the owner waived it with the direct results, which the
  reviewer saw but could not verify. Asked: a writable cache location
  for a reviewer expected to run checks, or check results it can rely
  on; and a verification limit reported apart from code findings, with
  how the owner completes the review. *Note:* the intended route is the
  check gate (dogfood-26/27): the reviewer reads `tl check`'s recorded
  result rather than rerunning. #5's holder death removed it here, so #5
  comes first; a review that cannot verify should not read as
  `Unclassified`.
- **#8 Test runner arguments in briefs** (filed 2026-12-09). A
  `testCommands.files` pattern that matched Go import paths; the brief
  said to pass matching "files" with no example; the agent passed a
  repository-relative test path, `tl-test` refused it `no-pattern-match`
  (correctly), and the denial rule stopped verification. Asked: one
  valid argument beside each test command in the brief, and the expected
  pattern with an accepted example in the refusal; or accept
  repository-relative paths and translate them.
  *Update (GitHub #8 comment, 2026-12-10, ENG-440):* dogfood-32's
  `example` does not reach the cause. `tl-test` admits an argument only
  when it matches the pattern AND is a regular file inside the worktree
  (`src/runtime/test-paths.ts:86`): the repository-relative path
  `app/services/identity/adapters/socure_test.go` failed
  `no-pattern-match`, and the module-prefixed
  `github.com/tillfinancial/tillservice/app/...` matched but failed
  `not-regular-file`. With a pattern over import paths no argument can
  pass; a pattern over `_test.go` files would pass the file, but `go
  test` on one file omits the rest of its package. Needs a design: a
  runner that maps an admitted file to its package (for example `./dir`)
  before running, or package-directory arguments checked as directories.
  Verification was blocked; the focused test passed run directly.

## Order after v0.3.2 (owner, 2026-12-09)

Dogfood-32: #8 (a configured `example` per test command, shown in the
brief and in a `no-pattern-match` refusal; a `REFUSED` result is not a
denial) and #7's reporting half (an incomplete review's reason and next
steps printed and in `status`). Dogfood-33 (owner, later the same day): a writable temporary directory
for the Codex reviewer (Pinnule's report and #7). Owner (2026-12-09): issues
that lose work come first. Dogfood-34: an incomplete review's findings
kept for a correction (Pinnule's second ask, pulled from v0.4; design
note first). Dogfood-35 (owner, 2026-12-10): a timed-out check does not
satisfy the gate (Carried from Waxwing-10). Dogfood-36 (owner,
2026-12-10): a test file passed as its package (#8,
`2026-12-10-go-package-tests-design.md`). Dogfood-37 (owner,
2026-12-11): earlier logged changes in every later brief (Carried from
Waxwing-10, `2026-12-11-earlier-logged-changes-design.md`). Dogfood-38 (owner,
2026-12-11): durability. Dogfood-39 (owner, 2026-12-12): the gates.
Dogfood-40a and 40b: the findings file contract and `tl account`.
Dogfood-41: the loop's rules, settlement, urgency, scope and proof.
Dogfood-42: the cause on every finding.
Dogfood-43b closed Heald feedback item 5 (Codex's test rule without test commands).
Dogfood-44: `tl codex probe`
with #2. #5's code waits for the work
machine's data (`2026-12-09-holder-death-diagnosis.md`); the holder's
exit code and signal are already available (`test-group.ts:210`
discards them) and go in the log with v0.4.

Dogfood-46 follows completed, accepted back-ups in `tl account`, answering
Heald's feedback item 4 and durable-effect's de-21 report.

## The Codex reviewer cannot write a temporary file (Pinnule, 2026-12-08 and 09; with #7; dogfood-33)

Pinnule on v0.3.1 lost two of three Codex gate runs in one tranche
(session mxfeoymp-h0ul23): a test's `mkdtemp` under `os.tmpdir()` and a
zsh here-document were refused by the read-only review sandbox (EPERM),
Codex applied the stop rule, wrote `Review incomplete`, and the gate was
`Unclassified`; the first run's two valid findings were discarded, and
the owner closed the second time `--without-gate`. Details:
`~/Desktop/tarlatan-feedback/pinnule.md`, last two entries.

Coordinator's reading: the brief's rule excuses a failed temporary or
cache write only "when the command still ran and printed its result";
here the command could not run, so Codex followed the brief. Wording
alone would not fix it. The fix is a writable launch temporary directory
for the reviewer, as the Codex editor has (`TMPDIR`, `TMP`, `TEMP` and a
`write` grant on it), which the review's `--sandbox read-only` with
`--ignore-user-config` cannot express: it needs a named review profile
(the editing profile without the worktree's write), a containment change
needing a design note and an E1/E2-style probe. The same directory
serves #7's tool caches if `GOCACHE` and the like point there.

Second ask: carry an unusable gate's findings into a correction. Today
an incomplete review records no findings. With the v0.4 incomplete-review
outcome (above), the reviewer's findings could be kept and corrected.

## Carried from dogfood-32 (owner, 2026-12-09)

- Gate 2 F1 (overruled, cosmetic): the `no-pattern-match` hint joins
  patterns with ", ", which can occur inside a pattern; two different
  lists can print the same hint. Delimit each pattern unambiguously and
  add the collision as a regression case.
- Gate 2 F2 (overruled, test strength): `test-launch-example.test.ts`
  checks keys only; compare the complete fixed and kept launch documents
  against the v0.3.2 shape and values.

## An incomplete review as an outcome (owner, 2026-12-09; v0.4)

Dogfood-32 prints an incomplete review's reason and keeps `Unclassified`
(a patch keeps the log). With v0.4's format changes: a distinct outcome
that keeps the reviewer's code findings apart from the verification it
could not do (#7).

## A refused Codex model as an outcome (owner, 2026-12-09; v0.4)

Dogfood-31 reports a model the login does not offer with a printed
line and keeps the recorded outcome (a patch keeps the log format).
With v0.4's format changes: `ModelRefused { model }` as a step outcome,
from the same words (`research/live/model-refused-2026-12-09.md`).

## `tl codex probe` (owner, 2026-12-08; dogfood-44, renumbered 2026-12-09, twice 2026-12-10, twice 2026-12-11, twice 2026-12-12, 2026-12-13 and 2026-12-19)

Split out of dogfood-29 after its task review (`task-review.mxf6iqgh-8vlr3`,
`2026-12-08-dogfood-29-task-review.md`), which found the probe's design
incomplete: inputs outside the worktree (F1), E1's evidence (F3), setup
order and isolation (F4), per-run attribution and proof of each denied
operation (F5), interruption and cleanup of a detached child (F6), the
output for a run with no exit code and a failed probe's JSON (F7), the
probe rows of F9 and the process-boundary and closed-vocabulary gates
(F11). It gets a design pass, then a task. Owner rulings: the E1 and E2
probes alone are enough to accept a Codex pin (F1 to F5 superseded for
that purpose); E1's evidence source is decided in the design, from
0.170.0 and 0.174.0 captures. Fact (coordinator, 2026-12-08, two 0.170.0
rollouts): `additional_tools` lists `exec`, `wait`, `sleep` and
`send_message_to_user_async` as structured tools; `exec_command`,
`apply_patch`, `write_stdin`, `view_image` and the MCP-resource tools
appear only as `###` headings in `exec`'s description, and `apply_patch`
is listed even for the read-only review. The owner also asks whether the
probe may stop its own client's process group on interruption.

## Carried from dogfood-30 (owner, 2026-12-08)

Fix in the 0.3.1 release commit (gate 4, overruled by the owner):

- F1: `docs/how-it-works.md` (around line 185) says deleted paths are
  recorded whenever the changed paths were read; `PathsDeleted` needs
  both the tree diff and the ignored-path read to succeed
  (`src/program/attempt-end.ts:153`).
- F2: `src/format/README.md` (around lines 170 and 172) states the
  end-of-step catch without ruling 7's conditions (a Success editing
  verdict, a kept end snapshot, a readable comparison), and describes
  the Codex gap as a new parent directory; it is a nested protected name
  absent from the start tree. Use `docs/how-it-works.md`'s wording.

## Carried from dogfood-29 (owner, 2026-12-08)

- **Fix in the 0.3.1 release commit:** gate 5's F2 (`README.md` around
  line 76): the configuration example shows a `pins` object with only
  Codex; copied over a whole `pins` block it drops `pins.claude` and the
  strict decoder refuses the file. Say to update `pins.codex` in place
  and keep other client pins.
- Gate 5's F1 (overruled): the README's worked `acceptedPins` entry for
  0.174.0 is true; the gate read the session base's copy of the vetting
  record, from before E1 ran (c8644ea).
- Process: after a correction the default schedule's next review is
  Claude since-last, not the gate; the coordinator launched one believing
  it was the gate (gate "3"), and `close --finished` correctly refused
  `GateReviewOwed`. Check `next` before calling a review the gate.

## Carried from dogfood-33 (owner, 2026-12-09)

- The command set reviewers and editors need (design note first). The
  tally of 719 runs: editors' exact-command allowlist refused 1006 Bash
  calls (pipes, `grep`, `head`, redirects) and every test run; letting
  editors run targeted tests would have saved dogfood-33's check-1
  round. `codex sandbox -P <profile>` replays exec's policy for free
  checks of a profile change (pre-work D10).
- Bun's `--bun` writes its `node` shim to `/private/tmp/bun-node-*`
  regardless of `TMPDIR`; a Bun project's tests cannot run in a Codex
  review (R6 makes the reviewer report and continue).
- Interruption by a terminal signal (Ctrl-C) runs no finalizer; a signal
  bridge at the entry would need the process gate's member list.
- `status`'s `incompleteReview` still needs a decodable block, while the
  launch notice now prints for an undecodable one.
- Task review `mxgpft1i-qc64yt` F3 (a typed launch-record append failure
  apart from interruption) and F6 (ruling 8's list of surgical updates
  in full).
- `next` has no line for `session open`, so with no session open it lists only `task review` and `task ruling add` (durable-effect, 2026-12-09).
- With no session open, `next` judges `implement` and `correct` by the
  legacy policy's clients (Claude), not the configuration's `clients`
  (`providerOf`, `src/program/next-checks.ts:173`). On a Codex-only
  machine with no Claude installed it shows `PinMismatch` that
  `session open` would not raise (the owner's work machine, v0.3.3,
  2026-12-09). Judge by the policy the configuration would record, or
  leave the pin out of the verdict until a session is open.
- A live check of the scratch environment from inside a task review
  (acceptance (b) showed collection and cleanup only).

## A git-aware check tree (Waxwing, owner, 2026-12-09)

`tl check` runs on an export of the session's tree with no `.git`
(`src/program/check-run.ts:97`). Waxwing's first `tl check` (op
mxgskzvh-legfbg) failed on `git rev-parse --show-toplevel`, and its
verify also uses `git ls-files`, `git archive` and `merge-base` on older
commits. The stopgap is a hand-written setup in `waxwing.json`: `git
init`, an alternates file pointing at the target's object store, `HEAD`
set to the supervisor worktree's `HEAD`, `git read-tree HEAD`. Give the
`checks` block a configurable option that builds this itself, with the
session's base revision as `HEAD`, so a project needs no setup script
and the base cannot be read from the wrong place.

## `tl watch` (owner, 2026-12-09)

The coordinator follows a running step with `tl-watch`, a 257-line
Python script kept outside the repository (`~/.config/tarlatan/tl-watch`
on the owner's own Mac). A release clone does not install it, so the
owner's work machine has none. It reads the newest step's client stream
in the state directory and prints one line per action (`--once` for a
summary with the agent's checklist, `--story` for the agent's own
messages). Ship it as `tl watch [--once | --story]`: the state directory
from the configuration rather than a default path, the stream decoded
with the clients' own Schemas (Format), not ad hoc JSON reads, and tests
on recorded Claude and Codex streams.

## Carried from Waxwing-10 (owner, 2026-12-10)

Waxwing's notes: `~/Desktop/tarlatan-feedback/waxwing.md`, "Waxwing-10
under v0.3.3" (main 96943550). In order of weight:

- A check command that times out is recorded `Failed` and satisfies
  `CheckRequired`, though it gave no verdict (op mxgtlal8-b1cr1y, verify
  at 7,200 s with nothing failed). A timed-out check is its own outcome
  and does not satisfy the gate; a green check must mean the commands
  ran to a verdict. First in the next patch.
- Done in dogfood-37 (design `2026-12-11-earlier-logged-changes-design.md`).
  Logged changes reached only the briefs whose window holds them: the
  review brief lists changes since the last review, the correction
  brief those since the review it answers (`src/format/brief-changes.ts`).
  A coordinator change logged earlier drops out of every later brief, so
  two correctors and a reviewer listed Waxwing's AGENTS.md edit as still
  open. Every brief should list the session's logged changes, or at
  least those that answer the task's requirements.
- Done by dogfood-47 (Waxwing-10): `task review` lists
  cited paths with a protected name (AGENTS.md here) for the reviewer
  to judge whether the implementer must edit them.
- Reviewers need read-only git (`git status`, `git diff` on paths); a
  Claude reviewer was refused `git status test/fixtures`. Joins the
  editors' command set item (Carried from dogfood-33), with targeted
  `node --test` for editors.
- After a setup failure, `check` refuses `AlreadyChecked` without
  naming `check --again`.
- A revised task file loses its review: `session open` prints "no
  usable review" and should suggest `task ruling add --settles`.
- Document the file `correct --findings` takes (a Markdown file holding
  the review's findings block works).

## From the Fable drafts and audit (owner, 2026-12-11)

The owner approved, as recommended, the decisions on six read-only
drafts written that night: `research/fable-audit-2026-12-11.md`,
`2026-12-11-agent-command-set-design.md`,
`2026-12-11-shared-phase-table-design.md`,
`research/review-convergence-check-2026-12-11.md`,
`2026-12-11-mutation-testing-design.md` and
`2026-12-11-accepted-set-dossier.md`. Each draft's open questions are
answered by its own recommendation, except where that recommendation
leaves the call to the owner (where a cause lives, `HOME` for test runs,
the Stryker trial, the fifteenth gap's timing). Amended the same night
after a Fable review of this synthesis
(`2026-12-11-synthesis-review.md`, owner approved): work loss first,
then the gates, then the rest. Slices, in order:

1. Dogfood-38, durability (audit F1 and two of its suspicions):
   `synchronous=FULL`, `fullfsync` and `checkpoint_fullfsync` on every
   log and ledger writer, read back; every file flush through
   `fcntl(F_FULLFSYNC)` on macOS via `bun:ffi` (owner, 2026-12-11),
   since Bun 1.4.5's `fsyncSync` is libc `fsync` (`oven-sh/bun`
   `src/sys/lib.rs:3120`), which does not flush the drive's cache; a
   characterization test of a failed `Launched` append after the client
   started. Task `2026-12-11-dogfood-38-task.md`. Done in dogfood-38
   (0.3.9).
2. Gates: lint inline configuration (audit F3: `eslint.config.js` sets
   no `noInlineConfig`, only `eslint.limits.rules.js:164` does), with a
   must-fail fixture and the rule lifted into the skills repository;
   `bun run docs` in `check.yml` (audit F4); a fixture for the findings
   decoder taking the last `json` block (a trailing empty `[]` would
   record a pass). Dogfood-39 (owner, 2026-12-12), task
   `2026-12-12-dogfood-39-task.md`, with two additions: `@ts-expect-error`
   refused like `@ts-ignore`, and a reply with two or more `json` blocks
   malformed (superseding plan decision P8; the owner is strict on
   input). Done in dogfood-39. Then dogfood-40 (owner, 2026-12-12): the first patch of the
   adopted review convergence ("Review convergence, researched and
   adopted"), the severity-gated exit and the two-gate budget, printed
   and documented with no new event. No list since 2026-12-09 had
   carried it. Recut on 2026-12-13 after two adversarial reviews of the
   design (`2026-12-13-dogfood-40-convergence-design.md`, revision 3):
   dogfood-40a is the findings file contract
   (`2026-12-13-dogfood-40a-task.md`, done), dogfood-40b is `tl account`,
   split by the owner after its task review into 40b1, the walk
   (`2026-12-13-dogfood-40b1-task.md`), and 40b2, what justified each
   step (`2026-12-13-dogfood-40b2-task.md`), all with no log format
   change;
   the severity exit, the gate budget, settlement (with Pinnule's
   `change --settles`), urgency, scope and proof are dogfood-41, with one
   format raise. Its design note starts from the owner's framing
   (2026-12-12): the owner, supervising work too large to hold in his
   head, must be able to say why every file changed, and review loops
   whose scope grows take that away. So the note also covers a per-path
   account (for each path in the session's diff, the step that changed
   it and the task item, finding or ruling behind it) and a scope alarm
   (a correction touching a path no finding or ruling names is flagged
   in `status` before the next review). And it separates two questions
   a finding answers, which the loop conflates today. Urgency: a real
   defect such as a replay attack or unsanitized SQL must be fixed, and
   fast. Scope: it may still belong to another workstream; the loop
   should say "urgent, out of scope: open its own fix" rather than fold
   it into the slice or drop it. The opposite failure is the small
   finding argued up into a correctness claim and folded into the
   current work; it should become a tech-debt ticket or be dropped. The
   bar for blocking scales with the prior: a reviewer that screens
   every line will flag much that is not wrong (base rates), so a
   blocking claim carries proof, as the adopted rule already says.
3. `denyRead` for the six paths probe 1 already checked
   (`research/live/agent-run-tests-probe-2026-11-30.md`), for Claude and
   for Codex (`src/format/codex-editing-config.ts:132` already takes a
   `deny` entry). No launch needed.
4. Tests for tarlatan's own editors: the `testCommands` entry from the
   command-set draft, in `tarlatan.json` and `tarlatan-d33.json` (the
   owner's edit); the free Codex replay; then one owner-authorized Claude
   probe launch, since no free check exists for Claude's sandbox and
   probe 1 found `/private/tmp` not writable there (Bun's shim); then
   tarlatan's tasks drop the rule that editors run no tests. The `HOME`
   question and the 5 s default timeout are decided here.
5. The mutation and base-run harness (`bun run mutants`,
   `bun run base-run`, the assertion-kill rule from Vitest's JSON), with
   the golden generator fixed first (Carried from dogfood-37: it returns
   `rm`'s status). The Stryker trial waits for it.
6. The brief's denial wording (it is the owner's ruled wording,
   `src/format/denials.ts:64`, so the owner approves the new text), the
   probed extra `denyRead` paths, and reviewer git (`rev-parse`,
   `ls-files`, `ls-tree`), after step 4's probe.
7. Holding by content (dossier questions 2 and 3), design note first:
   a per-path comparison can under-hold a path a corrector rightly
   edited further, so the wording for a differing path is the owner's;
   decide whether the walk definition stays, and if it does add K1 as a
   fixture. Fixes K1 (`src/format/brief-changes.ts:91-107`) and K2
   (`test/features/changes-in-tree.test.ts:76-79`); amend the shared
   session record design's provenance row.
8. Dogfood-42, cause tags, in the convergence check's order; the owner
   decides whether the log field makes it a minor release.
9. The shared phase table (v0.4), seven slices, after an independent
   adversarial review of the design. Its fifteenth gap (read from code,
   not run): on a Codex `implement` or `correct` line `next` judges the
   Codex home with `nothingCreated`
   (`src/program/codex-home-judged.ts:50`) and refuses an absent
   directory the command creates (`codex-home.ts:132-145`); fix it
   sooner if a target meets it (the work machine is Codex-only).
10. Dogfood-44, `tl codex probe`; the rest of "Carried from Waxwing-10";
    the load-sensitive tests decision (both the `testCommands` entry and
    the harness inherit the 5 s default).

Practice, for the next three sessions, from dogfood-38 (convergence
check, section 3, with its guards): a finding the coordinator tags test
strength, fixture or tooling (tag and reason recorded with `ruling add`;
product when in doubt; a coverage finding with no stated wrong
implementation is product, or checked against the task's fact) owes no
gate and is settled by the coordinator's evidence: the check green, the
finding stated as a mutant run before the fix and killed at an assertion
after it, the whole mutant list rerun, and the base run (guards pass,
new tests fail at a named assertion, no file collects zero tests). A
correction whose diff is confined to `test/` and `docs/` and answers
only such findings gets no Claude since-last review once that evidence
is recorded; a correction touching `src/`, lint or CI configuration, or
`tools/` is reviewed as before. A strengthened test that fails on real
code becomes a product finding. By hand, recording each kill's
assertion, until step 5's harness. Judged on those sessions' cause
tags. After its three sessions (dogfood-38, 39 and 40a) the
owner kept it, by hand, until dogfood-41 builds the loop's rules in
(2026-12-13): it kept test-strength findings from forcing gates, and the
cause tags made 40a's carriage-return class visible; its gap is that
`tl` still demanded the reviews and gates it ruled out.

Smaller items, to check or carry:
- Audit F2: settling cancels any open grant of the project that its own
  log has no `Intended` for (`src/features/settle.ts:172`); two state
  directories with one `projectId` would cancel each other's
  reservations. No configuration does that today. Bind a project id to
  one log.
- Audit F4: `check.yml` does not run `bun run docs`, and `land.yml`
  lands on `check` alone.
- Audit suspicions: the findings decoder takes the last `json` block (a
  trailing empty `[]` would record a pass), a failed `Launched` append
  after the client started, state directories under an iCloud-synced
  Desktop, `@ts-expect-error` with a description, `fsyncSync` on macOS
  not being `F_FULLFSYNC`.
- After the `step-ended` recovery, a finished run's output exists only
  in `<raw>.streaming`.
- A first task review on a fresh target (skills repository, v0.3.7,
  2026-12-11) returned `CodexLoginMissing`, and the owner could not log
  Codex in. He then made `codex-home` and `codex/` by hand, at 0755, so
  the next task review refused `CodexHomeRefused` until both were set
  to 0700. The modes were the manual step's, not tarlatan's. Still to
  check: whether `task review` creates the home's directories at 0700
  before it returns `CodexLoginMissing`, as the README's login steps
  assume a launch has (the state directory had no `codex-home` after
  that first task review), and why the login could not run.
- Stale docs found by the skills repository's coordinator rewrite
  (2026-12-11): `docs/how-it-works.md:63` says the design allows no
  extra rounds, though `rounds grant` adds them; the header comment of
  `src/facade/cli-arguments.ts` shows only `claude` for `--implementer`
  and `--client`, though Codex edits since v0.3.0. Both fixed in 0.3.8.

## From Pinnule (2026-12-12, v0.3.8, P3-T02c)

Pinnule's log (`~/Desktop/tarlatan-feedback/pinnule.md`, last two
sections). Not yet ordered by the owner.

- A logged hand edit does not settle the finding it fixes. At rounds 5
  of 5 the owner fixed a docs-only major (review `mxkok41d-s1gmqp` F1)
  by hand with `change --by owner`; the gate review was then refused
  `WrongState` with F1 open, and the only way on was `overrule`, so the
  log records a fixed finding as overruled. Asked for: a settlement that
  names the change, such as `change --settles <op>:<F>`.
- That refusal printed about 1,800 lines of state; the blocking fact
  ("finding ... major open") was shown only by `next`. Asked for: a
  `WrongState` that names the blocking finding or step briefly.
- Still open from 2026-12-10 (checked on `v0.3.9`): the re-gate brief
  cites a stale owner check where later green checks exist;
  `session open` prints `task review: no usable review` after the
  normal fold-in of task review findings, where naming the reviewed
  digest and saying the file changed would read as intended; and
  `task review` had no `--client`, so a Codex usage limit blocked it
  (`RateLimited` with empty windows and handoff, `mxiylry6-vz0kzp`).
  Done by dogfood-42: the command accepts either client.

## Claude editors cannot delete files (Skills and dogfood-39, 2026-12-13)

Claude's editing profile allows only `git status`, `git diff`, `rg` and
the configured check commands (`src/format/claude-settings.ts:116`), so
a Claude implementer or corrector cannot delete a file, and a finding
whose fix is a deletion cannot be fixed inside the loop. In the skills
repository's lint lift (session `mxm5tswd-l2o3ez`) a corrector asked to
move a fixture left a duplicate, which the gate then flagged
(`mxm70fff-7vdw1r` F1); in dogfood-39 correction 1 left three
placeholders for the coordinator. Each time the coordinator deleted
outside a step under `tl change`, which in the skills repository needs
the owner's OK. A Codex editor can delete, and tarlatan already handles
it: `PathsDeleted`, the protected-name check, `status`, and the next
brief's "Deleted by the previous step". Candidate (coordinator's
recommendation): let the Claude editor delete inside the worktree,
reusing that handling. Others raised: deletions declared in a handoff
and applied at step end; a deletion-only coordinator change without the
owner's OK. Not yet ordered by the owner.

## Found while designing dogfood-41 (2026-12-13)

From the schedule inventory, the adversarial reviews and the executable
model (`2026-12-13-dogfood-41/`):

- **The back-up trap, today.** G1 (minor only), correction, between
  review, G2 (majors), `back-up` to G1, overrule G1's minors, close: G1
  stands again and the session closes over G2's majors. Needs the
  owner's overrule. The model also finds `review` (major), `back-up` to
  the open, `review` (pass), close, closing over a superseded major, and
  `--without-gate` closing over an undisposed major of an earlier review.
  Dogfood-41's rule set closes all three.
- `docs/how-it-works.md:71` says the back-up after a stopped review
  refunds the round; the code does not when the target is a correction.
- A change logged after the standing gate enters the closed session
  unreviewed; close lists it in `postReviewChanges`.
- Heald (2026-12-13): a cause recurring within one claim; at a cause's
  third instance, ask whether its class is bounded: bounded, sweep it in
  one round (dogfood-40a's carriage returns); unbounded, narrow the claim
  (heald's no-D5 claim against same-realm JavaScript tampering).
- Claude editors cannot delete files: dogfood-40b1's implementer left 13
  scratch stubs for the coordinator, the third instance.
- Deferred from dogfood-40b2 (owner, 2026-12-14; its task review F3):
  `tl account` attributing work present at open to the earlier session
  that made it (design revision 3, "What justified each step"). Until
  then those paths read "prior work" with no source.

## From heald T02a (2026-12-14)

Session `mxmptpdd-43mzc2`, 6 correction rounds, landed `1cd7a40`:

- A `tl change --by coordinator` fixed the awaited review's only open
  finding, and `review` stayed refused `WrongState` until the finding
  was overruled "fixed by coordinator change". Dogfood-41a's
  `change --settles` is the honest record; evidence for it.
- Every review after the first found a new way past hand-written
  Markdown and Lean scanning; per-case fixes never converged. What
  converged: a fail-closed ruling on the subset the input actually uses,
  and the real parser instead of a word list. For the coordinating
  guide: when a gate keeps finding variants in one parsing domain, scope
  the input by such a ruling or use the real parser before granting
  rounds (compare heald's third-instance class question above).
- Done by dogfood-47 (Heald feedback item 6): the implementer's
  sandbox denies edits to `AGENTS.md`, so a task asking for one cannot
  be done in session (the coordinator makes it at landing). The
  coordinating guide says to arrange protected edits outside the
  session, and `task review` lists cited paths with a protected name
  for the reviewer to judge whether the implementer must edit them.
- Claude since-last reviewers could run no command ("don't ask" mode)
  and judged by reading; the owner's check, recorded as a ruling before
  each review, covered it.
- A corrector did not show its new fixture failing on the old code; the
  coordinator ran the mutant. A brief line asking correctors to show each
  new fixture kills its mutant would save the step.

Heald T02d (`mxnl5rbt-2oheh5`, landed) and T02c (`mxnplp3c-5wgtsy`), on
v0.3.9, 2026-12-14:

- The Codex whole-tree gate kept finding real cases after clean Claude
  since-last reviews, each time with rounds spent, so the owner granted
  six rounds in a day (dogfood-40b2 the same: three gates with majors
  after clean Claude reviews). Asks: the gate client's whole review
  after each correction, or every other one, while rounds remain; a
  per-target or per-kind minor grant limit. Input to dogfood-41.
- Mutants: the editing profile allows only the check commands, so agents
  cannot make an isolated copy; the coordinator ran 93 mutants by hand.
  Asks: a profile-sanctioned scratch directory, or a `tl mutant` step
  that runs a named patch on a copy and records the verdict.
- The reviewer cannot remove its scratch copy under `~/.tarlatan/scratch`
  and tells the coordinator to; its brief should say tarlatan cleans it.
- `task review --waive` is a usage error while `implement`, `review` and
  `correct` need `--waive`; accept it or name it in the error.
- `session open`'s "task review: no usable review" reads as a warning
  after an answered review; show the count of task rulings settling it.
- A Claude reviewer rated a library claim made from memory major; it was
  false. A major resting on an unverified library claim should be probed
  or marked unverified and downgraded.

## Carried from dogfood-40a (owner, 2026-12-13)

- The re-gate's F1 (overruled): a whitespace-only findings file whose
  carriage return follows line 1 is refused as blank at line 1, not at
  the carriage return's line (`src/features/findings-file-judged.ts`).
  The file is refused either way.
- Test strength, noted by the verifier: the refusals through `correct`
  share one test case (`test/program/findings-contract-refusals.test.ts`),
  so a base run stops at the first; mutants m06 (the first of several
  matching headings), m07 (the kept file as a stopped review's
  authority) and m10 (the waiver kept armed) each have one killing test.
- For dogfood-41: one cause, carriage returns, came back in three
  reviews (review 1's interpretation, the gate's F1, review 3); sweeping
  the class on the third (refuse any carriage return) ended it, and the
  re-gate found only a diagnostic's line. The minor exit, applied by
  hand, closed the session.

## Carried from dogfood-39 (owner, 2026-12-13)

- The gate's F2 (overruled, R5): the json-block scanner
  (`src/format/findings-block.ts`) copies the growing list of bodies at
  each closing fence, quadratic in block count; real, without practical
  cost (replies hold one to three blocks). Keep a count and the one
  candidate body.
- To item 5 (R9): the 0.3.6 golden's substitution applied in its
  generation mode is not covered by the normal suite (survivor m16b),
  and `generateCommand` in `test/program/window-briefs-golden.ts` does
  not copy the new `window-briefs-one-block.ts`, so regenerating as
  documented fails until it does (with the fifth file the golden
  regenerates byte-identical).
- For dogfood-41: a correction the owner exempted from a gate, settled
  by the coordinator's evidence, still needed a Claude review before its
  finding counted as closed, and close still said `GateReviewOwed`.
  Evidence from the skills repository's semver-gate session
  (`mxkqmh2h-vqtfgb`, tl 0.3.9): 5 corrections and 11 reviews, every
  finding after the first review minor, each a narrower test gap than the
  last, ended by the owner's overrule.

## Carried from dogfood-38 (owner, 2026-12-12)

- Third gate's F2 (overruled, test strength): the publish failure cases
  in `test/runtime/full-flush.test.ts` stop at the temporary file's
  flush. Add a case where the file's flush succeeds and the directory's
  fallback `fsync` fails, asserting `StateFileFailed` and no
  `SessionOpened`; a mutant that ignores `flushDirectoryWith`'s failure
  in `src/runtime/state-file-publish.ts` survives the current cases.
- Open question: which primitive Apple's SQLite (3.51.0, loaded by Bun
  on macOS) issues per WAL commit with `fullfsync=ON`. A commit costs
  about 0.25 ms against about 3 ms for a direct `F_FULLFSYNC`, which
  suggests something lighter, such as `F_BARRIERFSYNC`. Settling it
  needs `fs_usage` or `dtruss` as root. The docs call it unverified.

## Carried from dogfood-37 (owner, 2026-12-11)

- Second gate's F1 (overruled, test tooling): the documented command
  that regenerates `test/fixtures/briefs/v036-window-briefs.json`
  (`generateCommand` in `test/program/window-briefs-golden.ts`) returns
  the status of its final `rm`, not Vitest's, so a failed run can leave
  a mix of fresh and stale entries. Generate into a fresh file, keep
  Vitest's exit status through the cleanup, and replace the golden only
  on success.
- Mutant 3 (a change on a line a back-up discarded) has one killer, the
  Features back-up case; no Program test covers a back-up.
- The implementer's brief still lists no logged change (design
  non-goal).

## A property test near the default timeout (dogfood-35, 2026-12-10)

`test/features/session-line.test.ts`, "matches the model's parents,
position, ...", takes about 4 s alone and runs under vitest's default
5,000 ms limit. At a load average of 160 to 190 (several sessions at
once) it timed out in the owner's check of dogfood-35's slice. Paired
runs, slice against `v0.3.4`: 7.9/3.9/3.9/4.5 s against
4.7/3.8/3.5/4.0 s, and the base took 6.0 s once, so the slice did not
cause it. Owner decision needed: a stated timeout for this test (with
the reason), fewer runs per property, or a faster model; raising a limit
is the owner's call. The same load also took
`test/features/check-gate-next-actual.test.ts` and
`check-gate-next.test.ts` past their own 60 s limit
(`repositoryHarnessMillis`) in dogfood-35's mutation runs, unmutated
baseline included; each passed when rerun alone.
On 2026-12-11 dogfood-36's final check failed twice on timeouts (104,
then 156 tests) at a load average of 137 to 152, with the Mac sleeping
mid-run; the slice landed on CI's suite.

## Left scratch directories (owner, 2026-12-09, dogfood-33)

From dogfood-33 on, a launch interrupted, or failing after its client
starts and before its exit is observed, leaves its temporary directory
under the scratch root and names it on stderr, because the detached
client may still be using it. Nothing removes those directories later.
Candidate: a sweep (at `session open`, `next` or a settle) that removes
a scratch directory once the process group recorded for its op is known
to have ended, with the editor's identity checks.

## Carried from dogfood-28 (owner, 2026-12-08)

- Second gate's F2 (overruled, test strength): no parity case for a task
  file with an earlier task review.
- Correction 3's stated gap: `next-reviewer-home-deferred` tests
  `judgedLinesOf` directly, so an eager judgment in `next.ts` wrapped in
  a thunk would pass; the judgment is pure and changes no verdict. With
  the shared phase list (v0.4).
- Fourth gate's F1 and F2 (doc wording), overruled by the owner and fixed
  in the 0.3.1 release commit.

## Carried from dogfood-27 (owner, 2026-12-08)

- Second gate (mxeyxbs6-gide3w), overruled as test-strength gaps (R7,
  R8): F3, the release tests build their format-4 and format-5 logs with
  the current writer, not fixtures captured from the historical
  writers; F4, the output read-error case relies on mode 000, which a
  root runner can read (inject `PathUnreadable` instead).
- First gate's F1 fixed only for check outputs: the findings copy
  (`findings-file.ts`) and change patches still read state files with
  the blocking `readIfPresent`; move them to `readRegularFile`.
- `stateWithRereadChecks` is now unused outside its own file and test,
  since status adopts through `judgedLogRead` and the fresh read in
  `status-log-reads.ts`.
- The switch from `check.sh` to `tl check` (dogfood-27 ruling 11, Steps 5
  and 6) is not done: the `checks` block and its dry run need the
  owner's OK to edit `~/.config/tarlatan/tarlatan.json`.
- The local `bun` is 1.3.6, which crashes Vitest workers with EXC_GUARD
  (the defect behind the 1.4.5 pin); the coordinator ran the check with a
  checksum-verified 1.4.5. Upgrading the global `bun` restores `check.sh`.

## A step's progress at a glance (owner, 2026-12-07)

Built in dogfood-26 (the progress checklist in the implement and
correct briefs).

Following a step with `tl-watch` meant inferring the stage from single
tool calls. The pinned client (2.1.331) gives the implementer no
checklist tool (its tools are `Bash`, `Edit`, `NotebookEdit`, `Read`,
`ToolSearch` and `Write`), but it already narrates: 37 short messages in
dogfood-25's first 45 minutes. The owner's `tl-watch` (outside
tarlatan) now prints those messages with the actions grouped under them,
has a `--story` view of the messages alone, and keeps the latest
checklist a message holds (two or more `- [ ]` / `- [x]` lines),
which `--once` prints. It also renders a Codex `todo_list` item, though
no recorded Codex review stream holds one. Candidate (dogfood-26, which
touches the briefs): the implement and correct briefs ask the agent to
post a numbered checklist from the task's Steps and Tests table at the
start and to re-post it with items ticked at each milestone; later,
`status` and `--follow` show the latest checklist from the stream.

## A Codex usage-limit stop recorded as Unclassified (found 2026-12-06)

Built in dogfood-25 (ruling 11; task reviews too, ruling 15); the way on
is the existing `back-up`, and `retry` is unchanged.

Dogfood-23's review 6 stopped when Codex's plan hit its usage limit
(`turn.failed` with "You've hit your usage limit ... try again at Dec
10th"). Tarlatan recorded `Unclassified`, not `RateLimited`, so `retry`
refused it (`WrongState`) and the coordinator backed up to the
correction instead. Candidate (v0.3.0, small): classify Codex's
usage-limit `turn.failed` and `error` events as `RateLimited`, with a
fixture from this run's raw stream
(`mxc0adk1-twcx0j.mxc8owch-fbvd4f.raw.jsonl`).

## Using Codex selectively (owner, 2026-12-06; ahead of slices E to G)

The owner moved to the $200 Claude plan and the $20 Codex plan, so
Codex is the scarce client and Claude's recorded dollars are nominal
(API-equivalent; the limit is the usage windows). The owner approved
designing this before the shared session record's slices E to G. In
dogfood-22, reviews 5 to 7 each found one more layer of stale docs, and
reviews 2 to 4 were mostly mechanical; each Codex review read 1.0 to
2.2M input tokens, mostly cached.

| Item | What | Size |
|---|---|---|
| Doc sweep before review | A cheap Claude (Sonnet) pass that lists every doc sentence the diff made false, or a deterministic check of known-version mentions, command lists and state names against the code; no tarlatan change for the first form | S |
| Reviewer per round | `review --client claude` with a read-only Claude reviewer profile: Codex for the task review and the final gate review, a fresh Claude Opus reviewer for the rounds between | M |
| Scoped re-reviews | Rounds after the first get the diff since the last review and the findings to verify, not the whole tree; reasoning effort per role (high for task and gate reviews, lower for scoped re-reviews) | M |
| Check triage | A Claude step that turns the owner's check failures into findings for a correction, with no review round | S |
| Codex window pacing | Quota holds paced by Codex's usage window, so a usage-limit stop becomes a planned wait | S |
| Evidence | Findings by round, severity and reviewer over dogfood-19 to -22, from the step-cost records, to measure how many Codex rounds were mechanical | S |

## Outward tools in the editing profile (found 2026-12-06)

Slice 0's probe of the Claude reviewer
(`research/live/claude-reviewer-probe-2026-12-06.md`) found that the
pinned client (2.1.331) gives an agent tools that act outside the
worktree or the session: `RemoteTrigger`, `CronCreate`,
`PushNotification`, `SendMessage`, `Workflow`, `EnterWorktree`, `Task`
and others. The reviewer profile denies them by name; the editing
profile does not. Whether `dontAsk` already refuses each one was not
tested (a test would create a real trigger). Candidate: deny them in
the editing profile too, with a test of the rendered settings; small,
and a fit for client selection's slice 1 or 2 if the owner agrees.

## Staging and releases (owner, 2026-11-24)

Three streams share the owner's attention and the usage windows:
tarlatan's own cycles, and Waxwing and durable-effect as targets.

- Targets run a tagged release, never the checkout, and upgrade only
  between sessions, with no session open.
- Frictions found on a target go to its feedback log
  (`~/Desktop/tarlatan-feedback/`) and into this roadmap in batches.
  Tarlatan changes through its own dogfood cycles.
- At most two live cycles at once. A step whose result depends on
  timing (a performance run, a growth proof) needs the machine to
  itself: on 2026-11-24 Waxwing's `partialfirst-growth` proof measured
  2.995 against 3 while another session's checker held load1 near 40.
  Sequence those by hand until tarlatan can express it.
- Count frictions per target cycle as new or repeated. When a couple of
  cycles bring mostly repeats, build instead of gathering.

| Stage | Tarlatan | Targets |
|---|---|---|
| 0 | The waxwing-1 record; this plan | Waxwing-1 finished; durable-effect onboarded, its first tranche; all on v0.1.0 |
| 1 (v0.1.1) | The ledger version check first (rulings in the assisted-cycle plan, "Waxwing-1 and the stage-1 rulings"), then quiet stdout and the pin naming the binary | Waxwing's next task and durable-effect's second tranche on v0.1.0; upgrade at a session boundary |
| 2 (v0.2.0) | One design note for retry and back-up, task review with structured rulings, and the owner override, which all change the session state machine; then three or four cycles | Continue on v0.1.x and log friction against the design |
| 3 | Pacing: the clock and the readings wired into admission | Three streams make waivers the main toil |

### Versioning

Tarlatan follows semantic versioning, 0.x for now. Its compatibility
surface is the CLI (commands, flags, exit codes and printed JSON), the
configuration schema, and what it writes to disk (the project log, the
shared ledger, the target binding and the state files). Briefs and the
published profile are not a compatibility surface, but changes to them
go in the changelog.

- A patch release reads and writes the same on-disk formats and makes
  no incompatible change to the CLI or configuration, so a target may
  take it between sessions.
- A minor release may change formats or commands, with a migration or
  an explicit refusal: a release refuses a log or ledger written by a
  newer one and never misreads it. The ledger version check makes this
  enforced rather than conventional.
- 1.0 follows when the formats and the session model have held across
  several cycles on both targets.

Each release bumps `package.json`, adds a `CHANGELOG.md` entry (formats,
CLI, configuration, behaviour), is tagged on `main` after Linux CI
passes, and gets a release worktree at `~/Desktop/tarlatan-release/<tag>`.
Tags are pushed only with the owner's leave.


## Parallel tranches on one target (owner, via heald, 2026-12-14)

The owner wants independent tranches on one target to run at the same
time, eventually. Today a target has one state directory, one supervisor
worktree and one project lock held for every launch. Heald's T02c (Lean
in `proofs/`) and T02d (a TypeScript cross-check) share only
`docs/backlog.md`, yet ran one after the other; there, the shared
3-minute `bun run proofs` rebuild would contend anyway. Asked for:

1. More than one open session per target, each in its own worktree,
   sharing the log and lock only while writing.
2. A declared file scope per task; overlapping sessions refused or
   flagged.
3. Landing the second session: rebase onto the first's landed commit,
   then the check again before landing.
4. Resource-heavy check steps declared, run one at a time across
   sessions while agent work runs in parallel.

## The running release, read-only (issue #9; owner, 2026-12-14)

Approved plan: `tl --version` (no config, no session) and the same
identity as a field of `tl status`. The identity is the package version
plus a git read of the directory tl's own source runs from, never the
target: a clean checkout on the release tag reports the release
(`0.3.11`); otherwise `<version>+dev.<short commit>`, with `.dirty` for
a changed tree; with no git, `<version> (unverified)`. No event, no
format change. Tests: tagged clean, a commit past the tag, dirty, no
git, each distinct. After dogfood-40b2, its own small slice or with the
0.3.12 release. Then the skills repository's `tl-coordinator` preflight
can compare it with the release its guidance names.

## Carried from dogfood-40b2 (owner's round rule, 2026-12-14)

- Re-gate `mxnw35x3-77oa45` F2 (minor): a recorded path holding U+2028
  or U+2029 is reported as an edited `File:` line; the pattern's dot
  stops at the separator (`src/format/findings-copy-sections.ts:30`).
- Re-gate F3 (minor, test strength): the production fs guard records an
  `openSync` path only after the open succeeds, so a caught failed open
  of a forbidden path leaves no trace
  (`test/program/production-account-fs.test.ts:83`).
- Review `mxnw1a07-dy6sw9` F1 (minor): `--to`'s `<rev>` placeholder in
  the usage text and comments; carried into the issue-9 task.
- Re-gate `mxnx51fi-ue99gl` F1 (major, overruled by the owner: exit 3
  already covers it): the reverse finding index reads every
  `ChangeRecorded`, a rejected duplicate's included; build both
  directions of attribution from the accepted records only
  (`src/features/account-justified.ts`).
- Re-gate `mxnx51fi-ue99gl` F2 (minor): a reviewer summary starting
  `File: ` is read as an owner's edit
  (`src/format/findings-copy-sections.ts`).
- Re-gate `mxnx51fi-ue99gl` F3 (minor, test strength): the fs guard wraps
  synchronous reads only (`test/program/production-account-fs.test.ts`).

## Codex profile substituted under managed requirements (issue #2; owner, 2026-12-14)

On the owner's work machine (tarlatan v0.3.11, `codex-cli 0.174.0`),
enterprise-managed Codex requirements rejected the configured
`permission_profile` (`tl`) and fell back to `:workspace`, and rejected
`approval_policy=never`, falling back to `OnRequest`. tl launched the
editor anyway, under a profile it never verified. The editor's
`git stash apply` was denied, its escalation failed ("approval request
failed"), it stopped without changing anything, and tl recorded
`Success`; only the handoff showed nothing was done. No sign of it on
the home machine (no fallback notice in 2026-12-14's raw logs, though
the notice may go to stderr, which the raw log may not keep).

Wanted, failing closed (owner's strict-input rule): detect the effective
managed requirements before a Codex launch where Codex allows it, refuse
with a named reason when the profile or approval policy tl needs is
rejected, and show the effective values in `tl status`; during a launch,
treat a fallback notice or a failed approval request as a recorded
outcome, never `Success`, keeping the client's raw text. Priority: before
the next Codex editing run on the work machine and before dogfood-41.
Until then, on the work machine read every Codex editing step's handoff
before trusting its `Success`, and prefer Claude editing steps there.

## Measuring clients by role and task kind (owner, 2026-12-14)

Part of ordinary design and implementation, not a separate program. The
open question: how Codex and Claude compare as implementer, corrector
and reviewer, by task kind (parsing and input boundaries, domain logic,
IO and sandbox, docs, proofs). Today's evidence (heald's T02c and T02d,
dogfood-40b2: the Codex gate finds what clean Claude reviews missed) is
confounded: client, scope (whole against since-last) and position in
the loop changed together.

Measures, mostly in the logs already: cost per launch; rounds, grants,
gates and owner decisions per session; per finding, answered, overruled
as wrong, or missed by one review and found by a later one; mutant kill
rate; defects found after landing.

1. Mine the existing logs across targets into one table per launch
   (client, role, scope, task kind, cost, outcomes), extending
   `~/Desktop/tarlatan-runs/dogfood-41/extract.py`. Observational only.
2. Paired reviewer trials: at a gate, the other client reviews the same
   tree with the same scope, recorded but non-binding (a small tl
   feature: a shadow review the schedule ignores).
3. Seeded defects: mutants with known status put back into a landed
   tree, reviewed by each client and scope; recall against ground truth.
4. Implementer A/B, sparingly: one small task per kind, implemented by
   each client in scratch state, reviewed identically.

Other targets' coordinators collaborate for range (owner, 2026-12-14):
each labels its sessions' task kinds and reports client, role and scope
outcomes. Small samples: paired designs and descriptive counts with
intervals. Issue 9's session (Codex implements, Claude reviews) is the
first deliberate data point.

First backfill (skills, 2026-12-14): maintenance session
`mxmo59r1-cm7wct`, 11 reviews labeled, in the skills repository's
`AUDIT.local.md` ("Tranche 5: maintenance", "Measurement record"). A
counterpoint: correction 3's ARG_MAX fail-open was seen and missed by a
Claude since-last review and by a Codex whole-tree gate, and found only
by the next Codex gate. Roles were not varied.

Repeatability (owner, 2026-12-14: results will shift as models change):
every launch's row carries its model, effort and client version, so
results split by model as well as client. The seeded-defect corpus is
the repeatable instrument: frozen trees at commits, their planted
mutants, the expected findings and the brief, versioned and rerun on
each new model. Its cases grow from real escapes (a defect one review
missed and a later one found) once their fixes land. The mined table
cites the raw logs, rollouts and handoffs it came from. Order: labels
now; the issue-9 pilot; the role-variation note; the corpus once the
data shows patterns.

Safeguards (owner, 2026-12-14). The coordinator is a Claude model
judging Claude against another client: a structural conflict of
interest, and self-preference in model judges is documented, so the
design does not rest on its judgment.

1. Pre-registration: metrics, task-kind labels, corpus selection rules
   and the analysis are fixed and owner-approved before data comes in.
2. Mechanical scoring wherever possible: seeded-defect recall by a
   script against the planted mutants.
3. Every judgment call (same defect, overruled as wrong) recorded per
   finding with its evidence, checkable.
4. Codex reviews the analysis and the corpus selection; every number
   cites its source for the owner's spot checks.

Adversarial collaboration for the design ("each side appoints an
expert"; owner, 2026-12-14):

- Claude and Codex each write a pre-registration independently, neither
  seeing the other's: metrics, labels, designs, corpus rules, analysis,
  and what result would change their view.
- They exchange, each critiques the other's in writing, then they draft
  a joint protocol; every point they cannot agree on is listed with
  both positions.
- The third party decides the disagreements: the owner, or an arbiter
  both sides name in their pre-registrations (another provider's model,
  or a named human) with the owner's OK.
- Mechanics: the coordinator drives Codex through `codex exec` with its
  own scratch `CODEX_HOME`, never tarlatan's state (direct runs there
  plant skills and tl refuses), on read-only inputs; every round's text
  is kept verbatim. The joint protocol is committed beside the plan and
  is what step 1's table and the corpus follow.

Deferred, for much later (owner, 2026-12-14): if tarlatan becomes a
popular project, reconsider external human review: an outside verifier
for contested findings and an outside arbiter for design disputes, as
Codex's pre-registration proposed. Today the owner is the only human and
the budget is the two subscriptions, so the protocol relies on a
scripted evidence ledger and the owner's spot checks instead
(`docs/plans/2026-12-14-measurement/`).

The protocol was negotiated and signed by both models and approved by
the owner (2026-12-14): `docs/plans/2026-12-14-measurement/protocol.md`,
with every round's text beside it. It supersedes the four steps above
where they differ.

## Smaller models by role, within each vendor (owner, 2026-12-14; later)

Follow-up to the measurement protocol: whether a smaller or cheaper
model, or a lower reasoning effort, does as well in some roles (the
reviews between rounds, test-only or docs-only corrections, the
mechanical part of a correction) as the default does, per vendor.
Model tier becomes one more factor, measured the same way: the frozen
seeded panel first (cheap, repeatable), then randomized live
assignments. Needs per-role model configuration in tl, with each
model's editing and review profiles verified (issue #1, Codex model
selection; Claude launches today always pass `--model
claude-opus-5-5`, and no unintended model may run). After the first
measurement wave, so the default-model baseline exists first.

## Carried from issue 9 (owner's round rule, 2026-12-14)

- Re-gate `mxo6wffr-yqijxu` F1 (minor, test strength):
  `test/facade/version-no-reads.test.ts` replaces module exports only,
  so a configuration read through `production-target.ts`'s internal
  calls is caught only because the configuration path is missing. Spy
  at the file-read level, or run with a readable configuration.

Heald's extra rounds, T02d, T02c and T02e (heald, 2026-12-15, on
v0.3.9; per-review data in `~/Desktop/projects/heald-checks/review-log.md`):
all eight owner-approved rounds followed a Codex whole-tree gate after a
clean Claude since-last review. The commonest class was fail-open input
handling (hand-written rules over Lean, JSON, UTF-8, Markdown), which
converged only after a structural ruling (Lean's own parser, one strict
Effect Schema over the parse output). Asks: gate-client whole reviews
while rounds remain; the structural ruling earlier; a per-target setting
for how many minor rounds the coordinator may grant (heald's two ran out
in every session).

Heald T02e, later rounds (heald, 2026-12-15): five owner-approved
extra rounds in T02e (ten across T02c/d/e), each after a Codex
whole-tree gate that followed a clean Claude since-last review. The
structural ruling about Lean's parse output took three rounds to reach
its final form: a strict Schema (round 7) still allowed an untagged
union; tagged variants (round 8) still allowed duplicate JSON keys and
spans outside the source. The ruling that held names every layer of an
external input at once (raw text, shape, and meaning against the input
it describes) behind one entry point both readers call. Ask: when a
task ruling settles input handling, write it at that level the first
time.

## An editor that stops early is recorded as successful (answered by dogfood-45)

Heald's P-a0b session on v0.3.12 (feedback item 3, operation
`mxqzy1m7-bky5pm`) recorded an implement as `Success` even though its
handoff reported stopping when `bun run proofs` failed before the identity
fixtures. Dogfood-45 implements the owner's choice of marker, shared with
the reviewer's scanner. A clean editor with `Work incomplete: <reason>`
in its final handoff becomes unusable, subject to the protected-path check
and the client's own verdict. See the dogfood-45 task's rulings.

## Asks from heald's P-a0 session (heald, 2026-12-16, on v0.3.12)

Session `mxqm3bmf-m94e96` (a check of Lean proofs and its TypeScript
counterpart) used both corrections, then needed a third round that the
owner approved. Outside tl, heald's coordinator ran 46 mutants, with none
surviving. The coordinator then tried the next task's first step in a
clone and found four defects, two of them in the checking tool itself.
The implementer, two Codex reviews, a Claude review, the full check and
the mutants had not found those defects. The task existed so that a
later task could add a second module, and no one had tried adding one:
the unit tests used an invented module that never went through the
Lean stage. Asks:

1. For a task that prepares for a later one, the task file includes an
   acceptance check that the coordinator writes before the session
   opens: do the later task's first step in a clone.
2. A way for the coordinator to enter its own findings for the next
   correction. Today tl runs `correct` only after a reviewer has asked
   for changes, so heald recorded the defects as a ruling and paid for
   a review to repeat them as findings.
3. Rulings that only record a passing check, or a settled task point,
   should not count toward the limit on rulings. Most of P-a0's rulings
   were of that kind, so the session hit the limit early.

The mutant runs and the trial of the next step ran outside tl, so tl's
events do not record them. The measurement study takes per-session costs
from those events, so its cost for this session is too low (feedback
log: `~/Desktop/tarlatan-feedback/heald.md`).

## Carried from dogfood-50 (owner, 2026-12-23)

1. Review 3 F2 (minor, overruled and carried, R9):
   `test/runtime/git-temporary-directory-real.test.ts` splits git's
   environment on newlines, so it misreads an absolute `TMPDIR` that
   contains one. Git gets the full value. Read the variable with a
   delimiter no path can hold. Done by dogfood-51: that file and four
   others print the environment with `env -0` and split it on NUL.
2. The briefs should say that tests an editor cannot run are reported as
   not run and do not make the work incomplete. Codex wrote `Work
   incomplete:` for that reason alone, and the attempt, whose edits were
   complete, became unusable. It cost one more correction launch. Done
   by dogfood-51: the editing briefs say so; the marker is judged as
   before.
