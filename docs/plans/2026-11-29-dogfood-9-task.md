# Dogfood-9: a controlled environment for the reviewer

## Task

The last change before v0.2.0 (owner ruling of 2026-11-29). Today
tarlatan launches the reviewer as `codex exec --sandbox read-only -c
approval_policy="never" --json --output-last-message <file> <brief>`
(`src/domain/profiles.ts:76`) with the owner's own environment minus
`GIT_*` (`src/features/client-environment.ts:17`). Codex 0.170.0 then
loads the owner's user configuration: model, reasoning effort, MCP
servers, 37 user skills and any global `AGENTS.md`, none of it
recorded. Read `research/live/codex-discovery-2026-11-29.md` first: it
holds Codex's own account and the coordinator's probe of the argv below
(2026-11-29), which confirmed every flag, the pinned model and effort,
the `--` before a dash-leading brief, no MCP servers, the skill catalog
reached through `.agents/skills`, and what Codex creates in a fresh
home. The fresh task review is [beside this file](2026-11-29-dogfood-9-task-review.md);
its findings are folded in below.

After this task the reviewer runs with a home tarlatan provisions, its
own login, a pinned model and effort, no user configuration, no MCP
servers, the project's vendored skills, and a record of what the review
loaded.

### Input domain

Codex 0.170.0, on macOS and Linux, launched by tarlatan's review step. A
configured Codex pin other than the version the review profile was
verified on is refused at review (ruling 1). A host-managed
configuration (an administrator's skills or settings, which Codex
reports still arrive with empty homes) is outside the domain: a
documented restriction. So are Codex's agent tools (`spawn_agent` and
the like), which the probe saw in the reviewer's tool list; they are an
open item for the owner, not this task.

### Owner rulings for this task (do not reopen)

1. **The verified profile, in Domain.** One Domain constant beside the
   review profile holds the Codex version the profile was verified on,
   `codex-cli 0.170.0`, the model `gpt-6.2-sol` and the effort `medium`
   (coordinator's call at the owner's request). The configured pin stays
   in the configuration (`src/format/tarlatan-config.ts:124`); when the
   configured Codex pin differs from the verified version, `review` is
   refused with a new typed refusal naming both (owner, 2026-11-29),
   implement and correct are unaffected, and status shows the mismatch.
2. **The argv**, exactly these elements in this order (no element holds
   shell quotes; `approval_policy="never"` and
   `model_reasoning_effort="medium"` keep their double quotes as TOML
   strings, as today; `cli_auth_credentials_store="file"` likewise):
   `codex`, `exec`, `--sandbox`, `read-only`, `-c`,
   `approval_policy="never"`, `-m`, `gpt-6.2-sol`, `-c`,
   `model_reasoning_effort="medium"`, `-c`,
   `cli_auth_credentials_store="file"`, `--ignore-user-config`,
   `--ignore-rules`, `-c`, `skills.bundled.enabled=false`, `--disable`,
   `plugins`, `--disable`, `apps`, `--disable`, `hooks`, `--json`,
   `--output-last-message`, `<file>`, `--`, `<brief>`. Stdin is already
   `/dev/null` for every client (`src/runtime/spawn.ts:5,94`); pin it
   with a spawn test. Correct the stale note at `profiles.ts:72-73`.
3. **The environment.** `LaunchPlan` (`src/program/attempt.ts:101-130`)
   gains a member that builds the client's environment from the parent;
   implement and correct keep `clientEnvironment` unchanged (the guard:
   `test/program/attempt-protocol.test.ts:77` stays as it is), and review
   uses a new pure Features function: the client environment, minus every
   variable whose name starts with `CODEX_` or `OPENAI_` (owner,
   2026-11-29), with `HOME` and `CODEX_HOME` set to the provisioned
   paths whether or not the parent had them.
