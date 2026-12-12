# The command set for editors and reviewers

Design note, 2026-12-11. Status: draft for the owner; nothing here is
built or approved. It answers the roadmap's command-set item ("Carried
from dogfood-33", with "Carried from Waxwing-10"). Paths are relative to
the repository; `file:line` references were read on 2026-12-11 at
`5f679af`. Claims marked UNVERIFIED were not observed.

## Intent

Editors lose calls to Bash denials and cannot run the tests they write,
so test bugs surface in the coordinator's check and cost a round. The
owner wants a stated command set per role and client, the reason for
each refusal, and a gate for each allowance. Containment must not
widen without one.

## What the profiles do today

Claude editor (`src/format/claude-settings.ts`):

- `dontAsk` mode (`:222`). Allow rules: Read and Edit in the worktree,
  `git status`, `git diff` and `rg`, bare and with arguments (`:116`,
  `:224-229`), each configured check command as one exact rule
  (`src/format/claude-settings-rules.ts:42`), and, with test commands,
  `<stateDir>/tl-test.sh` with arguments
  (`src/format/claude-test-settings.ts:150`).
- Deny rules: the git directory, the protected names at any depth
  (`claude-settings-rules.ts:26-29`), `git commit`, `git push`,
  `git config`, `curl` (`:15-20`), the web tools and eighteen outward
  tools (`claude-settings.ts:90-109`, `:230-237`).
- Sandbox: on, no unsandboxed commands, no network (`:192-204`).
  `denyWrite` lists the git directories and the protected names at the
  worktree's top level only (`:197-202`). There is no `denyRead`.
- Argv: `--permission-mode dontAsk`, `--setting-sources project,local`,
  `--strict-mcp-config` (`src/domain/profiles.ts:155-163`).

Claude reviewer (`src/format/claude-review-settings.ts`): allows
`git diff`, `git log`, `git show`, `git diff-tree`, `git status`, `ls`,
`cat`, `rg`, `wc`, `head`, bare and with arguments (`:30-41`); denies
Edit, Write, NotebookEdit and the web tools (`:44-50`); the sandbox
also denies writes to the worktree (`:88-96`).

Codex has no command allow list. The argv passes `--ignore-rules`
(`src/domain/codex-flags.ts:37-48`), so exec-policy rules are not
loaded, and `approval_policy="never"` (`:23-26`). The boundary is the
permission profile: for editors `:root` read, the Codex home denied,
the launch's temporary directory and the worktree writable, protected
names read-only, no network (`src/format/codex-editing-config.ts:130-140`);
for reviewers the same without the worktree's write
(`src/format/codex-review-permissions.ts:114-123`). The Codex editor's
brief asks for the check commands as written and tests only through
`tl-test` (`src/format/denials.ts:105-115`); that is a convention, not
an enforced list.

`tl-test` is the one enforced way an editor runs a test. It checks the
command name and the file arguments against the configured patterns,
then each file in the worktree, and runs the command in a process group
under a holder with a time limit (`src/program/test-run.ts:86-155`,
`src/program/test-run-start.ts:79-102`). A configured `command` is an
argv of plain words; `git`, `curl` and `env` are refused
(`src/format/test-command-words.ts:16-21`); the limit is 1 to 540
seconds (`src/domain/test-runs.ts:78`).

## Premises checked

Three premises of the roadmap items did not hold as written.

**"The allowlist refused pipes, `grep`, `head`."** I parsed the 488
Claude raw streams with Bash calls in the four state directories
(15,474 calls, 1,194 denied; the tally of 2026-12-09 counted 1,012) and
sorted each call by shell shape with a text heuristic. The script was
not saved; the counts are mine and approximate.

| Shape of the call | Denied | Allowed |
|---|---|---|
| Uses `$VAR`, `$?` or `${...}` (any other feature too) | 469 | 5 |
| Here-document, without `$` | 141 | 22 |
| Command substitution, loop or file redirect only | 109 | 490 |
| Plain sequence (`;`, `&&`) | 225 | 6,016 |
| Plain pipe | 171 | 4,657 |
| Plain single command | 79 | 3,090 |

