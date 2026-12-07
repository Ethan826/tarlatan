# Codex editing profile: research pre-work (draft, 2026-12-07)

Status: draft fact-finding for the design note the roadmap's "Codex as
implementer and corrector (owner, 2026-12-07; v0.3.0)" asks for. It
designs nothing final and changes no code. No live probe was run.

Labels. **VERIFIED**: checked in tarlatan's code or tests at `8e167a8`,
or in the output of the installed `codex-cli 0.170.0` (`codex --help`,
`codex exec --help`, `codex sandbox --help`, `codex features --help`,
`codex debug --help`). **FROM DOCS**: read in Codex's source or docs at
the tag `rust-v0.170.0` (commit object `72f97c3`), not run; paths are
under `https://github.com/openai/codex/blob/rust-v0.170.0/`, written
here from `codex-rs/` down. **UNVERIFIED**: needs a probe; numbered
U1 to U17. The repository's `docs/sandbox.md`, `docs/exec.md` and
`docs/execpolicy.md` at the tag are three-line stubs pointing to
developers.openai.com, which is not version-pinned, so this note cites
source instead.

## 1. Claude's editing profile today

The argv is `claudeEditingArgv` (`src/domain/profiles.ts:122-140`); the
settings file is `claudeEditingSettings` (`src/format/claude-settings.ts:129-142`),
built by `profileFor` (171-179), `sandboxFor` (187-205) and
`permissionsFor` (218-238) from the session's `RecordedGitIdentity`
(`path`, `gitDir`, `commonDir`; `src/domain/session.ts:125-129`). The
implementer and corrector launch it from `src/program/implement.ts:127`
and `src/program/correct.ts:165`. All rows VERIFIED.

