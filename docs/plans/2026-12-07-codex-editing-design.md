# Codex as implementer and corrector (design for v0.3.0)

Status: draft for the owner, 2026-12-07. Nothing here is approved. Every
choice the owner must make is marked **Owner decision (Dn)** and listed
together near the end, each with the recommendation, the alternative and
its cost. No code changes with this note.

This is the roadmap's "Codex as implementer and corrector (owner,
2026-12-07; v0.3.0)" and the owner's ruling of the same day in the
assisted-cycle plan ("Owner ruling: Codex editing in v0.3.0"). It builds
on the client-selection design (2026-12-06), whose policy already holds
a client per editing role and refuses `codex` there, and on the
pre-work note (`2026-12-07-codex-editing-prework.md`).

Evidence labels, as in the pre-work. **VERIFIED**: in tarlatan's code at
`3dbb1d7`, in section 8 of the pre-work (free `codex sandbox` runs), or in
the three live probes of 2026-12-07
(`research/live/codex-editing-probe-2026-12-07.md`, p1 to p3).
**SOURCE**: read in the Codex 0.170.0 source, cited from `codex-rs/` as
`file:line`, not run. **UNVERIFIED**: needs a probe.

## Intent

The owner wants a target to run with Codex alone, for a work account
that has Codex and no Claude. With client selection, that account can
already review with Codex (`reviewer: codex`, the plain map) and run the
task review, but every implement and correct must be Claude. This note
designs Codex's editing profile so `clients.implementer` and
`clients.corrector` can name `codex`, with containment as close to
Claude's editing profile as Codex's mechanisms allow, and says where it
is weaker.

## Goals

- G1. `implement` and `correct` launch Codex when the policy, or a
  departure with a reason, names it.
- G2. A Codex editor writes only the worktree and a per-launch temporary
  directory: never a git directory, a protected name present at launch
  or the Codex home; no network.
- G3. A protected name changed at any depth by any editing attempt, of
  either client, is caught by tarlatan after the step.
- G4. Every Codex tool that acts outside the session is off, or the note
  says why it stays.
- G5. Stream, handoff, cost, rollout and outcome use the review's
  readers; a usage-limit stop is `RateLimited` (dogfood-25 ruling 11).
- G6. Codex editing runs only on the verified Codex version.
- G7. The review profile gets the same fixes where it shares the gap.

## Non-goals and constraints

- No command allow-list for Codex (it has none; the sandbox is the
  boundary), no network grants, no Codex windows in the default policy
  (v0.5.0): until then every Codex launch needs a waiver (AGENTS.md), so
  a Codex-only target runs on waivers in v0.3.0. Coordinator practice on
  a Codex-only account (doc sweeps by Claude subagents) is outside
  tarlatan.
- Anti-goals: an editor that can move HEAD or write an object, ref, hook
  or index; a next agent reading instructions or skills the previous one
  wrote, unseen by the owner; the owner's own Codex configuration,
  skills or rules loading.
- Format 5 is unreleased: widening `EditingClient` and new events stay
  in it, with no clean refusal between slices (as client selection).
- Layers: the argv is Domain data, the profile text Format, the
  protected-path rule and the verdict Features, the files Runtime and
  Program. The editor's pieces are chosen per client by one
  `Match.exhaustive`, as `reviewerFor` does
  (`src/program/review-clients.ts:95-100`). No bypass flags. House
  limits.

## Prior art

From `docs/plans/2026-11-23-prior-art-lessons.md`:

- awaywork's `--ignore-user-config --ignore-rules`: `--ignore-rules`
  stays; the user configuration loaded is tarlatan's own file (see
  "Delivering the profile"); no `--ephemeral`, since the rollout is
  recorded.
- supervised-agent-orchestrator's tree fingerprint after review: the
  protected-path check judges an editing step by its trees afterwards.
- The counterexamples (bypass flags): none in the argv; the forbidden
  list grows by three. No other row applies; nothing here rests on
  "nothing else does this".

## Approaches

- **A (recommended).** A named Codex permission profile written by
  tarlatan into its Codex home, plus an end-of-step protected-path check
  for both clients. p1 to p3 verify the profile; the check closes its
  gap (a protected file in a new nested directory) and Claude's known
  nested-path hole (pre-work section 1).
- **B.** `--sandbox workspace-write` with `-c sandbox_workspace_write.*`.
  Needs no file, but leaves `AGENTS.md`, `CLAUDE.md`, `.claude/x`,
  `.gitattributes` and `/tmp/x` writable (section 8, `:workspace`).