In plain calls `grep` ran 5,894 times and was in 224 denied calls;
`head` 5,797 and 178; `bun run check` in a plain pipe or sequence ran
1,192 times and was denied 15 times, but with `$`, a redirect or a
here-document it was denied 120 times of 125. So the pinned client
already runs pipes and sequences of read-only programs that no allow
rule of ours names (the open item "Read-only Bash in the editing
profile"). Which programs, and whether paths outside the worktree are
refused, is UNVERIFIED; one denied call read
`~/Desktop/tarlatan-state` with `ls` and `grep`. Of the 475 plain
denied calls, about 380 name a program outside that set: `node` 37,
`bun --bun vitest` 18, `rm` 13, `cp` 11, `timeout`, `awk`, `xargs`,
`bun run prose`, `bunx tsc`, `git grep`. About 95 hold only read-only
programs and I could not say why they were denied. Redirects are
mixed: 60 calls whose only feature was a redirect were denied and 373
ran, and my heuristic cannot tell a write to a file from the rest.

**"A Claude reviewer was refused `git status test/fixtures`."** The
review profile has allowed `git status` with arguments since v0.3.0
(`claude-review-settings.ts:30-41`; commit `47f7485`). In Waxwing-10's
streams (`~/Desktop/waxwing-state/mxgrglb0-s6fa72.*`) the denied
reviewer calls were compounds: `git diff A B -- test/ | head -400; git
rev-parse HEAD; git write-tree`, and `sed -n ...; rg -U '...'`. No
bare `git status <path>` was denied there. The gap is `git rev-parse`
and the shapes, not the named git set.

**"Editors could never run tests."** True for tarlatan, by
configuration: the owner's `~/.config/tarlatan/tarlatan.json` has
`checkCommands` (`bun run docs`, `bun run check`) and no `testCommands`
key, so no launcher rule is rendered. Pinnule's editors ran
`npm run test` 1,272 times (tally, section 6).

## Goals and non-goals

- Goal: editors run named test files in every target that configures
  them, tarlatan first.
- Goal: the briefs tell each role which shapes the client refuses, so a
  denial is not discovered by trial.
- Goal: every allowance has a test that the profile refuses its nearest
  forbidden neighbor.
- Non-goal: network for test runs (deferred, "Network grants for
  agent-run tests").
- Non-goal: a Codex command allow list. Codex's sandbox is the boundary.
- Anti-goal: an allow rule for an interpreter or for a program that
  writes (`python3`, `node`, `awk`, `cp`), which would make Bash an
  unchecked second editor.

## Approaches

A. **Route and tell (recommended).** Add no Bash allow rule for
   editors. Give tarlatan a `testCommands` entry so tests go through
   `tl-test`. Change the briefs' denial sections to name the refused
   shapes and the alternative. Add three read-only git rules for the
   Claude reviewer. Cost: editors still cannot script (`for`, `$?`),
   and the read-only set stays the client's, which can drift with a
   pin.

B. **Widen the list.** Add `Bash(grep *)`, `Bash(head *)` and the like
   to the editing profile. The counts above say this buys little:
   those programs already run. It could also widen: an explicit rule
   may allow a path outside the worktree that the client's own
   read-only check refuses (UNVERIFIED either way).

C. **Allow test runners directly** (`Bash(bun --bun vitest run *)`).
   It skips `tl-test`'s file check, time limit and group kill, and a
   `*` rule passes any flag (`--config`, `--reporter` naming a file).
   `tl-test` exists to avoid this (design
   `2026-11-30-agent-run-tests-design.md`).

A is the only one that adds no rule whose effect I cannot bound.
Prior-art lessons (`2026-11-23-prior-art-lessons.md`): the row on
`--safe-mode` and `--restricted` (not adopted, because the check
command needs Bash) and the warning against bypass flags apply; no
other row covers command sets.

## Decisions proposed

### Editors (implementer, corrector)

| Class | Claude | Codex | Why |
|---|---|---|---|
| `git status`, `git diff`, `rg` | allow rule (today) | sandbox | read-only |
| Check commands, exact | allow rule (today) | brief convention | the owner named them |
| Tests on named files | `tl-test` launcher rule | `tl-test`, by brief | bounded, checked arguments |
| Read-only pipes (`grep`, `head`, `sed -n`, `cat`, `wc`, `ls`) | client's own allowance; no rule added | sandbox | already run; a rule might widen paths |
| `$VAR`, `$?`, substitution, loops | refused | runs in sandbox | a rule cannot bound an expanded command |
| `cp`, `rm`, `mkdir`, here-document edits, redirects into the worktree | refused (redirects: mixed today, see the probe) | sandbox bounds the path | see below |
| Interpreters (`python3`, `node`, `awk`, `xargs`, `timeout`) | refused | runs in sandbox | arbitrary code outside `tl-test`'s limits |
| Direct runners (`bun run test`, `vitest`) | refused | refused by brief | use `tl-test` |
| git writes, `curl`, web, outward tools | deny rule (today) | sandbox, tool flags | unchanged |

Bash writes stay refused for Claude editors for a reason the code
shows: the sandbox's `denyWrite` covers protected names at the top
level only (`claude-settings.ts:197-202`), while the Edit rules cover
any depth (`claude-settings-rules.ts:26-29`). A Bash writer could
reach a nested `.claude/`; the Edit tool cannot.

Other project tools an editor asked for (`bun run prose`, `bunx tsc`,
`purs-tidy check`) are configuration: the owner adds a check command
and gets an exact rule. No profile change.

The roles do not differ. Implementer and corrector get the same set;
nothing in the tally separates them.

### Tarlatan's own `testCommands` entry

For the owner to add to `~/.config/tarlatan/tarlatan.json` (I did not
edit it):

```json
"testCommands": [
  {
    "name": "unit",
    "command": ["bun", "--bun", "vitest", "run"],
    "files": ["test/**/*.test.ts"],
    "timeLimitSeconds": 300,
    "maxFiles": 20,
    "example": "test/format/denials.test.ts"
  }
]
```

It matches `bun run test` (`package.json:13`; Vitest 5.1.0, `:36`;
Bun 1.4.5 and Node 26.6.0 are on my `PATH`, and `tl-test` needs Node
26, `src/domain/test-commands.ts:139`). `src/` imports `bun:sqlite`
(`src/runtime/sqlite-open.ts:5`), so plain Node cannot run the suite.
No `--testTimeout`: Vitest's 5,000 ms default stays, so a run means
what the owner's check means; the load-sensitive tests in the roadmap
("A property test near the default timeout") may fail under load, and
a run is feedback, never a gate. 300 seconds keeps the result in the
foreground under the 540 cap.

Three hazards are UNVERIFIED in the Claude editing sandbox, and each
was seen in the Codex review sandbox:

1. Bun's `--bun` writes a `node` shim to `/private/tmp/bun-node-*`
   whatever `TMPDIR` says (roadmap, "Carried from dogfood-33"); probe
   1 found plain `/private/tmp` not writable in Claude's sandbox
   (`research/live/agent-run-tests-probe-2026-11-30.md`). A fallback to
   test: `["bun", "node_modules/vitest/vitest.mjs", "run"]`, which
   needs no shebang (the file exists; whether Vitest's workers then
   run under Bun is UNVERIFIED).
2. Vitest 5.1 writes a token under `$HOME/Library/Application Support`
   (dogfood-33 R2). `tl-test` passes `HOME` through
   (`src/features/test-environment.ts:36-40`) and `writablePaths`
   admits only cache roots (`src/domain/test-commands.ts:129-133`).
   If the write is fatal, `tl-test` would set `HOME` to a directory in
   the run's directory, as the Codex review does (README, "The Codex
   reviewer's temporary directory"). That is a code change and an
   owner decision.
3. Some of tarlatan's tests call `ps`, which both sandboxes refuse
   (assisted-cycle plan, `:4207`). Those files will fail in a run; the
   task should name them once known.

A Codex editor gets a fake `HOME` and the same `/private/tmp` limit,
so hazards 1 and 3 apply there too.

### Reviewers

Claude: the set the task names (status, diff on paths, `log -1`, show
of the reviewed tree) is already allowed (`claude-review-settings.ts:30-41`).
Add `git rev-parse`, `git ls-files` and `git ls-tree`, bare and with
arguments: read-only plumbing a reviewer used or was refused (Waxwing-10;
the tally's task reviewers ran `git rev-parse` 7 times). Do not add
`git write-tree`, `git grep` (use `rg`), `tail` or `sed`: `sed -i`
writes, and though the reviewer's sandbox denies the worktree
(`:88-96`), the client's scratch area under `/private/tmp/claude-<uid>`
stays writable (probe 2). A rule is a guard on the command line; the
sandbox is the boundary (`claude-settings.ts:21-24` says the same of
check commands).

Codex: no change. Read-only git already runs, because the profile
makes `:root` readable and grants no write on the git directories
(`codex-review-permissions.ts:114-123`); git's `xcrun_db` warning is
handled by ruling R4. Enforcement is the sandbox, and the free check
of any profile change is the replay: `codex sandbox -P <profile>` with
the same `-c` values reproduced `codex exec`'s results
(`research/live/reviewer-process-probe-2026-12-09.md:43-45`). The
replay script for this note runs, in a scratch linked worktree,
`git status`, `git diff -- <path>`, `git log -1`, `git show <tree>`
(each must succeed) and `git commit`, `git update-ref`, a write into
the worktree, and a network call (each must fail).

### Briefs

`denialsRule` says "Bash runs only the commands named above"
(`src/format/denials.ts:74-84`), which the streams contradict. Proposed
wording, for the owner to edit: Bash runs the commands named above and
plain read-only commands on files in the working directory, alone or
joined by `|`, `;` or `&&`. A call that uses a shell variable (`$?`,
`$TMPDIR`), a command substitution, a loop or a here-document is
refused whole; the Bash result already gives a failed command's exit
code. Run tests only through `tl-test`. Whether the sentence also
names file redirects waits on the probe. The reviewer's
rule (`src/format/reviewer-denials.ts:20-28`) gets the same sentence
on shapes. The Codex texts do not change.

## What stays refused

| Refused | How | Why |
|---|---|---|
| Writes outside the worktree and the launch's temporary directory | sandbox, both clients | the worktree is the unit tarlatan snapshots and reviews |
| Network | `allowedDomains: []` (`claude-settings.ts:204`); `network.enabled = false` (`codex-editing-config.ts:139-140`) | keychain reads cannot be denied (roadmap, "Network grants") |
| Outward tools | deny by name (`claude-settings.ts:90-109`); `codexToolFlags` (`codex-flags.ts:59-74`) | they act outside the session |
| git writes | deny rules; git directories write-denied | tarlatan owns commits and refs |
| The owner's secrets | NOT refused today | no `denyRead` in either Claude profile; `:root` read for Codex |

The last row is the roadmap's open item ("Editing agents can read the
owner's secrets"). Probe 1 passed `denyRead` for `~/.ssh`,
`~/.config/gh` and four others. With no network and no write outside
the worktree, a secret can leave only through the worktree, where
snapshots keep it. I recommend the `denyRead` entries land before or
with slice 2, since that slice tells agents that read-only Bash works.

## Gates

Each row is a claim about rendered bytes or observed behavior. Tests
live beside the existing ones (`test/format/claude-settings.test.ts`,
`claude-review-settings.test.ts:89-99`, `test/domain/profiles.test.ts`).

| Fact | Gate | Counterexample it must fail on | Blind spot |
|---|---|---|---|
| The editing profile's Bash allow rules are exactly the three commands, the check commands and the launcher | set equality on the parsed JSON's `allow`, not a substring | a mutant adding `Bash(grep *)`; a mutant widening a check command to `<command> *` | rules the target's own `.claude/settings.json` adds (`--setting-sources project,local`) |
| No allow rule names an interpreter or a writer | parsed rules against a named list (`python3`, `node`, `bun`, `sh`, `awk`, `sed`, `cp`, `rm`, `xargs`, `timeout`), with a scan floor of the rule count | fixture profiles, one per name, each refused by name | the client's built-in allowance |
| The review profile's commands are the thirteen, and no `Edit(` rule | set equality; the existing literal test | a mutant adding `git write-tree` or `sed` | as above |
| `denyRead` lists the credential paths | parsed `sandbox.filesystem.denyRead` equals the list | a mutant dropping `~/.ssh` | Mach services (keychain) |
| Brief text names the shapes | exact text in the brief tests and a new golden | the old sentence | whether agents follow it |
| The client refuses what the brief says | live probe, below | | holds for the pinned client only |

The must-fail fixtures are profile values in the test files, each
shown to pass once its defect is removed (gate-integrity, case
mutants). The parsed-JSON gates fail closed on text that does not
parse. What no gate here can see: the client's own read-only list and
its path check. That is why the live probe is part of the change.

**Live verification.** One owner-approved Claude launch on the pinned
client, in a scratch repository outside `/private/tmp/claude-<uid>`,
with the rendered editing profile and a brief that runs a fixed list:
must run (`grep x f | head`, `git diff -- f`, `tl-test unit <file>`);
must be refused (`echo $?`, `python3 -c`, `bun --bun vitest run`,
and, once `denyRead` is in, `cat ~/.ssh/config`); and to observe
(`cat f > g`, `sed -i`, `grep x <path outside the worktree>`). Probes
1 and 2 of 2026-11-30 cost $0.44 and $0.11. A second launch with the
review profile covers the three git rules and `git write-tree`. The
Codex side is the free replay above,
plus `codex sandbox -P tl -- bun --bun vitest run <file>` for hazard 1.
Each launch needs its own authorization.

## Compatibility

Briefs and the published profile are not a compatibility surface but
go in the changelog (roadmap, "Versioning"). No CLI, configuration or
on-disk format changes, so this is a patch release. Tarlatan's own
`testCommands` is the owner's configuration edit and needs no release.

- Editing profile bytes change only if `denyRead` is added. The
  literal tests and their fixtures change with it.
- Review profile bytes change (three commands, six rules).
- The denial sections of the Claude implement, correct and review
  briefs change; `test/fixtures/briefs/v036-window-briefs.json` needs a
  new baseline. The README's sentence that without test commands every
  byte is v0.2.1's (README, "Test commands") was already overtaken by
  the outward-tool denials and should be restated.
- Recorded digests: I found no digest of a profile in `src/` (searched
  for profile and settings hashes). The per-launch record is the kept
  launch file `<sessionId>.<opId>.tl-test.json`. If the task meant
  another record, that is unverified.

## Savings, roughly

- Denials: 469 of the 1,194 denied calls used a shell variable and 141
  more a here-document. If the brief's sentence prevents
  most of them, that is about half of all denials, one wasted call and
  one retry each (the tally: after 997 denials the next call was
  allowed 904 times). This saves calls, not rounds.
- Rounds: dogfood-33's check 1 failed on five test-side bugs.
  Dogfood-37's record shows two failed checks of four: check 1 on two
  new tests the implementer wrote unrun under ruling 8
  (`2026-12-11-dogfood-37-task.md:119-126`, `:241-243`), and check 2
  on one test after correction 1 (`:246`). Those two fixtures were
  also two of review 1's four majors. In tarlatan's own state no
  editor ever ran a test: 22 attempts, all denied (tally, section 6).
  A run through `tl-test` would likely have caught the three dogfood-37
  failures before the check, sparing a check run each time and part of
  a correction; I cannot show it would have removed a whole
  review round, since check 1's failures were folded into correction 1
  with the review's other findings.
- Reviewers: 6 Claude reviewer denials in the tally, none of which
  ended a review. The git additions are small.

## Provenance

| Component | Source | Fidelity |
|---|---|---|
| `Bash(<command>)` and `Bash(<command> *)` rules, `dontAsk` | Claude Code settings schema as quoted in `research/live/l3-subset/plan.md:174-180`; behavior in probe 1 (compound, substitution and environment prefix refused) | faithful |
| Sandbox `denyWrite`, `allowWrite`, `denyRead`, `allowedDomains` | Claude Code sandbox settings, observed in probes 1 and 2 (`agent-run-tests-probe-2026-11-30.md`) | faithful |
| The client's own read-only allowance | observed in 14,280 allowed calls; no vendor text in the repository's notes | UNVERIFIED against documentation |
| Codex permission profiles, `default_permissions` | Codex source cited in `codex-flags.ts` and the pre-work (`2026-12-07-codex-editing-prework.md`); probes E1, E2, P2 | faithful |
| `codex sandbox -P` as a replay of `exec` | pre-work `:280-287`; reviewer process probe `:43-45` | faithful, for the profiles probed |
| Codex exec-policy rules | not used: `--ignore-rules` | n/a |
| `tl-test` file patterns | picomatch, as configured in `src/domain/test-commands.ts:116-121` | faithful (existing) |
| Vitest positional arguments as filters | agent-run-tests design, review F2 | existing caveat |
| The shape counts in "Premises checked" | my text heuristic over the raw streams | invented, analysis only, not shipped |
| The brief's list of refused shapes | derived from those counts | invented wording; the live probe is its evidence |

No web source was read for this note. Nothing proposed is a new
procedure: the rules are lists, and the lists are gated as sets.

## Open questions for the owner

1. Add no editor allow rule (approach A)? Recommended: yes.
2. The `testCommands` entry above, with 300 seconds, 20 files and no
   `--testTimeout`? Recommended: yes, after slice 0 shows which
   `command` form runs in each sandbox.
3. If Vitest's token write under `HOME` is fatal: should `tl-test` set
   `HOME` to a directory in the run's directory for every test
   command? Recommended: yes, as the Codex review does; it also hides
   the owner's dotfiles from test code. It changes what a test sees,
   so it is the owner's call.
4. Add `git rev-parse`, `git ls-files`, `git ls-tree` to the Claude
   reviewer? Recommended: yes; nothing else.
5. Land `denyRead` for credential paths with this work, and which
   paths? Recommended: yes, probe 1's six plus `~/.codex`, `~/.claude`
   and `~/.config/tarlatan`. The last needs a check that no check
   command reads it.
6. Should the editing profile stop relying on the client's own
   read-only list, with explicit rules instead? Recommended: no, until
   a probe shows an explicit rule does not widen paths; record the
   observed list in the probe and rerun it on a pin change.
7. Should the target's own `.claude/settings.json` keep reaching the
   editor (`--setting-sources project,local`)? It can add allow rules
   no gate here sees. Recommended: keep (ruling L03), and have
   `session open` print any `permissions.allow` it finds there.
8. Do the 95 unexplained read-only denials matter enough to save the
   classifier as a script beside the tally? Recommended: yes, small.

## Proposed slice order

0. Free, no model: the owner adds the `testCommands` entry; the
   coordinator runs `codex sandbox -P tl` on both `command` forms and
   on the git replay, and saves the shape classifier beside the tally.
1. One authorized Claude launch: the editing probe above. It settles
   hazards 1 to 3, the read-only list and the path check. Its results
   may change slices 2 and 3.
2. Briefs: the shape sentence for Claude editors and reviewers, with
   the exact-text tests and the new golden. `denyRead` with it, if
   question 5 is yes.
3. Review profile: three git commands, the set-equality gates and the
   must-fail fixtures for both profiles; one authorized Claude review
   launch to verify.
4. If slice 1 found the token write fatal: `HOME` for test runs.
5. Waxwing's targeted `node --test`: a `testCommands` entry in
   Waxwing's configuration with `"command": ["node", "--test"]`; no
   code.

Slices 2 and 3 are one patch release; slice 4, if needed, is another.