4. **The home** (owner, 2026-11-29). `<stateDir>/codex-home`, holding
   `home/` (the reviewer's `HOME`) and `codex/` (its `CODEX_HOME`), is
   prepared only on the review path, never by `production` for other
   commands and never by `production-exits.ts`; status judges it
   read-only and never creates it. A new Features judgment (git's home
   judgment refuses any non-empty directory, so it is not reused) covers
   all three directories: exactly mode 0700, not a symbolic link, owned
   by tarlatan's user; a missing subdirectory under an existing
   `codex-home` is created 0700 (a crash between the two creations);
   refused, with every reason, when `codex-home`, `home/` or `codex/` is
   a link, foreign or not 0700, or when the home holds an `AGENTS.md`,
   `AGENTS.override.md`, `config.toml` or a `skills` directory under
   `codex/`, or anything under `home/.agents` or `home/.codex` (Codex's
   own files, listed in the research note, are allowed). Nothing in it is
   ever cleared or moved. The refusal is a typed error,
   `CodexHomeRefused { path, reasons }`, printed as every failure is.
5. **The login** (owner, 2026-11-29, ruling 7 of the draft): the reviewer
   has its own login, made once by the owner into tarlatan's home, so a
   review's token refresh never touches the owner's own Codex login
   (refresh tokens rotate in 0.170.0; a copy of `auth.json` is unsafe,
   and a shared one risks two simultaneous refreshes). File storage is
   pinned on the argv (ruling 2) so tarlatan can see whether the login
   exists: a review whose `codex/auth.json` is missing, or is a link, is
   refused with `CodexLoginMissing { path, command }`, where `command` is
   the exact line for the owner to run:
   `HOME=<stateDir>/codex-home/home CODEX_HOME=<stateDir>/codex-home/codex
   codex -c 'cli_auth_credentials_store="file"' login`. Status reports the
   login present or missing, never reading the file's contents.
   Tarlatan never runs `codex login` or `logout`. The facade README and
   the root README give the command.
6. **The vendored skills reach Codex.** Add `.agents/skills` as a
   relative symbolic link to `../.claude/skills`, committed. Extend
   `test/docs/vendored-skills.test.ts` to `lstat` and `readlink` it and
   fail when it is missing, not a link, absolute, or pointing elsewhere
   (shown by a mutant). The link is outside the gates' exclusions on
   purpose: git lists a link as one entry, so the prose gate and ESLint
   never descend into it. It serves reviews of tarlatan itself only;
   other targets bring their own. The coordinator updates AGENTS.md's
   vendored-skills line to name both paths; you do not edit AGENTS.md.
7. **The thread id.** Decode `thread.started.thread_id` in Format
   (`src/format/codex.ts:25-28`, which today decodes no field), accepting
   only Codex's id shape (hex digits and hyphens), so nothing from the
   stream can reach a path unchecked. Real raw output carries it, for
   example
   `~/Desktop/tarlatan-state/mwvuqidx-7tz72k.mww5tqkf-m7pv34.raw.jsonl`:
   `{"type":"thread.started","thread_id":"01a212e5-5268-75a3-a85b-dfc74e647ccd"}`.
   Update `codexCompletedLines` and the other Codex fixtures to carry one.
8. **The rollout record.** A new effectful plan step runs after the
   leader exits and before batch F, whatever the handoff's encoding (not
   in `afterHandoff`, which a non-UTF-8 handoff skips,
   `attempt-run.ts:89-92`). It finds the rollout by walking the whole
   `codex/sessions/` tree (its date directories are local time) for
   `rollout-*-<thread id>.jsonl`, through a new injected Runtime
   capability for the walk (the session harness gets a fake). Exactly one
   distinct `thread.started` id and exactly one matching file: tarlatan
   publishes a copy at `<stateDir>/<sessionId>.<opId>.rollout.jsonl` (a
   new `AttemptFiles.rollout` beside `raw`) and records
   `ReviewRolloutRecorded { sessionId, opId, threadId, sourcePath,
   rolloutPath, rolloutSha256 }`. No id, more than one id, no file, more
   than one file, or a read or publish failure: it records
   `ReviewRolloutMissing { sessionId, opId, reason }` with `reason` free
   text (`Schema.String`, not a closed vocabulary), and the command does
   not fail and the outcome does not change. Batch F's order:
   `Finished`, `ReportRecorded`, `FindingsRecorded` (when recorded), the
   rollout event, `SnapshotKept(KeptAtEnd)` (when kept). Both events raise
   the log (`raisesLogFormat` true) and join `neutralKinds`. The fake
   client and the fake `codex` in `test/program/production-harness.ts:110-119`
   write a rollout under `launch.env.CODEX_HOME/sessions/...` so the
   recorded case is the normal one.
9. **Status** shows, for each review of the open session, the rollout
   recorded (path and digest, checked like reports with `integrityOf`,
   `status.ts:257`), missing with its reason, or not recorded (a review
   before this change or one that crashed before batch F); and the Codex
   home's judgment and login presence, read-only.

### Tests (each fact with a counterexample it must not pass)