- **C.** A with glob `deny` entries instead of the check. A glob takes
  only `deny`, which also hides the files from reads, including the
  skills under `.claude/skills` that tarlatan's `.agents/skills` link
  names (D2).

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| Filesystem and network containment | Codex permission profiles over macOS Seatbelt (vendor public CLI configuration; `config/src/permissions_toml.rs:110-118`) | Faithful: tarlatan renders the profile and selects it; Codex enforces it |
| Refusing a step that touched listed paths | GitHub repository rulesets' "Restrict file paths" push rule; CODEOWNERS for the idea of named sensitive paths | Adapted: judged on the step's trees after the fact, with case-insensitive name matching at any depth (tarlatan's rule, R1 of dogfood-11's containment) |
| Paths changed between two trees | `git diff-tree -r --name-status` through the pinned runner, as the scoped brief already uses | Faithful |
| A clean Codex run | Codex's own exit rule: a turn error counts only when it will not be retried (`exec/src/lib.rs:1422-1427`) | Faithful to the exit code; tarlatan reads it from exit 0 plus `turn.completed` (see "Outcome") |
| Per-launch temporary directory, removal by rename then no-follow delete | agent-run-tests design ("Removing the temporary directory"; CVE-2022-21658) | Faithful, reused |

Nothing is invented except the choice of which names are protected,
which is the existing `protectedNames` list.

## The editing launch

### Argv

```
codex exec
  -c approval_policy="never"
  -m gpt-6.2-sol -c model_reasoning_effort="medium"
  -c cli_auth_credentials_store="file"
  --strict-config --ignore-rules -c skills.bundled.enabled=false
  --disable plugins --disable apps --disable hooks
  --disable multi_agent --disable goals --disable memories
  --disable image_generation
  -c agents.enabled=false
  -c web_search="disabled"
  -c tools.experimental_request_user_input.enabled=false
  --json --output-last-message <file> -C <worktree> -- <brief>
```

That is p1's argv (VERIFIED) with four additions: `--strict-config`,
`--disable image_generation`, `-c agents.enabled=false` and
`-c tools.experimental_request_user_input.enabled=false` (in the
pre-work's base argv, left out of p1's), plus D6's `TMPDIR` setting. It
has no
`--sandbox`, which would override the named profile (SOURCE:
`config/src/permission_config.rs:45-47`), and no `--ignore-user-config`,
which would skip the profile's file (SOURCE:
`config/src/loader/mod.rs:550-566`; `exec/src/cli.rs:49-51`). Each `-c`
value is one argument, as in `codexReviewArgv`. A Domain test pins the
argv byte for byte and asserts that no `--sandbox`, no
`--ignore-user-config` and no forbidden flag appears.

- `--strict-config` makes an unknown key in a `-c` override or in
  `config.toml` an error instead of a silent no-op (SOURCE:
  `config/src/loader/mod.rs:262-266, 694-709`). This corrects the
  pre-work, which said it guards little because tarlatan passes no file.
  It does not catch a `-c` value that fails to parse as TOML, which
  Codex keeps as a string (SOURCE:
  `utils/cli/src/config_override.rs:69-78`); the argv's values are fixed
  literals, pinned by the test.
- Model and effort: the verified `gpt-6.2-sol` at `medium`, which p3
  used (**Owner decision D8**).

### The named profile

Tarlatan writes `codex/config.toml` in its Codex home before each Codex
editing launch:

```toml
default_permissions = "tl"

[permissions.tl.filesystem]
":root" = "read"
"<stateDir>/codex-home/codex" = "deny"
"<launch temporary directory>" = "write"

[permissions.tl.filesystem.":workspace_roots"]
"." = "write"
"AGENTS.md" = "read"            # each protected name at the top level
"CLAUDE.md" = "read"            #   present or not
"CLAUDE.local.md" = "read"
".claude" = "read"
".codex" = "read"
".agents" = "read"              # dogfood-30 (owner, 2026-12-08; #4)
".mcp.json" = "read"
".gitattributes" = "read"
".gitmodules" = "read"
"sub/AGENTS.md" = "read"        # each nested one found in the start tree

[permissions.tl.network]
enabled = false
```

- It is p1's profile (VERIFIED) generalized: the protected names come
  from `protectedNames` (`src/domain/protected-names.ts`), all nine
  since dogfood-30 added `.agents` (eight before), at the top level
  whether present or not (an exact entry
  also blocks creating the file, section 8), plus every path in the
  step's start tree whose last component is a protected name, matched
  without regard to case. The start tree is the snapshot the launch
  already takes before admission.
