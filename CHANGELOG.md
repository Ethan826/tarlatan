# Changelog

Tarlatan follows semantic versioning, 0.x for now. The rules, and what
counts as a breaking change, are in
[the roadmap's "Versioning"](docs/plans/2026-11-24-robustness-roadmap.md).
Each entry lists changes to on-disk formats, the CLI, the configuration
and behaviour.

## 0.2.3 (2026-12-01)

A patch: `back-up` and `retry` work on a worktree with a large ignored
tree, and tarlatan never signals a process because of its output size
(dogfood-15, found in tarlatan's own dogfood-14).

- Formats: unchanged; so are the CLI and the configuration. A target
  may take this release between sessions, and 0.2.2 reads a 0.2.3 log
  as 0.2.3 does.
- Behaviour: git, `ps` and the clients' `--version` reads start with
  `spawn` and read both pipes to their end. Before, Bun's `execFile`
  limited output to 1 MiB and sent SIGTERM to a child past it, so a
  restore whose ignored-file listing passed 1 MiB (a copied
  `node_modules`, `.spago`) was refused with `RestoreRefused`. git's
  output has no limit; `ps` and the version reads keep their first
  bytes up to their bound and report a typed failure past it, without
  signalling the child. These children stay in tarlatan's process group.

## 0.2.2 (2026-12-01)

A patch: a Claude step cut off by the client's usage limit is named, and
`status` says how to go on (dogfood-13, from Pinnule's report).

- Formats: unchanged; so are the CLI and the configuration. A target
  may take this release between sessions, and 0.2.1 reads a log 0.2.2
  wrote exactly as 0.2.2 does.
- Behaviour: a Claude result with `is_error`, a 429 `rate_limit_error`
  and `usage_limit_reached` is `RateLimited`, with the windows the last
  `rate_limit_event` rejected, instead of `Unclassified`. While the
  session sits on such an attempt, `status` reports `rateLimited`: the
  attempt, its windows, and the `back-up <target> --note <reason>
  --attest` that restores its start and, without `--keep-count`,
  refunds the round. `retry` and the correction count are unchanged.
  The `api_error*` fields of a result decode when `null`, as ordinary
  results have them.

## 0.2.1 (2026-11-30)

A patch: the Codex login line tarlatan prints without double quotes
(dogfood-9b, from Waxwing's switch to 0.2.0).

- Formats: unchanged; so are the CLI and the configuration. A target
  may take this release between sessions.
- Behaviour: when the reviewer's login is missing, `CodexLoginMissing`
  and `status`'s `codexLogin.command` give
  `codex -c cli_auth_credentials_store=file login`, in place of the
  quoted `-c 'cli_auth_credentials_store="file"'`. When the state
  directory's path is free of apostrophes, double quotes, backslashes
  and control characters, the line as JSON shows it can be pasted as
  shown; for any
  other path, take the decoded line from `status | jq -r
  .codexLogin.command`. The review argv is unchanged.

## 0.2.0 (2026-11-30)

Owner rulings that reach every brief, overrule and extra correction
rounds, snapshots kept by ref with retry and back-up, and a controlled
environment for the Codex reviewer (dogfood-6 to 9).

- Formats: the project log moves to format 2. A log at 1 opens and is
  read as before; the first event v0.1.1 cannot read (`FindingsRecorded`,
  `RulingAdded`, `FindingOverruled`, `RoundsGranted`, an `unconverged`
  `SessionClosed`, `SnapshotKept`, the retry and back-up request and
  result events, `ReviewRolloutRecorded` or `ReviewRolloutMissing`)
  raises it to 2 in that event's transaction, and v0.1.1 then refuses
  the log with `StoreVersionNewer`. In practice the first `session open`
  under v0.2.0 raises it. The ledger stays at format 1. Each session's
  kept trees are commits on refs under `refs/tarlatan/<sessionId>/`,
  removed by `session close --finished`. The state directory gains
  `codex-home/` (the reviewer's home and login) and, per review, a
  private copy of the Codex rollout.
- CLI: new commands `ruling add`, `overrule`, `rounds grant`,
  `retry` and `back-up`, and the close kind `session close
  --unconverged`. `review` may run again after an overrule on the same
  tree. `review` now refuses with `CodexPinUnverified` when the
  configured Codex pin is not `codex-cli 0.170.0`, with
  `CodexHomeRefused` when the reviewer's home is unsafe, and with
  `CodexLoginMissing`, which names the login command, until the owner
  has signed the reviewer in once. `status` gains the rulings, overrules,
  the correction limit, the session line, held restores, kept refs,
  back-up targets, each review's rollout, the reviewer's home and login,
  and the review profile.
- Configuration: unchanged in shape. A Codex pin other than
  `codex-cli 0.170.0` now refuses `review` only.
- Behaviour: a usable review records its findings in the log, and every
  brief includes the session's rulings. A session opened under v0.1.x has
  no recorded findings and no kept trees, so `overrule`, `retry` and
  `back-up` refuse there; finish or close such a session before
  upgrading. The Codex reviewer runs with its own `HOME` and
  `CODEX_HOME` under the state directory, its own login (file storage),
  the model `gpt-6.2-sol` at `medium` effort, no user configuration, MCP
  servers or user skills, and no `CODEX_*` or `OPENAI_*` variables; the
  repository's skills reach it through `.agents/skills`.
- Upgrading a target: close any open session under v0.1.x, move the
  wrapper to the v0.2.0 release worktree, then sign the reviewer in once
  for that target's state directory with the command `status` prints in
  `codexLogin.command`.

## 0.1.1 (2026-11-25)

The store version check (dogfood-5 and 5b), so that a release refuses a
store written by a newer one instead of misreading it.

- Formats: both SQLite stores, the shared ledger and each project's
  log, hold a format version in SQLite's `PRAGMA user_version`. The
  format is unchanged and is version 1. A store at 0, written by
  v0.1.0, is stamped 1 by the first command that opens it; v0.1.0 never
  reads the field, so it keeps working on a stamped store.
- CLI: a store stamped higher than 1 fails every command that opens it
  with `StoreVersionNewer` (`path`, `found`, `known`), and a negative
  version with the store's own error. `status` gains `storeVersions`
  (`log`, and `ledger` when a ledger is read), the header values as
  read, and reports a newer or negative shared ledger as a finding
  without reading its rows, still exiting 0.
- Configuration: unchanged.
- Behaviour: opening the project log now takes its write lock briefly,
  as opening the ledger already did. `status` reads each store's version
  and rows from one snapshot.

## 0.1.0 (2026-11-24, tag only)

The first release, tagged at 1c564bd so that Waxwing and durable-effect
can run a fixed tarlatan while its development continues.

- Formats: the project log, the shared ledger, the target binding and
  the state files as of the assisted cycle (slices A1 and A2) and the
  dogfood cycles 1 to 4. The ledger has no schema version.
- CLI: `worktree create`, `session open`, `implement`, `review`,
  `correct`, `reject`, `status`, `step-ended` and `session close`.
  Every command prints the client's event stream as well as its result.
- Configuration: `projectId`, `stateDir`, `ownerCheckout`,
  `supervisor`, `ledgerDir`, `attributeAllowance` (none, or Waxwing's
  line), `pins` and optional `checkCommands`.
- Behaviour: no retry after an interrupted step; the reviewer sees the
  task but not the owner's findings files; only a review without
  findings allows `session close --finished`; pacing is not wired, so
  every launch needs `--waive`.
