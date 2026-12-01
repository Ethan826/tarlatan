# Facade

See [how it works](../../docs/how-it-works.md).

May import: `domain`, `features`, `format`, `program`.

Per the [design](../../docs/plans/2026-11-14-agent-supervisor-design.md) ("Architecture"), this layer is the CLI. It converts input to commands and makes no decisions. It does not import Runtime, so it reaches the shell only through Program.

[`cli-arguments.ts`](cli-arguments.ts) reads the owner's words with `parseArguments`: `--config <path>` first, then one command of slices A1 and A2. [`cli-commands.ts`](cli-commands.ts) holds the commands it returns. Words it cannot read are a `UsageError`. The parser passes `--attest` on as given; Program refuses a handoff without it.

- `worktree create`
- `session open --tranche <id> --task <path>`
- `implement [--waive]`
- `review [--waive] --attest`
- `correct --findings <file> [--waive] --attest`
- `reject [--note <text>]`
- `status`
- `step-ended <opId> --grant <grantId>`
- `session close --abandoned|--interrupted|--unconverged [--note <text>]`
- `session close --finished --attest [--note <text>]`
- `ruling add --text <text> [--supersedes <rulingId>]`
- `overrule <findingId> --note <reason>`
- `rounds grant <n> --note <reason>`
- `retry --note <reason> --attest`
- `back-up open|<opId> [--keep-count] --note <reason> --attest`

`retry` (dogfood-8b) needs a note that is not blank and `--attest`; a missing `--attest` is a usage error. It prints the `StepRetried` it appended. When the restore is incomplete or unverified, Program appends that result and fails with `RetryHeld`, whose field is that event; the facade prints it on stderr with exit 1, as every failure, and decides nothing.

`back-up` (dogfood-8c) reads its first word as the target. The word `open` always means the open, as `BackUpToOpen`; any other word is decoded as an operation id, as `BackUpToAttempt`. A missing target, one that is not a slug, and a first word starting with `--` are usage errors. Then, in any order, come a note that is not blank, `--keep-count` and `--attest`; a missing `--attest` is a usage error. It prints the `BackedUp` it appended. A pre-check refusal prints `BackUpRefused`, and an incomplete or unverified restore prints `BackUpHeld` with the appended result, each on stderr with exit 1.

`ruling add`, `overrule` and `rounds grant` (v0.2.0) keep their text and note as given, line breaks included; one that is empty or only whitespace is a usage error, and so is a `--supersedes` that is not a ruling id (`R` and a positive integer). Each prints the event it appended as JSON, `RulingAdded`, `FindingOverruled` or `RoundsGranted`, as `reject` prints `HandoffRejected`. The count of `rounds grant` is decimal digits with no sign and no leading zero, at least 1 and within the safe integers; `02`, `+2`, `2.0` and anything else are usage errors. `--attest` goes only with `--finished`, so `session close --unconverged --attest` is a usage error. Program decides everything else.

A correction refused at the session's limit prints `CorrectionsExhausted` with the corrections counted and the limit; `rounds grant` lifts the limit by its count. The corrections counted (dogfood-8b) are not every correction launched: they are the corrections on the session's current line, every unfinished correction that `retry` did not withdraw, and those a back-up with `keepCount` superseded. A correction that `retry` withdrew never counts, and one a back-up superseded without `keepCount` is refunded, so a later round number can repeat. `status` shows the same count beside the limit in `report.line`. `session close --unconverged` then ends a session whose review still asks for changes at the limit, instead of `--abandoned`.

The usage text printed with a usage error ends with the owner's rule for a launch that does not return after its client exited. A process the client started still holds its output, and tarlatan never signals, so the owner interrupts tarlatan and then runs `status`, `step-ended` and `session close --interrupted`.