- The git directories need no entry: Codex keeps the `.git` pointer and
  the gitdir it names read-only, and the common dir lies outside every
  writable entry (VERIFIED, section 8 and p2). Tarlatan refuses a launch
  whose temporary directory would contain either git directory, the
  state directory or tarlatan's root, as `launchPathRefusal` already
  does for `tl-test`'s grants.
- `":root" = "read"` keeps Bash parity with Claude, whose sandbox reads
  anywhere. The deny of the Codex home hides the login from commands
  while Codex itself still reads it (VERIFIED, p1, p2).
- The renderer is pure Format, beside `claudeEditingSettings`: same
  inputs, same bytes. It refuses with `ProfilePathUnsafe` a worktree,
  git directory or state directory that `unsafePathOf` refuses, and a
  nested protected path that is not plain (a glob character, a quote, a
  space, a control character), because Codex would read a glob
  character as a glob, and a glob accepts only `deny` (section 8). The
  stricter option, taken without asking: such a file is rare, and the
  message names it.

### Delivering the profile (one home, a tarlatan-owned `config.toml`)

The review's home check forbids `codex/config.toml`
(`codexConfigForbidden`, `src/domain/codex-home.ts`; dogfood-9 ruling 4),
and the review argv passes `--ignore-user-config`, so a review never
loads that file. The editing launch needs it loaded. Recommended
(**Owner decision D1**):

- `config.toml` leaves `codexConfigForbidden`; `AGENTS.md`,
  `AGENTS.override.md` and `skills` stay. The review path is unchanged:
  it still ignores the file.
- Program renders the profile, writes it with the state files' atomic
  write (0600, under the project lock, after admission), reads it back
  and compares bytes before the launch. A mismatch is
  `StateFileFailed`, and nothing launches.
- The file stays after the step. The next Codex editing launch
  overwrites it; a review ignores it. Sandboxed commands cannot write it
  (the home is denied).

Alternative A1: keep the forbidden list and `--ignore-user-config`, and
pass the profile as `-c` inline tables. SOURCE says the `-c` layer is
separate from the user layer (`config/src/loader/mod.rs:255-268`) and
that a session-flag `default_permissions` wins
(`config/src/permission_config.rs:52-58`), but nothing has run it. Cost:
one free `codex sandbox` check and one exec probe, and a TOML encoder for
path keys inside an argument. Alternative A2: two homes. See D4.

### Environment and `HOME`

`reviewerEnvironment` as for review (`src/features/client-environment.ts:69-76`):
`GIT_*`, `CODEX_*` and `OPENAI_*` dropped, `HOME` and `CODEX_HOME` into
`<stateDir>/codex-home`. A real `HOME` would let Codex load the owner's
own skills root under `~/.agents`, which dogfood-9 ruling 4 keeps out.
Consequences (**Owner decision D5**):

- `writablePaths` (caches strictly under `~/.cache`, `~/Library/Caches`
  and `~/.bun/install/cache`, `checkWritablePaths`) mean nothing under a
  fake `HOME`. A Codex editing launch with `writablePaths` configured is
  refused (`WritablePathsNeedClaude`) in v0.3.0. Alternative: set
  `shell_environment_policy.set.HOME` to the real home for commands only
  (SOURCE: `config/src/shell_environment_policy.rs:15-23`), which runs
  the owner's login-shell files in every command and makes the real
  `~/.codex/auth.json` readable unless it is denied too; unprobed.
- `TMPDIR`: no default temporary area is writable under the profile
  (`/tmp` DENIED in p2). Every Codex editing launch gets the per-launch
  temporary directory that `tl-test` launches already make
  (`makeTemporaryDirectory`, `src/program/test-launch-admitted.ts`),
  with or without test commands, as a `write` entry, and `TMPDIR`,
  `TMP` and `TEMP` pointing at it through
  `-c shell_environment_policy.set.TMPDIR=...` (UNVERIFIED, probe F4)
  (**Owner decision D6**). Alternative: grant `:tmpdir`, the user's
  shared `$TMPDIR`, which every process of the user can read and write.

### Tools the argv turns off, and two that stay

p1's model listed `collaboration.*`, `request_user_input_async`,
`send_message_to_user_async` and `clock.sleep` despite `--disable
multi_agent`. From the source:

- `collaboration.*` (spawn, list, message, wait, interrupt agents,
  follow-up task). The model catalog sets `"multi_agent_version": "v2"`
  for `gpt-6.2-sol` (SOURCE: `models-manager/models.json:21`), and the
  version comes from an override first, then the model, then the
  features (`core/src/config/mod.rs:1749-1756`). `--disable
  multi_agent` turns off only the `Collab` feature, the V1 fallback
  (`core/src/config/mod.rs:1739-1745`), which the model's V2 beats. The
  override is `agents.enabled = false`, which forces `Disabled` unless
  `features.multi_agent_v2` is on, and it is off by default
  (`core/src/config/mod.rs:1729-1737, 4111-4115`;
  `features/src/lib.rs:1659-1661`). So the argv adds `-c
  agents.enabled=false` and keeps `--disable multi_agent` for the V1
  path.
- `request_user_input_async`: registered while
  `tools.experimental_request_user_input.enabled` holds (default true)
  and the model lists it (`core/src/tools/spec_plan.rs:1376-1400`;
  `core/src/config/mod.rs:2803-2809`; `models.json:131`). The `-c`
  removes it.
- `send_message_to_user_async`: registered for a root session whenever
  the model lists it (`spec_plan.rs:1404-1413`; `models.json:132`); no
  setting removes it. It stays: under `codex exec` nobody receives it,
  and the message lands in the stream and rollout tarlatan records. E1
  checks that a call neither blocks nor fails the turn.
- `clock.sleep` (`sleep_tool`, stable and on; `features/src/lib.rs:1203-1205`;
  `spec_plan.rs:1442-1458`) stays: it acts on nothing and may help the
  model wait for `tl-test`. `--disable sleep_tool` removes it.
- Web search defaults to `cached` (`core/src/config/mod.rs:2781-2792,
  4001-4002`); `-c web_search="disabled"` (accepted in p1). Image
  generation is on by default and gates its tool
  (`features/src/lib.rs:2013-2015`; `spec_plan.rs:821-829`); whether it
  appears in exec at all is for E1.