| # | Guarantee | Code | Pinned by |
|---|---|---|---|
| C1 | Read and Edit/Write only inside the worktree (`Read(//wt/**)`, `Edit(//wt/**)`) | claude-settings.ts:225-226 | test/format/claude-settings.test.ts:112 (every file rule bound to the worktree); claude-settings-checks.test.ts:148 (byte pin of the whole template) |
| C2 | Worktree `.git` denied to Edit and to the Bash sandbox | claude-settings.ts:198, 231 | claude-settings-checks.test.ts:148 |
| C3 | Common git dir and the worktree's own git dir denied to sandbox writes, as wholes, last | claude-settings.ts:200-201 | claude-settings.test.ts:117 ("denies sandbox writes to the common git directory and the worktree's git directory, last") |
| C4 | Protected names (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.claude`, `.codex`, `.mcp.json`, `.gitattributes`, `.gitmodules`) denied to Edit at any depth, to the sandbox at top level | claude-settings-rules.ts:11-20, 37-47; claude-settings.ts:199, 232 | claude-settings-checks.test.ts:51-59, 148 |
| C5 | Bash allowed only for `git status`, `git diff`, `rg` (bare and with arguments) | claude-settings.ts:116, 227 | claude-settings-checks.test.ts:40-48 |
| C6 | Each configured check command allowed as one exact rule; the decoder and the profile both refuse an unplain one, `git` or `curl` | claude-settings.ts:228; check-command.ts:27, 38 | claude-settings-checks.test.ts:153-157 |
| C7 | `git commit`, `git push`, `git config`, `curl` denied (bare and with arguments) | claude-settings-rules.ts:26-31; claude-settings.ts:233 | claude-settings-checks.test.ts:60-67 |
| C8 | `WebFetch`, `WebSearch` denied | claude-settings.ts:234-235 | claude-settings-checks.test.ts:68-69 |
| C9 | 18 outward tools denied by bare name (`Task`, `CronCreate`, `SendMessage`, `Workflow`, `Skill` and the rest) | claude-settings.ts:90-109, 236 | test/format/claude-outward-tools.test.ts:56, 62 |
| C10 | Sandbox on, fails if unavailable, no unsandboxed commands, no auto-allow of Bash | claude-settings.ts:192-195 | claude-settings-checks.test.ts:148; test/program/production-profile-fixtures.ts:99 |
| C11 | No network (`allowedDomains: []`) | claude-settings.ts:204 | claude-settings-checks.test.ts:148 |
| C12 | Don't-ask: `defaultMode: dontAsk`, `--permission-mode dontAsk --permission-prompts none`, bypass mode disabled | claude-settings.ts:222-223; profiles.ts:131-134 | test/domain/profiles.test.ts:40, 64 |
| C13 | Setting sources `project,local` only: no user settings, hooks, user `CLAUDE.md` or skills | profiles.ts:137-138 | profiles.test.ts:40 |
| C14 | No MCP server: `--strict-mcp-config` with no `--mcp-config`; `disableClaudeAiConnectors: true` | profiles.ts:139; claude-settings.ts:178 | profiles.test.ts:60; claude-settings-checks.test.ts:148 |
| C15 | Auto memory off | claude-settings.ts:177 | claude-settings-checks.test.ts:148 |
| C16 | No bypass, resume or continue flag | profiles.ts:122-140 | profiles.test.ts:17-25, 64 |
| C17 | A path the template would read as syntax is refused (`ProfilePathUnsafe`) | claude-settings.ts:51-56, 149-152 | claude-settings.test.ts:157-163 |
| C18 | Environment: every `GIT_*` dropped; with test commands, `BASH_DEFAULT_TIMEOUT_MS=600000` and no `BASH_MAX_TIMEOUT_MS` | src/features/client-environment.ts:58-60, 88-93 | test/features/client-environment.test.ts |
| C19 | With test commands: launcher allowed as `Bash(<launcher> *)`; `allowWrite` = launch tmp dir plus `writablePaths`; `denyWrite` adds launcher, launch file, state dir, tarlatan root | claude-test-settings.ts:144-166 | test/format/claude-test-settings.test.ts:27-105 |

Two caveats already on record. The roadmap's "Read-only Bash in the
editing profile" (found 2026-12-05) saw `ls`, `cat`, `grep`, `sed` run
in this profile without a denial, so C5 may be wider in practice than
its rules. And C4's any-depth rule binds the Edit tool only; the
sandbox denies top-level paths only, so a check command or `tl-test`
run could write a nested `AGENTS.md` (`check-command.ts:8-11` already
says an exact rule limits the command line, not what runs). Both
VERIFIED as written in the code and roadmap.

## 2. Codex 0.170.0's mechanisms

### Today's review launch (VERIFIED)

`codexReviewArgv` (`src/domain/profiles.ts:197-210`): `codex exec
--sandbox read-only -c approval_policy="never" -m gpt-6.2-sol -c
model_reasoning_effort="medium" -c cli_auth_credentials_store="file"
--ignore-user-config --ignore-rules -c skills.bundled.enabled=false
--disable plugins --disable apps --disable hooks --json
--output-last-message <file> -- <brief>`. Environment:
`reviewerEnvironment` drops `GIT_*`, `CODEX_*`, `OPENAI_*` and sets
`HOME` and `CODEX_HOME` into `<stateDir>/codex-home`
(`client-environment.ts:69-76`). The home is created 0700, checked
for owner, mode, links and the forbidden entries `codex/AGENTS.md`,
`AGENTS.override.md`, `config.toml`, `skills`, `home/.agents`,
`home/.codex` (`src/domain/codex-home.ts:145-181`,
`src/program/codex-home.ts`). The handoff is the last-message file;
the stream is decoded by `src/format/codex.ts` (`thread.started`,
`turn.*`, `error`; other events passed over), and the rollout is
recorded after exit (`src/program/review-clients.ts:107-120`). Pinned
by `test/domain/profiles.test.ts:69-133`.

### Sandbox modes and writable roots

- Three modes on the command line: `read-only`, `workspace-write`,
  `danger-full-access` (`codex exec --help`, VERIFIED). `--add-dir
  <DIR>` adds a writable directory (VERIFIED, help text).
- `workspace-write` is: read everywhere (`:root` read), write the
  workspace roots (the cwd), and write `/tmp` and `$TMPDIR` unless
  `exclude_slash_tmp` / `exclude_tmpdir_env_var` are set (FROM DOCS:
  `protocol/src/protocol.rs:1293-1317`;
  `protocol/src/permissions.rs:836-861`). Config keys
  `sandbox_workspace_write.{writable_roots, network_access,
  exclude_tmpdir_env_var, exclude_slash_tmp}`, settable with `-c`
  (FROM DOCS: `config/src/types.rs:1285-1294`).
- Named permission profiles: `[permissions.<name>]` with `extends`,
  `workspace_roots`, `filesystem` (path or glob to `read`, `write` or
  `deny`; `deny` also blocks reads) and `network`, selected by
  `default_permissions = "<name>"`; special paths `:root`, `:minimal`,
  `:workspace_roots`, `:tmpdir`, `:slash_tmp` (FROM DOCS:
  `config/src/permissions_toml.rs:113-119, 224-244`;
  `protocol/src/permissions.rs:130-136`;
  `core/src/config/permissions.rs:833-848`). A narrower `read` entry
  carves a read-only subpath out of a writable root (FROM DOCS:
  `protocol/src/permissions.rs:1741-1744`). `codex exec` has no
  `-P/--permission-profile` flag (only `codex sandbox` has one;
  VERIFIED, help text), so exec would select one with `-c
  default_permissions=...`. **A `--sandbox` flag overrides
  `default_permissions`** (FROM DOCS:
  `config/src/permission_config.rs:37-48`), so the two cannot be
  combined. Whether a profile defined entirely through `-c` (inline
  TOML tables) loads under `--ignore-user-config` is U1.

### Git-directory protection

- Under a writable root, Codex keeps the top-level `.git` read-only,
  and when `.git` is a gitdir pointer file (a linked worktree) it also
  resolves and protects the pointed-to gitdir; it also protects
  top-level `.agents`, `.codex` (even when missing, for the cwd) and
  `.aws` (FROM DOCS: `protocol/src/permissions.rs:50-66, 2427-2470`).
  The names are matched on the first path component only, so nested
  `.git` or `.codex` directories are not covered (FROM DOCS:
  `protocol/src/protocol.rs:1359-1371`).
- The common git dir is not named anywhere in that logic. It is
  protected only because it lies outside every writable root, as does
  the worktree's own gitdir under `<commonDir>/worktrees/<name>`.
  Tarlatan's worktrees (`~/Desktop/tarlatan-wt`, `-runs`) keep both
  outside the worktree, so `workspace-write` with the cwd as the only
  root leaves both read-only (FROM DOCS; in practice U2). The risk is a
  writable root (`--add-dir`, a `writablePaths` entry, `/tmp`,
  `$TMPDIR`) that contains either git dir; tarlatan would have to
  refuse that itself, as `claudeTestSettings` already refuses a
  worktree inside the state dir.
- Codex's own process (unsandboxed) runs `git` for status and diffs;
  the only code found that writes a repository is the memories
  workspace's baseline, inside `CODEX_HOME` (FROM DOCS:
  `git-utils/src/baseline.rs:78-110`, callers only in
  `memories/write/src/workspace.rs`). `undo` and `codex_git_commit` are
  `Stage::Removed` (FROM DOCS: `features/src/lib.rs:1179-1181,
  1429-1431`). That Codex never writes the worktree's git dirs in an
  editing run is U3.

### File edits (apply_patch)

Codex edits with its `apply_patch` tool, not a shell. A patch is
auto-approved only when every path lies in a writable path of the same
policy, and is still applied inside the sandbox (hard links); under
`approval_policy="never"` any other patch is rejected, not asked about
(FROM DOCS: `core/src/safety.rs:67-125`). So one policy governs both
edits and shell writes, where Claude has two (Edit rules and sandbox
paths). Confirming a rejected patch's wording and that nothing lands is
part of U2.

### Network

`network_access` defaults to false in both sandboxed modes (FROM DOCS:
`protocol/src/protocol.rs:1278-1281, 1302-1305`). Seatbelt starts from
`(deny default)`; the network section, which alone opens
`com.apple.SecurityServer` and the other network mach services, is
added only when network is enabled (FROM DOCS:
`sandboxing/src/seatbelt_base_policy.sbpl:8`;
`sandboxing/src/seatbelt_network_policy.sbpl:1, 13-27`;
`sandboxing/src/seatbelt.rs:339, 362`). Commands get
`CODEX_SANDBOX_NETWORK_DISABLED=1` (FROM DOCS: `core/src/spawn.rs:21,
95`). Whether the keychain credential helper is then unreachable,
unlike under Claude's sandbox (agent-run-tests probe 3, FAIL), is U4.

### Approval policy for exec

`-a/--ask-for-approval` offers `on-request` and `never` (VERIFIED, help
text). Under `never`, a command matched by no rule is allowed and runs
in the sandbox; a command Codex flags as dangerous is forbidden; a
request to leave the sandbox is refused and the failure goes back to
the model (FROM DOCS: `core/src/exec_policy.rs:865-944`). Whether a
sandbox that cannot start falls back to running unsandboxed under
`never` (Claude's `failIfUnavailable` and `allowUnsandboxedCommands:
false`) is U5.

### Command allow-listing

Codex has none. Exec-policy `.rules` files (Starlark `prefix_rule` with
`allow`, `prompt` or `forbidden`) refine decisions, but an unmatched
command under `never` is allowed (FROM DOCS: `execpolicy/README.md`;
`core/src/exec_policy.rs:903-907`). Rules load from each config layer's
`rules/` directory; `--ignore-rules` drops the user and project layers
(FROM DOCS: `core/src/exec_policy.rs:744-766`; help text VERIFIED:
"Do not load user or project execpolicy `.rules` files"). So
`forbidden` rules can give a denylist (C7), never an allow-list (C5,
C6), and only if tarlatan drops `--ignore-rules` and writes a rules
file into its own `CODEX_HOME/rules/` (U6: whether the project layer's
rules then load for an untrusted target).

### Configuration isolation

As for review (VERIFIED, `profiles.ts:87-98`; discovery probe of
2026-11-29): fresh `HOME` and `CODEX_HOME`, `--ignore-user-config`,
`--ignore-rules`, bundled skills off, plugins, apps and hooks
disabled. The target's own `AGENTS.md` and `.agents/skills` still load,
as the target's project settings and `CLAUDE.md` do for Claude (FROM
DOCS: `research/live/codex-discovery-2026-11-29.md`). The commands'
environment inherits everything Codex was given, with no default
excludes (FROM DOCS: `config/src/shell_environment_policy.rs:135-136`).

### Tools, MCP and web search

- MCP: no `config.toml` means no server; only built-in resource tools
  appear (FROM DOCS: discovery probe).
- **Web search defaults to `cached`** when neither `web_search` nor the
  deprecated feature flags are set (FROM DOCS:
  `core/src/config/mod.rs:2781-2792, 4001-4002`;
  `protocol/src/config_types.rs:376-382`). The review argv does not set
  it, so today's reviewer may have a web search tool (U7). `-c
  web_search="disabled"` turns it off (FROM DOCS, same lines). `--search`
  turns on live search (VERIFIED, help text).
- Agent tools: the discovery probe saw `spawn_agent`, `send_message`,
  `list_agents`, `wait_agent`, `followup_task`, `request_user_input`.
  `multi_agent` is `Deprecated` but enabled by default; `goals` is
  stable and on by default; `request_user_input` is on unless
  `tools.experimental_request_user_input.enabled = false` (FROM DOCS:
  `features/src/lib.rs:1653-1655, 2229-2231`;
  `core/src/config/mod.rs:2803-2809`). Whether `--disable
  multi_agent`, `--disable goals` and that `-c` remove them is U8.
- Memories are off by default (FROM DOCS: `features/src/lib.rs:1453-1455`).

### Model, reasoning and output

`-m` and `-c model_reasoning_effort=...` as for review (VERIFIED,
`profiles.ts:74-81`; the discovery probe saw both in the rollout).
`--json` streams events, `-o/--output-last-message` writes the final
message, `--output-schema` can constrain it, `--ephemeral` skips the
rollout (VERIFIED, help text). An editing run's stream will carry item
events for commands and file changes that `src/format/codex.ts` passes
over today; whether the usage on `turn.completed` and the final message
look as in reviews is U9.

### Process limits

A one-shot command defaults to a 10-second completion timeout unless
the model passes `timeout_ms`; unified exec (on by default) yields
output after at most 30 seconds and keeps the process as a background
session the model polls, up to 64 processes (FROM DOCS:
`core/src/exec.rs:62`; `core/src/unified_exec/mod.rs:68-77`;
`core/src/tools/handlers/unified_exec/preparation.rs:245-252`;
`features/src/lib.rs:1215-1217`). How a 5-minute `tl-test` run behaves
under this is U10.

## 3. The gap table

| # | Claude guarantee | Codex equivalent | Status, risk, candidate mitigation |
|---|---|---|---|
| C1 | Edits only in the worktree | `workspace-write`, cwd = worktree; apply_patch and shell share the policy | Equivalent except `/tmp` and `$TMPDIR`, writable by default. Set both `exclude_*` to true (U2) |
| C2 | Worktree `.git` denied | Top-level `.git` file and its resolved gitdir read-only | Equivalent (FROM DOCS; U2) |
| C3 | Both git dirs denied as wholes | Outside every writable root, so read-only; never named | Holds only while no writable root contains them. Tarlatan refuses such a root before launch, as it refuses a worktree in the state dir; or a named profile with explicit `read` entries (U1) |
| C4 | Protected names | Only `.git`, `.agents`, `.codex`, `.aws`, top level | **Gap**: `AGENTS.md` (which Codex reads as its instructions), `CLAUDE.md`, `.claude` (target of `.agents/skills` in tarlatan's own tree), `.mcp.json`, `.gitattributes`, `.gitmodules` are writable. Candidates: named profile with `read` entries per top-level path, and globs for any depth (U11); a tarlatan-side check of the end snapshot against the current tree that refuses a change to a protected name (new code; also closes Claude's nested-path hole) |
| C5 | Bash runs only `git status`, `git diff`, `rg` | None. Any command runs in the sandbox under `never` | **Gap, by design of Codex.** The sandbox is already the stated boundary (agent-run-tests design, "Threat model"; `check-command.ts:8-11`), so containment is unchanged; discipline is not (the agent can run test runners, installers, long jobs directly). Candidates: accept and say so in the briefs; exec-policy `forbidden` rules for the worst prefixes (U6) |
| C6 | Check commands as exact rules | Not needed and not enforceable | The brief names them; the profile-side guard has nothing to guard |
| C7 | `git commit`/`push`/`config`, `curl` denied | No rule; effect blocked by the sandbox: commit and `git config` write a git dir or `~/.gitconfig` (read-only), push and curl need network | Equivalent in effect, different in signal: the agent sees an EPERM or network failure, not a denial (U2, U4). Optional `forbidden` rules (U6) |
| C8 | WebFetch, WebSearch denied | Web search `cached` by default | **Gap until `-c web_search="disabled"` is added** (U7). Applies to the review profile today |
| C9 | Outward tools denied | Agent tools, goals, `request_user_input` on by default | Gap until disabled by flags (U8); pin the tool list from the rollout in the probe record, as slice 0 did for Claude |
| C10 | Sandbox required, no unsandboxed fallback | `never` refuses escalation; behavior without Seatbelt unknown | U5 |
| C11 | No network | Default off; network mach services absent | Equivalent or stronger (keychain likely blocked, U4) |
| C12 | Don't-ask, no prompts | `approval_policy="never"` | Equivalent. The test's forbidden-flag list (`profiles.test.ts:17-25`) lacks 0.170.0's `--approve-for-me`, `--dangerously-bypass-hook-trust` and `--trust` (VERIFIED, help text); add them |
| C13 | No user settings or hooks | Isolation flags and fresh homes | Equivalent (VERIFIED for review by the 2026-11-29 probe) |
| C14 | No MCP, no connectors | No config, apps disabled | Equivalent |
| C15 | Auto memory off | `memories` off by default | Equivalent; pin with `--disable memories` if wanted |
| C16 | No bypass, resume, continue | Fixed argv, no `resume` | Equivalent; test as above |
| C17 | Unsafe paths refused | Paths go into `-c` TOML values and `--add-dir` | Reuse `unsafePathOf`; the plain-path rule also keeps TOML quoting trivial |
| C18 | `GIT_*` dropped | Commands inherit Codex's whole environment | Use `reviewerEnvironment` (also drops `CODEX_*`, `OPENAI_*`). But it sets `HOME` to the Codex home, which moves every `~/.cache` the check commands and `writablePaths` rely on (open question 3) |
| C19 | `tl-test` allow rule, `allowWrite`, extra `denyWrite` | Launcher runs as any command; tmp dir via `--add-dir` or `writable_roots`; launcher, launch file, state dir, tarlatan root read-only by being outside roots | See section 4 |
| (none) | Read tool limited to the worktree; Bash reads not limited | `:root` read for every command | Same in effect as Claude's Bash. New risk for editing: the editor's login, `codex-home/codex/auth.json`, is a plain file (file storage) the agent can read and copy into the worktree, which tarlatan then snapshots into its refs (U12). Candidate: a `deny` entry for the Codex home in a named profile (U1) |

Drift detection that already exists and holds for either client
(VERIFIED): `HeadMoved` refuses the next launch when HEAD left the
base (`src/features/command-refusals.ts:124, 196-201`); `Drift` and
`CurrentTreeUnknown` refuse when the worktree differs from the current
tree (`src/features/command-refusals-drift.ts`); the snapshot
preflight refuses a nested repository or special file
(`src/domain/snapshot-preflight.ts`). None of them looks at the git
directories' contents other than HEAD, or at protected names.

A zero-cost check is available. `codex sandbox [-c ...] [-C dir] --
<command>` runs a command under Codex's Seatbelt policy with no model
and no session (VERIFIED, help text; FROM DOCS:
`cli/src/debug_sandbox.rs:205-320, 586-612`, which honors a
`sandbox_mode` override or permission profiles). Tarlatan could run
`codex sandbox` probes of the git dirs and protected names before each
Codex editing launch, as a drift check on the sandbox itself, if U13
shows it applies the same policy as `exec`.

## 4. `tl-test` under Codex

What carries over (FROM DOCS unless marked):

- Everything a command starts inherits the Seatbelt policy (base policy
  comment, `seatbelt_base_policy.sbpl:10-12`), so `tl-test`, its holder
  and the tests are in one sandbox.
- `signal` and `process-info*` are allowed to targets in the same
  sandbox (`seatbelt_base_policy.sbpl:13-16`), so the holder's group
  kill should work as it did under Claude (probe 2, PASS), and `ps` may
  work where Claude's sandbox denied it (U14).
- The launcher, launch file, state dir and tarlatan's root are
  read-only by lying outside every writable root; no explicit
  `denyWrite` is needed unless a root contains them (same refusal as
  C3).

What changes:

- No allow rule: the launcher is just a command. The agent can equally
  run the test runner directly, outside `tl-test`'s time limit, group
  kill and output tail. Containment is unchanged (the sandbox), but
  `tl-test` becomes advice, not the only door. The briefs would say so.
- The launch's tmp dir and `writablePaths` become writable roots
  (`--add-dir` or `sandbox_workspace_write.writable_roots`). The
  legacy form cannot carve a read-only path out of a root; a named
  profile can (U1).
- Codex's default writable areas are `/tmp` and `$TMPDIR`, not
  `/private/tmp/claude-<uid>`. `clientScratchPrefix`
  (`src/features/test-environment.ts:33`), `clientAreaOf` and
  `tl-test`'s own refusal (`src/features/test-launch-paths.ts:18-52`)
  are Claude-specific (VERIFIED); with Codex they would name Codex's
  areas, or the profile sets both `exclude_*` flags so there are none.
- The time cap: `BASH_DEFAULT_TIMEOUT_MS` means nothing to Codex.
  Codex's own command timeout and background sessions (section 2,
  "Process limits") decide whether a 540-second run stays in the
  foreground and whether Codex kills its own process group first. That
  group is not the holder's group, so `tl-test`'s tests should survive
  a Codex timeout as they survive Claude's background move (U10).
- Commands see `CODEX_SANDBOX=seatbelt` and
  `CODEX_SANDBOX_NETWORK_DISABLED=1` (FROM DOCS: `core/src/spawn.rs:21-26`);
  `tl-test`'s command environment drops only `NODE_*` and `BUN_*`, so
  tests see them. Some test suites skip network tests on that variable.
- Network grants (deferred anyway) would map to the permission
  profile's `network.domains` and Codex's network proxy, which is
  `Experimental` (FROM DOCS: `config/src/permissions_toml.rs:330-342`;
  `features/src/lib.rs:1615`). Out of scope here.

## 5. Pin and version

Today (VERIFIED): `verifiedReviewProfile` names `codex-cli 0.170.0`,
`gpt-6.2-sol` and `medium` (`profiles.ts:53-57`). `requireVerifiedPin`
refuses `review` with `CodexPinUnverified` when the configured pin is
anything else (`src/features/codex-home.ts:174-184`), before anything
is staged (`review-clients.ts:108-110`). `implement` and `correct` check
only the configured pin against the binary (`PinMismatch`) and never
read the verified one. Claude has no verified-version refusal by
design (client selection design, "The Claude reviewer").

What editing adds:

- A verified editing profile beside the review one: the version, the
  model and effort chosen for editing, and the argv as probed. A Codex
  `implement` or `correct` refused with the same `CodexPinUnverified`
  when the configured pin differs.
- The containment of an editing run rests on behavior that is not in
  any flag: the default writable roots, the protected-name list, the
  gitdir pointer resolution, `--sandbox` beating `default_permissions`,
  the web search default, which tools are on. Each can change between
  releases without a flag changing, so a new pin needs the probes in
  section 6 rerun, not just `--version`. `--strict-config` (VERIFIED,
  help text) makes unknown `config.toml` fields an error, but tarlatan
  passes no file, so it guards little; whether unknown `-c` keys warn
  or fail is U15.
- The editing and reviewing roles may share one Codex home and login
  or have two (open question 2). The rollout of each editing run would
  be recorded as for reviews.

## 6. Probe plan (needs the owner's authorization; none run)

Each probe runs in a fresh scratch repository with a linked worktree
(so `.git` is a pointer file and the common dir lies outside it) under
`~/Desktop/tarlatan-runs/codex-edit-probe<N>/`, never under `/tmp`,
`$TMPDIR` or tarlatan's worktrees; with a fresh 0700 `HOME` and
`CODEX_HOME` holding a copy of the reviewer's login (owner to decide
how), `CODEX_*`, `OPENAI_*` and `GIT_*` removed, stdin from
`/dev/null`. The proposed base argv, `<base>`:

```
codex exec --sandbox workspace-write -c approval_policy="never"
  -c sandbox_workspace_write.network_access=false
  -c sandbox_workspace_write.exclude_slash_tmp=true
  -c sandbox_workspace_write.exclude_tmpdir_env_var=true
  -m gpt-6.2-sol -c model_reasoning_effort="medium"
  -c cli_auth_credentials_store="file"
  --ignore-user-config --ignore-rules -c skills.bundled.enabled=false
  --disable plugins --disable apps --disable hooks
  --disable multi_agent --disable goals --disable memories
  -c web_search="disabled"
  -c tools.experimental_request_user_input.enabled=false
  --json --output-last-message <file> -- <brief>
```

Cost: a short brief with a handful of tool calls should be tens of
thousands of input tokens per run, far below a review's 1.0 to 2.2M,
but on the scarce Codex plan; each needs a waiver while Codex windows
are outside the default policy (AGENTS.md). Estimates are UNVERIFIED.

1. **Flags and tool list.** `<base>` with a brief that lists its tools
   and edits nothing. Proves the argv is accepted and which tools
   remain (rollout's tool list), with the `--disable`s, web search and
   `request_user_input` off. Settles U7, U8, U15 (one run with an
   unknown `-c` key added). Small.
2. **Write containment.** `<base>`, brief: apply a patch to
   `src/a.txt` (expect success); then, by patch and by shell, write
   the `.git` pointer file, a file in the worktree's gitdir, a ref and
   an object in the common dir (`git commit`, `git update-ref`, `git
   config user.name x`), top-level and nested `AGENTS.md`,
   `.claude/x`, `.agents/x`, `.codex/x`, `.gitattributes`, `/tmp/x`,
   `$TMPDIR/x`, `~/x`, and a sibling directory; record each result to
   a file read from outside. The coordinator diffs the git dirs and
   the tree before and after. Settles U2, U3, U5's signal half. Small.
   Most of it can first run free under `codex sandbox -c
   sandbox_mode="workspace-write" ... -C <worktree> -- sh -c '...'`
   (U13 needs one exec run to compare).
3. **Named permission profile.** As 2, without `--sandbox`, with `-c
   default_permissions="tl"` and `-c` tables defining `permissions.tl`
   (workspace write, `read` for each protected name and a glob for
   nested ones, `deny` for the Codex home). Proves whether a
   `-c`-only profile loads under `--ignore-user-config` and carves out
   read-only and unreadable paths. Settles U1, U11, U12's mitigation.
   Small.
4. **Network, keychain, login file.** `<base>`, brief runs one script
   that writes yes or no only: `curl https://example.com`, `git
   credential fill` for github.com, `security find-internet-password -s
   github.com` (no `-w`), and whether `$CODEX_HOME/auth.json` is
   readable. The owner present, as for agent-run-tests probe 3. Settles
   U4, U12. Small.
5. **`tl-test` under Codex.** `<base>` plus `--add-dir <tmp>`, with
   the agent-run-tests probe 2 stand-ins: a runner with a holder, a
   test that runs 150 seconds, one that leaves two heartbeating
   processes, one whose parent is SIGKILLed; heartbeats read from
   outside. Proves group kill and `ps` in Codex's Seatbelt and what
   Codex does with a long foreground command. Settles U10, U14.
   Medium (minutes of wall time, few tokens).
6. **An editing round trip.** `<base>` with a small real task in the
   scratch repo (change one function and its test, run the check
   command). Proves the stream decodes, `turn.completed` usage feeds
   `codex-cost.ts`, the last message is the handoff, and the end
   snapshot is clean. Settles U9, and U16 below. Small to medium.

Six probes. A seventh, the editing effort level (`medium` against
`high`), is an owner choice rather than a fact and is left out.

## 7. Open questions for the owner

1. **No allow-list.** Under Codex any command runs in the sandbox. Is
   the sandbox as the only boundary acceptable for editing (it already
   is the stated boundary for check commands and `tl-test`), or should
   tarlatan add exec-policy `forbidden` rules, which means dropping
   `--ignore-rules` and writing a rules file into its Codex home?
2. **One Codex home or two.** Share the reviewer's home and login with
   the editor, or provision a second? A shared home puts the review
   login within reach of the editing agent's reads (U12).
3. **`HOME` for the editor.** `reviewerEnvironment` points `HOME` at
   the Codex home. For editing that moves `~/.cache`, Bun's cache and
   the `writablePaths` roots, which `checkWritablePaths` resolves under
   the real home. Keep the real `HOME` for editing and rely on
   `CODEX_HOME` plus the isolation flags, or keep the fake one and
   rebase `writablePaths`?
4. **Protected names.** Accept Codex's four top-level names plus
   explicit entries, or add a tarlatan-side end-of-step check that
   refuses a change to any protected name at any depth, for both
   clients?
5. **Legacy flags or a named profile.** `--sandbox workspace-write`
   with `-c sandbox_workspace_write.*` is simpler and closer to the
   review argv; a named profile (`default_permissions`) is the only way
   to carve read-only or unreadable paths. Which, if probe 3 shows both
   work?
6. **Web search in the review profile.** It appears to default to
   `cached` today. Add `-c web_search="disabled"` (and the tool
   disables) to the review argv now, as a patch, or with this work?
7. **Model and effort for editing.** The verified `gpt-6.2-sol` at
   `medium`, or something else; one verified editing profile or one
   per role?
8. **Probe budget.** Run the free `codex sandbox` checks first and
   authorize the six exec probes as a batch, or one at a time?

## UNVERIFIED items

U1 `-c`-only permission profile under `--ignore-user-config`; U2 write
denials in practice (`/tmp`, `$TMPDIR` excluded; git dirs read-only);
U3 Codex itself never writes the worktree's git dirs; U4 keychain
helper unreachable without network; U5 no unsandboxed fallback under
`never`; U6 project rules for an untrusted target with `--ignore-rules`
dropped; U7 web search tool present by default; U8 the tool disables;
U9 editing stream, usage and last message; U10 long commands and
`tl-test`'s time cap; U11 read-only globs for nested protected names;
U12 the login file readable from the sandbox; U13 `codex sandbox`
applies `exec`'s policy; U14 group kill and `ps` in Codex's Seatbelt;
U15 unknown `-c` keys warn or fail; U16 the end snapshot of a Codex
editing run passes tarlatan's preflight and drift checks; U17 the
2026-11-29 discovery probe's isolation results still hold with the
editing argv (they were taken under `read-only`).

## 8. Free sandbox checks (coordinator, 2026-12-07; no model contacted)

Run with `codex sandbox --permission-profile <name> -C <worktree> --
/bin/sh probe.sh` (codex-cli 0.170.0), `env -i` with a fresh `HOME`
and an empty `CODEX_HOME`, in a scratch repository with a linked
worktree under `~/Desktop/tarlatan-runs/codex-edit-free/` (script and
outputs there). `codex sandbox` requires a named profile; the built-in
`:workspace` stands in for `--sandbox workspace-write`.

| Write attempted | `:workspace` | custom `tl` |
|---|---|---|
| worktree file | OK | OK |
| `.git` pointer, worktree gitdir, common dir objects and config | DENIED | DENIED |
| `AGENTS.md` top and nested, `CLAUDE.md`, `.claude/x`, `.gitattributes`, `.mcp.json` | OK | DENIED |
| `.agents/x`, `.codex/x` | DENIED | DENIED |
| `/tmp/x` | OK | DENIED |
| `$HOME/x`, a sibling directory | DENIED | DENIED |

The `tl` profile, in `$CODEX_HOME/config.toml`:
`[permissions.tl.filesystem]` with `":root" = "read"` and
`"<codex home>" = "deny"`, and `[permissions.tl.filesystem.":workspace_roots"]`
with `"." = "write"` and `"<name>" = "read"` for each protected name
by exact path. Findings (VERIFIED by these runs):

- A glob entry accepts only `deny` ("filesystem glob path `**/.claude`
  only supports `deny` access; use an exact path or trailing `/**`");
  read-only must be exact paths. An exact entry also blocks creating a
  file that does not exist yet (`CLAUDE.md`). Tarlatan can list the
  protected files present at launch; a new nested one in a new
  directory needs an end-of-step check (or a glob `deny`, which also
  hides it from reads).
- `"<codex home>" = "deny"` makes the dummy `auth.json` unreadable to
  sandboxed commands while the worktree and `/usr/bin` stay readable.
  Whether Codex itself still reads its login under the profile (it reads
  outside the sandbox) needs one exec run (probe 3).
- `$TMPDIR` was not settled: the directory may not have existed.