[`cli.ts`](cli.ts) holds `main`. For every command but `status` it builds the production context in Program from the configuration file and tarlatan's environment, calls the one Program function the command names, and prints the result as JSON on stdout or the failure on stderr. The exit status is 0 on success, 1 when the command failed and 2 on a usage error. `step-ended` is built with Program's `stepEndedProduction`, which opens only the log and the lock, and `session close --abandoned | --interrupted | --unconverged` with `exitProduction`, which also opens the ledger. Both run on the state directory's recorded target, so these exits stay reachable when the configuration names another target or a layout that breaks a rule (batch review B04, focused review finding 2). Neither prepares git's private `HOME`, so a contaminated home does not block them (re-review R02). Every other command is built with `production`, which refuses such a configuration and refuses an unusable git `HOME` with `GitHomeRefused`. Every command but `status` creates a missing state directory, and a command that opens the ledger creates a missing ledger directory, each with mode 0700, when its parent exists. A symbolic link to a directory is followed, as the layout check follows it. The command fails with `StoreDirectoryParentMissing` when the parent is missing too, and with `StoreDirectoryRefused` when the resolved path is not a directory. A dangling symbolic link still fails with `LayoutRefused`.

## The status output contract

For `status`, `main` calls Program's `productionStatus`. It opens the state read-only, takes no lock, writes nothing (SQLite's `-shm` coordination file may change, by the owner's ruling on B11) and reports what is broken beside whatever it can read (re-review R03). It prints one JSON object on stdout and exits 0, whatever it found. It exits 1, with the failure on stderr, only when the configuration cannot be read or decoded, the project log or the ledger cannot be read, or the project log is stamped with a format version this release does not read (`StoreVersionNewer` for a newer one: above 2, the log's known version). A ledger stamped that way is a finding instead, because another project's newer release may share it. It exits 2 on a usage error, like every command.

The object is one of two:

- `StateMissing`, when the configured state directory has no project log: `stateDir`, `logPath`, `findings`, and the reviewer's checks, which need no log: `reviewProfile`, `codexHome` and `codexLogin`, as described below.
- `ProductionStatusReport`, with nine fields: `findings`, `target`, `inForce`, `gitHome`, `codexHome`, `codexLogin`, `report`, `checkCommands` and `storeVersions`. `storeVersions` holds each store's format version as its header reads, never stamped by status: `{"log": 1, "ledger": 0}`, or `{"log": 1}` when no target is in force or no ledger file is found. 0 means a store v0.1.0 wrote that no command has opened since. The log reads 1 until the first append holding an event v0.1.1 does not decode (today a usable review's `FindingsRecorded`, the `RulingAdded` and `FindingOverruled` of `ruling add` and `overrule`, the `RoundsGranted` of `rounds grant`, the `SnapshotKept` of `session open` and of every launch, the events of `retry`, a review's `ReviewRolloutRecorded` or `ReviewRolloutMissing`, or the `SessionClosed` of `session close --unconverged`) raises it to 2; both are read, and neither is a finding.

`findings` lists each problem status found, in this order, and is empty when there is none:

- `ConfiguredLayoutRefused` with `reasons`: the configured layout breaks a rule or a path in it cannot be resolved (batch review B05).
- `TargetBindingUnreadable` with `binding` and `reason`: the state directory's binding cannot be read or decoded (batch review B04).
- `RecordedLayoutRefused` with `binding` and `reasons`: the recorded target's layout, with the state directory, breaks a rule.
- `StoreVersionNewer` with `path`, `found` and `known`: the ledger of the target in force is stamped by a newer release, above the ledger's known version, 1, which `known` gives. Status reads none of its rows, so `report.ledgerFound` is false and holds that rest on ledger rows are absent; `storeVersions.ledger` shows the version found.
- `LedgerVersionInvalid` with `path`, `found` and `reason`: the ledger is stamped below 0, which no tarlatan release writes, and is treated the same way.

`target` compares the binding with the configuration: `TargetUnbound` when no binding is recorded, `TargetBound` when they agree, `TargetMismatch` with each difference, or `TargetUncompared` when the binding is unreadable or a configured path cannot be resolved. A mismatch is shown, never refused.

`inForce` is the target status ran on. `RecordedInForce` and `ConfiguredInForce` hold that target in `binding`. `NoTargetInForce` means status ran on no target and did not guess a replacement. It then leaves the ledger unread, so `report.ledgerFound` is false and the holds come from the log alone, and it runs no git command.

`gitHome` is `GitHomeUsable` or `GitHomeRefused` with every reason (batch review B02). Status judges the home from a reading and never makes it.