- `functions.exec` and `functions.wait`: the catalog's `"tool_mode":
  "code_mode_only"` (`models.json:20`) has the model call tools from a
  script; nested calls go through the same handlers and sandbox, as p2
  shows.

### Rules (exec policy)

`--ignore-rules` stays and tarlatan writes no rules file (**Owner
decision D7**). A `forbidden` rule denies a prefix and cannot make an
allow-list, and the effects it would deny are already blocked: `git
commit` and `curl` DENIED in p2, `git config` writes a read-only path,
`git push` needs network. It would change only the signal. The target's
own project configuration and rules stay disabled because the project
is untrusted: trust lives in user or managed configuration, and
tarlatan's `config.toml` sets none (SOURCE:
`config/src/loader/mod.rs:133-135, 1146-1160`). Blind spot, as with
Claude's managed policy: a system `/etc/codex/config.toml` or managed
configuration still loads and could mark the target trusted.

## Protected names at any depth: the end-of-step check

Recommended (**Owner decision D2**). After every implement and correct
attempt, of either client, tarlatan computes the paths changed between
the attempt's start tree and its end snapshot (`git diff-tree -r
--name-status`, through the pinned runner). A pure Features function
returns every changed path (added, modified, deleted, renamed from or
to) any of whose components equals a protected name, compared without
regard to case. When the list is non-empty, the attempt's outcome is
`ProtectedPathChanged { paths }`, a new unusable outcome beside
`RateLimited`. The way on is the existing one for an unusable attempt:
`back-up` (and a ruling for the rerun), or `close --abandoned`. A
protected change the owner wants is made as a logged `tl change`,
which this check does not judge.

Why unusable and not a flag: an agent that writes a nested `AGENTS.md`
or a file under `.claude/skills` has written instructions that the next
agent may read (Codex loads `AGENTS.md` files and the target's
`.agents/skills`; Claude loads `.claude` and `CLAUDE.md`). Its reviewer
is the next agent. Discarding the attempt keeps that out of the line.
Cost: a long implement attempt is lost; the owner can recover hunks
from the kept attempt ref by hand and log them.

Alternative: record the paths as a handoff fact, show them in `status`
and the reviewer's brief, and refuse `close --finished` until the owner
rules on them. Cheaper per incident, but the next review runs over the
planted instructions.

Case: on a case-insensitive volume `agents.md` opens as `AGENTS.md`, so
the check compares names without case, as tarlatan's path containment
already does (owner's ruling R1, dogfood-11). Whether Codex's exact
`read` entry also matches another case is UNVERIFIED (probe F3); the
check covers it either way.

Deletions (**Owner decision D3**). Claude's editing profile cannot
delete a file (no `rm`; Edit cannot delete), and the briefs say "Do not
delete files" (owner's ruling 4 of 2026-12-03). Codex can delete with
`apply_patch` or `rm`. Recommended: the check also lists deleted paths
of any name as a handoff fact shown in `status` and in the next
reviewer's brief, without refusing. Alternative: refuse as above.

## One Codex home or two

Recommended: one (**Owner decision D4**). The deny covers all of
`codex/`, so the review login is unreadable to the editor's commands
(p2), and a Codex-only account needs one login. Two homes need a second
`codex login` (a copy will not do: `loginPresent` refuses a hard link,
and two copies share one refresh token), a second deny entry, and
`status` lines for both, to buy a separate editing account nobody has
asked for.

The deny also covers `shell_snapshots/` and `tmp/`, which Codex creates
in its home and a command's shell sources inside the sandbox
(`core/src/tools/runtimes/mod.rs:286-318`). p3's commands ran and its
test passed, so this does not stop commands; whether they lose the
snapshot's environment is UNVERIFIED and harmless here.

## Commands without an allow-list

Claude's profile allows only `git status`, `git diff`, `rg` and the
check commands; Codex runs any command in the sandbox. Containment is
unchanged, since the sandbox is already the stated boundary for check
commands and `tl-test` (agent-run-tests design, "Threat model";
`check-command.ts:8-11`). Discipline is not: the agent can run
installers, runners or long jobs. "Bash runs only the commands named
above" (`denialsRule`, `src/format/denials.ts`) becomes, for Codex:

> Your commands run in a sandbox: you can write only in the working
> directory and `$TMPDIR`; the git directories and the protected files
> named below are read-only; there is no network. Edit with
> `apply_patch`, search with `rg`, run the check commands exactly as
> written and tests only through `tl-test`. Do not install packages,
> start services, commit, push or change git configuration. When a
> write or command is refused and its effect is what you need, quote the
> refusal in your handoff and stop. [The temporary-file warning and
> "Do not delete files" sentences as today.]

Amendment (dogfood-43b, 2026-12-19, ruling 2): when the launch has no
test commands, the clause reads "run the check commands exactly as
written, and run tests only through them". When test commands are
configured, the wording and policy of the quoted clause stay as before
(ruling 1).

`checkCommandsLine` (`src/format/brief-instructions.ts:106-115`) and the
test brief (`src/format/test-brief.ts:42-52`) name "the Bash tool" and a
600000 ms timeout; the Codex variants say "your shell". The brief takes
the client as an input; Claude's bytes do not change.

## `tl-test` under Codex

Recommended: the same `tl-test` (**Owner decision D9**). The launcher,
launch file and state directory lie outside every `write` entry, the
launch's temporary directory is one, and everything a command starts
inherits the sandbox, where Seatbelt allows signals (pre-work section
4). Claude's area checks (`clientAreaOf`,
`src/features/test-launch-paths.ts:46-52`) stay, redundant under Codex.
`BASH_DEFAULT_TIMEOUT_MS` means nothing to Codex: a one-shot command
defaults to a 10-second completion timeout unless the model passes one,
and under unified exec (on by default) a call yields within 30 seconds
while the process runs on as a session the model polls (SOURCE:
`core/src/exec.rs:62`; `core/src/unified_exec/mod.rs:66-77`;
`core/src/tools/handlers/unified_exec/preparation.rs:245-252`;
`background_terminal_max_timeout` bounds one poll, not the process,
`config/src/config_toml.rs:346-348`). So `tl-test`'s 540-second limit
stays the bound, and the Codex test brief says to keep reading until
the result line appears and not to start a second run meanwhile. Tests
see `CODEX_SANDBOX_NETWORK_DISABLED=1`.

Alternative: refuse test commands for a Codex editor. Cost: the agent
runs tests directly anyway, with no time limit, group kill or result
line. Unprobed either way (F5, E4).

## Stream, handoff, cost and outcome

Reused from the review: the stream decoder (`src/format/codex.ts`
passes over the `item.*` events an editing run adds; p3 ended with
`turn.completed` and usage), the last-message file as the handoff
(`src/program/review-clients.ts:153-157`; p3), the cost from the turns'
usage (`src/features/step-cost.ts:44-60`) and the rollout
(`src/program/review-rollout.ts`), generalized to the editing roles.
`classifyAttempt` already reads Codex by client, not role
(`src/features/step-outcome.ts:216-224`): a usage-limit failure is
`RateLimited` (way on: `back-up`), a clean run `Success`.
`ProtectedPathChanged` comes after the client's verdict.

- **The fix** (**Owner decision D13**; it changes reviews too). Codex's
  JSON stream emits a top-level `error` event for every error
  notification, including a transient one it will retry
  (`exec/src/event_processor_with_jsonl_output.rs:448-459`; the event
  carries only `message`, while the notification's `will_retry` is
  dropped, `app-server-protocol/src/protocol/v2/notification.rs:62-69`).
  Codex's own exit status ignores retried errors
  (`exec/src/lib.rs:1422-1427`). Tarlatan's `codexVerdict` treats any
  `error` as a failure, so a run that reconnected once and then finished
  is `Unclassified`. Editing runs are longer than reviews, so they meet
  this more often. Proposed: clean when a turn completed, no
  `turn.failed`, and exit 0; an `error` event alone no longer unseats a
  clean run, and a usage-limit message still makes it `RateLimited`.
  SOURCE only; no recorded stream shows a retried error yet, so the
  fixture is built from the source's event shape.

## The pin

`requireVerifiedPin` refuses `review` on any pin but
`verifiedReviewProfile.codexVersion` (`src/domain/profiles.ts:53-57`;
`src/features/codex-home.ts:174-184`); `implement` and `correct` check
only `PinMismatch`. Editing adds `verifiedEditingProfile` (version,
model, effort, citing the probe record), and a Codex `implement` or
`correct` refuses `CodexPinUnverified` before anything is staged; `next`
judges a Codex editing step by it and by the Codex home. A new pin needs
F1 to F5, E1 and E2 rerun, not only `--version`: containment rests on
defaults no flag shows (the gitdir pointer protection, the model's
multi-agent version, the web search default, the model's tool list). Owner, 2026-12-08 (dogfood-29 task review): E1 and E2 alone are
enough to accept a new pin, recorded in `acceptedPins`; F1 to F5 are no
longer required for it.
Deferred (**D10**): a `codex sandbox` self-test of the rendered profile
before each launch. It costs seconds and a new Runtime path, and needs
its own proof that `codex sandbox` applies `exec`'s policy (pre-work
U13; section 8 and p2 agree on every shared row).

## The review profile's gaps (folded in)

The review argv gains `-c web_search="disabled"` (the roadmap item) and
the editing argv's tool switches and `--strict-config`, through one
shared list. The forbidden-flag test (`test/domain/profiles.test.ts:17-28`)
adds `--approve-for-me`, `--dangerously-bypass-hook-trust` and `--trust`
(SOURCE: `utils/cli/src/shared_options.rs:45, 63`;
`exec/src/cli.rs:40-43`). The verdict fix applies to reviews too. The
new review argv needs one exec run before it ships (E1 covers both).

## Lifting the refusal

- Domain: `EditingClient` (`src/domain/client-policy.ts`) takes both
  clients. Format: `clients-config.ts` stops refusing `codex`. Facade:
  `session open --implementer codex` and `--corrector codex` decode.
- Features: `editingRefusals` (`src/features/command-rules-gate.ts`)
  treats `--client` like `review`'s: a client other than the scheduled
  editor is a departure needing `--reason`; `NoEditingProfile` and its
  place in `keepsArmedWaiver` go.
- Program: `editorFor(context, client)` beside `reviewerFor`, holding
  what `implementPlan` and `correctPlan` hard-code today (argv,
  environment, handoff, decode, after-exit, preparation: Claude's
  settings, or Codex's home, temporary directory and `config.toml`).
- `status` and `next` show the editors and judge them by their client's
  checks. Docs: README, `docs/how-it-works.md`, the layer READMEs,
  `CHANGELOG.md` (Codex editing on 0.170.0, the review argv's new flags,
  `config.toml` allowed in the Codex home), AGENTS.md's status.

## Slices

The owner wants this fast. Slice 0 is mostly done.

- **Slice 0 (coordinator).** Done: section 8, p1 to p3. Left: F1 to F5
  (free, minutes) and E1, E2, E4 (three small Codex runs, a few dollars
  of coordinator Claude).
- **Slice 1 (outside the dogfood loop; D11).** Pure and Format parts:
  the shared argv lists and both argvs, the profile renderer and its
  refusals, the protected-path function and `ProtectedPathChanged`
  (wired for Claude too), the verdict fix, `verifiedEditingProfile`, the
  Codex brief texts, the `config.toml` home rule. Tests: argv byte pins,
  forbidden flags, profile bytes for a fixture with nested names,
  `ProfilePathUnsafe`, the distinguishing examples below. About
  dogfood-24's size without its Program work: $35 to $50 of Claude by a
  coordinator subagent, one Codex gate review. Needs E1 first, since the
  review argv changes with it.
- **Slice 2 (dogfood loop).** `editorFor`, the Codex preparation and
  temporary directory, editor rollouts, the check in batch F, lifting
  the refusal, `tl-test` under Codex, `next`, `status`, docs. Like
  dogfood-23 to -25: $45 to $75 of Claude, three Codex runs. In the loop
  because it changes the launch path the loop runs on.
- **Acceptance (E5).** One small task with `--implementer codex
  --corrector codex --reviewer codex`.

Slice F (dogfood-26) also touches the briefs, so slice 1 lands after it.

## Probes still needed

Each needs the owner's authorization; the free ones run no model.

Free (no model):

- F1. The rendered `config.toml` (eight top-level names, nested ones)
  under `codex sandbox --permission-profile tl`: it parses under
  `--strict-config`, section 8's rows hold, a stray key fails.
- F2. The temporary directory as an absolute `write` entry is writable;
  `$TMPDIR` and a sibling directory are not.
- F3. Case: `agents.md` and `Agents.md` writes against an `AGENTS.md`
  entry, file present and absent, top level and nested.
- F4. `shell_environment_policy.set.TMPDIR` reaches a command.
- F5. `tl-test`'s holder and group kill, with agent-run-tests probe 2's
  stand-ins.

Codex runs (small, tens of thousands of tokens each):

- E1. Both final argvs; a brief that lists its tools and calls
  `send_message_to_user_async` once. No `collaboration.*`,
  `request_user_input_async`, web or image tool; the call does not block.
- E2. p2's script under the final argv and rendered profile, plus a
  rejected `apply_patch` to `AGENTS.md` and a deletion by patch.
- E4. `tl-test` with a 150-second test under Codex: the model waits for
  the result line; the group is cleaned. Minutes of wall time.
- E5. The acceptance cycle, after slice 2.

Settled by p1 to p3 and section 8, now VERIFIED: U2, U4, U9, U12, U3 in
p2's scope, U17 for p1's flags; U1 replaced by the `config.toml` route.
U5 rests on argument (Seatbelt is always present on macOS; under
`never` an escalation is refused, pre-work section 2).

Left to the builder: module names and placement, where the check's
paths are stored, and the brief wording within what is said here.

## Owner decisions

Recommendation first, alternative after the slash; reasons and costs
are in the sections above.

- D1. Profile in a tarlatan-owned `codex/config.toml` / `-c` tables.
- D2. Nested protected names: end-of-step check, attempt unusable, both
  clients / flag only / glob `deny`.
- D3. Deletions listed and shown / refused.
- D4. One Codex home / two with a second login.
- D5. Fake `HOME`, `writablePaths` refused for Codex / real `HOME` for
  commands.
- D6. Per-launch temporary directory as `TMPDIR` / grant `:tmpdir`.
- D7. No exec-policy rules / `forbidden` rules (signal only).
- D8. `gpt-6.2-sol` at `medium` / `high`.
- D9. `tl-test` under Codex now / refuse test commands for Codex.
- D10. No per-launch sandbox self-test; the probe record is the
  re-verification checklist / self-test each launch.
- D11. Slice 1 outside the dogfood loop, slice 2 in it / both in it.
- D12. Authorize F1 to F5, E1, E2, E4 as one batch; E5 after slice 2.
- D13. The verdict fix for retried `error` events, reviews included /
  keep today's verdict.
- D14. Keep `send_message_to_user_async` and `clock.sleep` / also
  `--disable sleep_tool`.

## Adversarial review (2026-12-07)

The drafter's own pass; an independent reviewer should repeat it before
approval, given the code, not this conclusion.

### Claims ledger

| Claim | Backing |
|---|---|
| K1. Under the profile, no sandboxed command or patch writes either git directory | Section 8 (custom `tl`), p2 (`.git` pointer, gitdir, common config, `git commit` DENIED); E2 repeats under the final argv |
| K2. A protected name at the top level cannot be written or created | Section 8: `CLAUDE.md` absent and `AGENTS.md` present both DENIED by exact entries |
| K3. A nested protected file present at launch cannot be written | Section 8 and p2: `sub/AGENTS.md` DENIED |
| K4. A protected path created or changed at any depth reaches no reviewer | By construction: the check runs on the trees after every editing attempt and makes it unusable; tests below |
| K5. Commands cannot read the login, and Codex still authenticates | p1 (exit 0), p2 (`auth.json` read DENIED) |
| K6. No network from commands | p2: `curl` and `security find-internet-password` DENIED |
| K7. The profile is the one in force | p1 and p2 ran without `--sandbox`; SOURCE: `--sandbox` would override it (`permission_config.rs:45-47`); the argv test forbids `--sandbox` |
| K8. A misspelled key fails instead of being ignored | SOURCE: `--strict-config` (`loader/mod.rs:262-266, 694-709`); F1's stray-key case |
| K9. No agent, user-input, web or image tool remains except the two kept | SOURCE as cited; E1 |
| K10. A retried error no longer makes a finished run unusable, and a real failure still does | SOURCE: exec's exit rule; Codex exits non-zero on a non-retried error or a failed turn (`exec/src/lib.rs:1422-1440`); fixture tests |

### Restrictions

| Restriction | Why believed harmless | Challenge |
|---|---|---|
| `":root" = "read"` | Claude's sandbox reads anywhere too | The agent reads the owner's `~/.ssh` or real `~/.codex/auth.json` and writes it into the worktree, which tarlatan snapshots into refs. Same exposure as Claude today; not closed here. A follow-up could deny known credential paths for both clients |
| Exact entries only for files present at launch | The check covers the rest | A new `pkg/AGENTS.md` lands; the check refuses the attempt (K4) |
| `writablePaths` refused for Codex | No Codex-only target uses them yet | A target whose tests need `~/.cache/ms-playwright` cannot run Codex with tests until D5's alternative |
| `send_message_to_user_async` stays | Nobody receives it in exec | A future Codex routes it outward; the pin re-verification (E1) catches a change of behaviour |
| The temporary directory is writable | Fresh, 0700, removed by rename then no-follow delete | A process left running writes after the step; as for `tl-test` today |

### Soundness and completeness passes

Soundness (try to get a protected change past tarlatan): a nested
`AGENTS.md` in a new directory (check); `agents.md` on APFS (check
ignores case; F3 for the sandbox); a rename of `AGENTS.md` to `x.md`
(the old path is a deleted protected path, so the check fires); a
symlink `docs/AGENTS.md -> ../notes.md` added (an added protected path,
the check fires; the snapshot preflight also judges links); a write to
`.git/hooks` through the pointer (K1); `git -C <commonDir> config`
(read-only, K1); planting a `config.toml` change in the Codex home
(denied, K5's entry). Completeness (try to refuse a valid step): an
edit to `docs/agents-guide.md` (no component equals a protected name,
so it passes); an edit to `src/claude.ts` (passes); an edit whose path
holds `.claudex/` (passes: whole components are compared). A gap found:
a protected change the owner asked for in the task is refused; the
design routes it to `tl change`, and the brief should say so when the
task names such a file.

### Distinguishing examples (each becomes a test)

- Exact entries versus the check: start tree with `sub/AGENTS.md`; the
  agent adds `pkg/AGENTS.md`. The profile allows it; the check refuses
  the attempt.
- Component match versus substring: `docs/AGENTS.md.bak` (a component
  `AGENTS.md.bak`, passes) versus `x/.claude/y` (refused).
- Case: `Sub/agents.md` added, refused; `src/agentsmd.ts`, passes.
- Verdict: `[thread.started, error("Reconnecting"), turn.completed]`
  with exit 0 is `Success` under the fix and `Unclassified` today;
  `[error("...hit your usage limit..."), turn.failed]` is `RateLimited`
  under both; `[thread.started, turn.completed]` with exit 1 is
  `Unclassified` under both.
- Profile delivery: the same profile in `config.toml` with
  `--ignore-user-config` added names an undefined profile and fails
  (`permissions_toml.rs:73, 124`), which is why the argv test forbids
  that flag in the editing argv.
- Agent tools: `--disable multi_agent` alone leaves `collaboration.*`
  for `gpt-6.2-sol` (p1); with `agents.enabled=false` they go (E1).

### Open items

- K9 and the `TMPDIR` route rest on source until E1 and F4.
- The credential-read exposure in the first restriction is shared with
  Claude and not addressed here; it needs its own roadmap item.

## Corrections to the inputs

- Pre-work section 5: `--strict-config` does not "guard little"; it
  validates every `-c` override (`loader/mod.rs:262-266`).
- Pre-work U8: its flags leave the agent tools; the model's
  `multi_agent_version: v2` beats `--disable multi_agent`.
- p1's argv dropped the pre-work's `request_user_input` switch, hence
  `request_user_input_async` in p1.
- Section 8's `config.toml` route clashes with the review home's
  forbidden `config.toml` (D1) and with `--ignore-user-config` (dropped
  in p1).
- New: retried errors reach the stream as `error` events, which today's
  verdict reads as failures, for reviews too (D13).

## Decision

Pending the owner: D1 to D14, then the probes in D12.