| Fact | Counterexample |
|---|---|
| The review argv is exactly ruling 2's list. | A test that checks some flags are present. |
| The reviewer's environment drops `CODEX_*` and `OPENAI_*`, sets `HOME` and `CODEX_HOME` to the provisioned paths when the parent has them and when it does not, and changes nothing else; implement's environment is unchanged. | A parent without `HOME`; checking `CODEX_HOME` only. |
| A configured Codex pin other than the verified version refuses `review` with both versions named, and implement still launches. | A configured pin equal to the verified one. |
| The home is created with both subdirectories 0700 when absent; a missing subdirectory is created; a linked `codex/` (for example to `~/.codex`), a linked `home/`, a subdirectory at 0755, and a planted `codex/AGENTS.md`, `codex/config.toml`, `codex/skills/` or `home/.agents/skills/` are each refused, nothing touched; Codex's own files from the research note are allowed. | A test of the absent case only. |
| A missing or linked `codex/auth.json` refuses `review` with `CodexLoginMissing` carrying the login command; status reports the login without reading it. | A home with a login. |
| `--` comes immediately before the brief in the argv. | A brief starting with a letter. |
| A review whose stream names one thread with one matching rollout records `ReviewRolloutRecorded` with the copy's digest. | A rollout with that id only in the owner's `~/.codex`; two matching files; an id holding a path separator (refused by the decoder). |
| No id, two ids, no file or a publish failure records `ReviewRolloutMissing` and leaves the outcome and the command's success as they were. | A stream with one id and one file. |
| Batch F holds the events in ruling 8's order. | A membership test. |
| Both new events raise a log at 1 to 2. | A log at 2. |
| `.agents/skills` is a relative link to `../.claude/skills`; the test fails when it is missing, absolute or elsewhere (mutant). | A test that only checks it exists. |
| Status shows recorded, missing and not-recorded rollouts, a copy edited after recording as an integrity failure, and the home and login. | A session with no review. |

Not testable here, confirmed by the coordinator's probe and recorded in
the research note: that Codex accepts the argv, honors `--` for a
dash-leading brief, loads no MCP server and follows the `.agents/skills`
link.

### Steps

1. Read `AGENTS.md` first and follow it. The skills it names are
   vendored in `.claude/skills/`; load them before writing code. Do not
   edit `AGENTS.md`, `CLAUDE.md`, `eslint.rules.js` or anything under
   `.claude/`.
2. Read the research note and `src/domain/profiles.ts`,
   `src/format/codex.ts`, `src/format/tarlatan-config.ts`,
   `src/features/client-environment.ts`, `git-home.ts`,
   `src/features/session.ts`, `src/domain/events.ts`,
   `session-events.ts`, `store-version.ts`, `src/program/attempt.ts`,
   `attempt-run.ts`, `review.ts`, `implement.ts`, `correct.ts`,
   `client-output.ts`, `session-context.ts`, `git-home.ts`,
   `production.ts`, `production-exits.ts`, `production-status.ts`,
   `status.ts`, `status-context.ts`, `src/runtime/spawn.ts`,
   `state-files.ts`, `git-home.ts`, and their tests, with
   `test/program/session-harness.ts`, `production-harness.ts`,
   `test/fixtures/clients/codex-events.ts` and `fake-client.ts`.
3. Make the change test-first where you can. Run `bun run docs` and
   `bun run check`.
4. Update the READMEs that describe the review profile, the client
   environment, the state directory's layout, the login, status, the
   failures and the raising events: `src/domain/README.md` (profiles),
   `src/features/README.md` (client environment), the program, facade
   and root READMEs.

### Rules

- Do not delete, skip, rename or loosen any existing test or assertion;
  list in the handoff each existing test you had to change and why.
  Expected: the review argv goldens; `test/program/assisted-cycle.test.ts:124`
  (`argv.at(-2)` is now `--`); exact batch-F lists in `assisted-cycle`,
  `findings-recorded` and `kept-snapshots` tests; `neutralKinds`
  (`test/features/holds.test.ts:209-210`); the encoded-events fixture,
  one row per new event; the raise test's title, union and count
  (`test/domain/store-version.test.ts:135`); the Codex event fixtures
  gaining a `thread_id`; `LaunchPlan` and `SessionCapabilities` literals.
- In new code use the Effect modules, never native array or string
  methods; named numbers; callback nesting within three levels.
- No lint-disable comments, casts, non-null assertions, or changes to
  lint configuration, check scripts, `package.json`, `bun.lock`,
  `CHANGELOG.md` or CI.
- Do not commit; run no `git` command other than `git status` and
  `git diff`, except inside a test's own disposable repository. Do not
  run `codex`, and never read or print a credential file.

### Done when

`bun run docs` and `bun run check` pass in your step, the owner's
`bun run test` passes after it, and every fact in the table has a test
that would fail on its counterexample. End with a handoff listing every
file changed, the review argv and environment as built, the order of
batch F, each existing test changed and why, and anything you were
unsure about.