`codexHome` is the reviewer's own home, `<stateDir>/codex-home` (dogfood-9): `CodexHomeUsable`, or `CodexHomeRefused` with every reason, a home not yet made included. Status judges it from a reading and never makes it. `codexLogin` is `CodexLoginPresent` or `CodexLoginMissing` with the command that makes the login; status finds the file by `lstat` and never reads it. `report.reviewProfile`, or `reviewProfile` in `StateMissing`, holds the configured Codex pin beside the version the review profile was verified on, with `matches` true when they are equal. `report.rollouts` lists each review of the open session with its rollout. A review can succeed while its rollout is missing: the rollout is copied only when it is found, and its absence never changes the review's outcome. A recorded one is `RolloutOnRecord`, with the copy's path, its digest and `intact`, false when the copy no longer has that digest. A missing one is `RolloutMissingOnRecord` with the reason, and a review that recorded neither is `RolloutNotRecorded`.

## The reviewer's login

`review` runs Codex in a home tarlatan provisions, with its own login, so a review's token refresh never touches the owner's own Codex login. The owner makes that login once, and tarlatan never runs `codex login` or `logout`. The order matters, because the login command needs the three directories that only `review` makes:

1. Run a `review` that gets past its rules: an open session with work awaiting review and the verified Codex pin. It needs no `--waive`, because the home is prepared before the launch is admitted. In a fresh state directory it creates `<stateDir>/codex-home`, `home/` and `codex/`, each mode 0700, judges them, and then fails with `CodexLoginMissing`, because the login does not exist yet. A review the rules refuse stops before the home is touched and creates nothing.
2. Run the login command. It has this form:

   ```sh
   HOME=<stateDir>/codex-home/home CODEX_HOME=<stateDir>/codex-home/codex codex -c cli_auth_credentials_store=file login
   ```

   `CodexLoginMissing` is printed as JSON on stderr, as every failure is, and its `command` field holds the line. When the state directory's path is valid Unicode with no apostrophe, `"`, `\` or control character, JSON shows the line exactly as it is, and the displayed value can be pasted. For any other path the displayed value may differ from the line. Then take the decoded line from JSON, for example with `jq` from `status`, which reports the same line in `codexLogin.command` while the login is missing, writes nothing and arms or spends no waiver:

   ```sh
   bun src/facade/main.ts --config <file> status | jq -r .codexLogin.command
   ```

   For a path with an apostrophe, `"`, `\` or control character, use this decoded line: single quotes typed by hand break at an apostrophe. For a path with none of them, you can also type the form above with `<stateDir>` replaced by the state directory. Put each complete path in single quotes, as in `HOME='<stateDir>/codex-home/home'`, so the shell expands nothing in it.

3. Run `review` again, with `--waive`: the launch itself still needs one under the current pacing policy. `CodexLoginMissing` is a refusal, so it expires a waiver that was already armed in the log; a `--waive` given to step 1 is not armed yet, because the home is prepared before the launch is admitted.

Running the command before step 1 is not supported: the directories would not exist, and whatever Codex creates is not guaranteed to be 0700, which `CodexHomeRefused` then reports. Until the login exists, `review` fails with `CodexLoginMissing`, which prints the line with the state directory filled in. A path that holds a space, an apostrophe or another character the shell interprets is in single quotes in the line, so the decoded line can be run as it is. The text on stderr can be run as shown when the path is valid Unicode with no apostrophe, `"`, `\` or control character (step 2). The login must be a regular file of its own; a link, a FIFO, a hard link to another file such as the owner's `~/.codex/auth.json`, or a login reached through a linked `codex/` counts as missing. It also fails with `CodexPinUnverified` when the configured Codex pin is not `codex-cli 0.170.0`, the version the review profile was verified on, and with `CodexHomeRefused` when the home is a link, belongs to another user, has a mode other than 0700, or holds a global `AGENTS.md`, `AGENTS.override.md`, `config.toml`, a `skills` directory under `codex/`, or anything under `home/.agents` or `home/.codex`. A forbidden entry that tarlatan cannot inspect, for example in a `codex/` it may not search, is refused as uninspected, with the failure. Tarlatan never clears the home; the owner removes what it names.

`report` is the status report described in Program's README: the session state, each incomplete attempt with its grant, the holds, the armed waivers, the pin checks, the worktree check, report and brief integrity, the coverage statement and the advisory process evidence. It is read from the configured state directory's log whatever the findings are. The worktree check runs git only when a target is in force, `findings` is empty and the home is usable. Otherwise `report.worktree` has `passed` false and a `detail` that ends in "worktree check skipped". Since dogfood-8 `report.keptRefs` lists every ref under `refs/tarlatan/` by session, each with its commit's tree (none for a ref that points at no commit) and an `orphan` mark for a ref no `SnapshotKept` names, and `report.noKeptEndTree` lists every attempt of the open session with no kept end tree, finished, interrupted, attested ended by the owner or still running. The listing runs under the worktree check's conditions; otherwise `report.keptRefs` is `KeptRefsSkipped` with a `reason` that ends in "ref listing skipped", and status still exits 0. In a repository whose ref storage is not files, such as `reftable`, `report.keptRefs` is `KeptRefsIncomplete`: the refs status could list, and a `reason` saying that a dangling symbolic ref may be missing, since git there lists no ref that resolves to no object; status still exits 0 (review 3 F3). When `session close --finished` committed its close and could not delete every kept ref of the session, it prints `KeptRefsRemain` with those refs on stderr and exits 1. It deletes every ref it could list and does not fail on an incomplete listing alone, so on such a backend a dangling symbolic ref of the session may remain.

Since dogfood-8b `report` also holds `line` and `heldRestore`. Both are none when no session is open. `report.line.position` is the operation id of the attempt the line stands at, none for the open tree. `report.line.attempts` lists every attempt in log order. Each entry gives its `opId`, its `parent` (none for the open tree) and its `standing`: `OnCurrentLine`, `Superseded`, `Withdrawn` or `Unfinished`. `report.line.corrections` is the corrections counted, as above, and `report.line.limit` is the limit with every grant. `report.heldRestore` is the retry or back-up request the session is held by. Its `request` is the `RetryRequested` or `BackUpRequested`. Its `last` result is none when no result was appended. Otherwise it is a `RetryIncomplete` or `BackUpIncomplete` with the restore's `paths` and `messages`, or a `RetryUnverified` or `BackUpUnverified` with its `reason`. While a restore is held, `status`, the same command again and one close are the only commands allowed; every other command is refused with `RestoreHeld`. For a held back-up, the same command names the same target and `--keep-count`. Since dogfood-8c `report.state.session.backUpTargets` lists the open session's back-up targets, the open first, then each usable finished attempt on the current line, oldest first. A target whose tree was not kept is listed too; `report.noKeptBackUpTree` names each such target, which `back-up` refuses with `NoKeptTree`: the open when this session kept no open tree, a review whose start tree was not kept, or an implementation or correction whose end tree was not kept. `report.noKeptEndTree` still lists the attempts with no kept end tree, so a review whose start was kept appears there but not in `report.noKeptBackUpTree`.

`checkCommands` lists the check commands the configuration names, in its order, and is empty when it names none.

[`main.ts`](main.ts) is the entry. Run tarlatan as `bun src/facade/main.ts --config <path> <command>`, with one of the commands above. It passes the words after the script's path and tarlatan's environment to `main`, then exits with the status `main` returns: 0, 1 or 2 as above. Following the owner's ruling of 2026-11-19, it may reference the `process` global only as `process.argv`, `process.env` and `process.exit`, and it may run an Effect only through one awaited `Effect.runPromise`. `tl-test.ts`, below, has the same two limits; they are the only entries. The process gate (`test/runtime/git-process-gate.test.ts`) and a named lint exception in `eslint.rules.js` enforce those limits. [`process.d.ts`](process.d.ts) declares the members of the global that the entries and `tl-test`'s two Runtime modules use, and no others.

## `tl-test`

[`tl-test.ts`](tl-test.ts) is the second entry: the runner an agent calls to run one configured test command on files it names ([the agent-run tests design](../../docs/plans/2026-11-30-agent-run-tests-design.md), "The runner, `tl-test`"; dogfood-10). Since dogfood-11, `implement` and `correct` launch it when the configuration names test commands: the agent calls `<stateDir>/tl-test.sh <name> <file>...`, a launcher that unsets every `NODE_*` and `BUN_*` variable and runs Node, by absolute path, on this script and `<stateDir>/tl-test.json`. The profile allows that launcher with arguments and nothing else of `tl-test`. Run it with Node by absolute path, never with Bun, which would load `bunfig.toml` and `.env` from the current directory into it (A5):

```sh
node <release>/src/facade/tl-test.ts <launch file> <name> <file>...
```

The launch file's path comes first, at a fixed position (D3). It is JSON, `{ worktree, tmpDir, testCommands }`, each test command `{ name, command, files, env, timeLimitSeconds, maxFiles }`. Any argument after the launch path that begins with `-` is refused as `extra-flag` before the launch file is read, and no name is `no-arguments`. `tl-test` reads nothing from its current directory. It refuses to start when the real path of the launch file, the temporary directory, the worktree or its own script lies under `/private/tmp/claude-`, the client's default writable area. The launch file's and the script's are checked before the launch file is opened. A launch file that is not a regular file, such as a FIFO, does not start, and `tl-test` does not wait on it. No word of a command may be empty, and a launch with a file pattern picomatch cannot compile, such as one longer than 65,536 characters, does not start.

Each file must be a plain relative path (components of `A-Z a-z 0-9 . _ -`, no `.` or `..`, no doubled slash), must not begin with `-`, must match one of the command's patterns (picomatch, dotfiles not matched by wildcards), and must be a regular file in the worktree with no symbolic link on its path. The command runs as `command ++ files`, with no shell, in the worktree. Its environment is `tl-test`'s own less every `NODE_*` and `BUN_*` variable, plus the command's `env`. `TMPDIR`, `TMP` and `TEMP` hold the path of a directory made for the run. Its stdout and stderr go to an output file there, and its stdin is `/dev/null`. The run is bounded by the command's time limit; Runtime's README describes the process group, the holder and the graces.

`tl-test` prints the output's last 60 lines, each prefixed `| `, and then one result line last, and exits with the outcome's code. The printed tail takes at most 16 KiB with its prefixes and line breaks; the first line may be cut at its start. A control or format character prints as `?`, as do the line and paragraph separators. Carriage returns and escapes are control characters; bidirectional overrides are format characters. So no output can move the cursor over a prefix or a result line.

| Outcome | Result line | Exit |
|---|---|---|
| Passed | `tl-test <name>: PASSED in <s>s` | 0 |
| Failed | `tl-test <name>: FAILED (exit <n>) in <s>s`, with `, possibly <SIG>` after `<n>` above 128 | 1 |
| Killed | `tl-test <name>: KILLED (signal <SIG>)`, `KILLED (the run's holder died before reporting)`, or `KILLED (the run's group did not end after SIGKILL)` | 2 |
| Timed out | `tl-test <name>: TIMED OUT after <limit>s` | 3 |
| Refused | `tl-test <name>: REFUSED: <reason>: <argument>` | 4 |
| Did not start | `tl-test <name>: DID NOT START: <reason>` | 5 |
| Interrupted | `tl-test <name>: INTERRUPTED (signal <SIG>)` | 6 |
| Result not delivered | none: stdout did not take the result line | 74 |

`<s>` is the elapsed time in seconds to one decimal place, measured on the monotonic clock, as are the time limit and the graces. `<SIG>` after an exit above 128 is the platform's name for that signal number, such as SIGXCPU for 152. `tl-test` exits 74, result not delivered, instead of the outcome's code when a write to stdout fails with an error other than a temporary EAGAIN, EWOULDBLOCK or EINTR, or when stdout has not taken the tail and the result line within 30 seconds in all (R4). TIMED OUT needs the limit's SIGTERM to have reached the group; when it could not, the holder was already gone and the line names the holder. The last KILLED line means `tl-test` sent SIGKILL but Node never reported the holder's exit, so the group may still be alive. A line names no command (`tl-test:`) when it was refused before a name was read. INTERRUPTED takes precedence over every other outcome when `tl-test` received SIGTERM, SIGINT or SIGHUP before the line was printed, even while stdout was full and the tail waited; `tl-test` then ends the group and exits 6 without raising the signal again. The outcome is fixed once `tl-test` starts writing the result line: the group has already ended by then, so a signal received after that point changes neither the line nor the exit code (owner's ruling R7). The 30-second bound covers a pipe or socket as stdout. A terminal as stdout is outside what `tl-test` supports, since the client always captures a Bash call's output through a pipe: Node writes to a terminal synchronously, so a terminal its user has paused can hold `tl-test` past 30 seconds (R7). The result is the agent's own claim: the agent can put any code in a file a pattern allows, and anything `tl-test` prints can be forged from inside the sandbox.

The design's other commands (`approve`, `reconcile`, `waive`, `release`, `release-protected`, `adopt`, `restore` and `run`) are not built.
