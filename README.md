# tarlatan

![Two hands over a framed sketch on a dark table: one lifts the corner of the sheet, the other marks it with a red pencil, beside a book bound in tarlatan](docs/artwork/tarlatan.png)

Tarlatan is a supervisor for coding agents, in pre-release. It drives unmodified Claude Code and Codex CLIs through tranches of work on one repository. Within a tranche, one agent implements, a fresh and independent process reviews, and the implementer corrects if the review asks for changes, or if the reviewer stopped early and reported findings. Then the owner, the person tarlatan works for, approves the result before the next tranche starts. By default Claude implements and corrects. Codex reviews first and holds the final gate review. Claude reviews the rounds between, on the changes since the last review. The configuration's `clients` key and `session open`'s flags choose otherwise, and `"clients": { "reviewer": "codex" }` has Codex review every round. Codex can also implement and correct, so a target can run on Codex alone, with only a Codex pin in its configuration ("Running with Codex alone" in [How tarlatan works](docs/how-it-works.md)).

Tarlatan is an assisted supervisor: the owner starts and approves each tranche, and tarlatan enforces the loop inside the tranche. Tarlatan starts every step with fresh context and keeps durable checkpoints: after a crash or a restart, the log still shows every step, and the session can resume from the last one recorded. Tarlatan does not pace launches against the owner's subscription usage windows.

The website, [tarlatan.org](https://tarlatan.org), describes the project and how to try a tagged release. The [API reference](https://tarlatan.org/api/) documents every exported declaration in `src/` from its TSDoc. CI rebuilds both on each push to `main`. For the design in plain words, read [docs/how-it-works.md](docs/how-it-works.md).

## Status

Tarlatan runs the assisted cycle on one repository: the owner opens a session on a task file, Claude implements in a locked supervisor worktree, a reviewer reviews a snapshot of the result (by default Codex first and at the gate, Claude in the rounds between), Claude corrects up to twice by default, a limit the owner can raise with `rounds grant`, and the owner closes the session. Tarlatan itself never commits to a branch: the coordinator (the person or agent who runs tarlatan for the owner) commits the work, and the owner approves each push. Every `implement`, `review`, and `correct` launch passes through the usage ledger and the hold rules. Claude Code runs under a sandboxed editing profile with no permission-bypass flag. Since dogfood-1 (2026-11-22) tarlatan has run cycles on its own code; dogfood-4 renamed the project from foreman. Since dogfood-26 `tl check` runs the target's configured checks on the session's current tree and records which tree was checked and how. Since dogfood-27, with `checks` configured, `review` and `session close --finished` need a completed check or a waiver on the current tree.

Launch admission reads no usage, so every `implement`, `review`, and `correct` needs `--waive`; `task review` takes no waiver. Live tests L1 and L2 (2026-11-16) showed that tarlatan can read both clients' usage, but pacing on those readings is parked, and so is unattended operation (owner decision of 2026-12-25; "Someday" in [the backlog](docs/backlog.md)). The pacing rule is in the code, and "How pacing works" in [How tarlatan works](docs/how-it-works.md) describes it.

The owner ran the L3 permission tests on 2026-11-22. One of them failed when a commit from inside the sandbox succeeded; a later slice fixed the fault, and the test passed on rerun. L4 (crash and restart) would need the owner's accounts; it has not run and is parked with unattended operation. In this repository CI checks every push. Once CI passes on a commit pushed to `assisted`, `land.yml` fast-forwards `main` to the tested commit. The owner approves every push, with one standing exception for hosted checks ("The loop" in [Coordinating a session](docs/coordinating.md#the-loop)).

The record of each slice and cycle is in [the assisted-cycle plan](docs/plans/2026-11-19-assisted-cycle-plan.md). The plan of record is [the backlog](docs/backlog.md).

## Running it

[Coordinating a session](docs/coordinating.md) walks through a session in the order the commands run, with where each result is written and what to do about the common refusals.

Tarlatan reads a JSON configuration. It holds the project, its target checkout, the supervisor worktree, the state and ledger directories, the pinned client versions, the Bash check commands (the commands the agents may run in their sandbox) and any test commands. It may also set the client of each role and review round. An optional `checks` block lists what `tl check` runs: an optional `setup`, then at least one named command. Each has an argv and a time limit, and a command may set `stopOnFailure`. Each command runs with the owner's environment, less any `GIT_*` variable. To run one as CI does, start its argv with `env`, as in `["env", "CI=true", "bun", "run", "check"]`. One cycle, run from a terminal:

```sh
bun src/facade/main.ts --config <file> worktree create   # once per target
bun src/facade/main.ts --config <file> session open --tranche <id> --task <path>
bun src/facade/main.ts --config <file> implement --waive
bun src/facade/main.ts --config <file> review --waive --attest
bun src/facade/main.ts --config <file> correct --findings <file> --waive --attest
bun src/facade/main.ts --config <file> session close --finished --attest
```

When an implementer or corrector stops early, its final handoff can report `Work incomplete: <reason>` on its own line outside code blocks and quotes. An editor that finished its edits but could not run a check or a test says so in the handoff and does not write the marker. A clean run with that marker is recorded `Unclassified`, so the session cannot proceed to review or correction. Client failures and protected-path violations keep their outcomes, and deletions are still recorded. The reason is in the handoff file.

Between steps, the configured checks can be run on the session's current tree, or waived for it:

```sh
bun src/facade/main.ts --config <file> check [--again] [--follow]
bun src/facade/main.ts --config <file> check waive --note <reason>
bun src/facade/main.ts --config <file> await <opId>
```

`check` exports the current tree into the state directory. It runs the setup and then each command there, under the process-group holder that `tl-test` uses. It records how each command ended and how long it took, and publishes its output. Then it prints the outcome: `Passed`, `Failed` or `NotRun`. A check that the log records `Failed` and in which any command timed out prints `NotRun(TimedOut)`, even if another command failed, because that command never reached a verdict; the log still records it as `Failed`, as 0.3.4 did. A check the log records `NotRun`, such as one whose later command was lost, keeps its own reason even when a command timed out. A check that ran exits 0 whatever its outcome. `await <opId>` on a check, such as one started in the background, prints its end. `status` shows the check in progress, the latest check or waiver on the current tree, and the latest completed check or waiver there. With `checks` configured, `review` and `session close --finished` are refused with `CheckRequired` until a check of the current tree has ended `Passed` or `Failed` with no command timed out, or the owner has waived it; `--waive` and `--without-gate` do not skip this. See "The check gates" in [How tarlatan works](docs/how-it-works.md).

Before a session, a task file can be reviewed and ruled on:

```sh
bun src/facade/main.ts --config <file> task review [--client claude|codex] <task file> [--include <file>]...
bun src/facade/main.ts --config <file> task ruling add --task <task file> --text <text> [--supersedes <rulingId>] [--settles <opId>:<findingId>]...
bun src/facade/main.ts --config <file> task status <task file> [--json]
```

`task review` runs Claude or Codex on the task file. `--client` overrides the configuration's `taskReview.client`, which defaults to `codex`. Claude uses its session review's read-only profile. Codex uses its reviewer's home and login. Both briefs list paths cited in the task and its rulings that are outside the worktree or have a protected name as a component. The reviewer judges whether the implementer must read or change each path. `task ruling add` records an owner ruling on the task file's path, `T1`, `T2` and so on, which the next task review lists and `session open` copies into the session. `--settles` names a finding of a recorded task review that the ruling answers. `task status` shows the path's reviews, their clients and the rulings. When the task file's path has a task review or a ruling, or a review is required, `session open` prints, on stderr, the latest usable task review at the task's current digest, its client, the HEAD it was recorded at when that differs from the current one, and each finding no ruling settles. The optional `taskReview` configuration key has two required fields when present, `client` (`claude` or `codex`) and `required` (a boolean). `required: true` makes `session open` refuse a task with no usable review at its digest. A usable review from either client satisfies the requirement. The configured reviewer needs a pin, and `--client` refuses an override whose client has no pin.

`status` reports the session, holds and grants as JSON. For an open session it also shows the line: the position, each attempt's parent and whether it is on the current line, superseded, withdrawn or unfinished, and the corrections counted beside the limit. A correction that `retry` withdrew, or that a back-up superseded without `--keep-count`, is not counted. It shows a retry or back-up the session is held by too, with the last result's paths and messages or reason. Every attempt's start and end tree, and the tree a session opens on, are kept as commits on refs under `refs/tarlatan/<sessionId>/`, which `status` lists; `session close --finished` removes them. In a repository whose ref storage is not files, such as `reftable`, git documents no command that lists a dangling symbolic ref, so one under `refs/tarlatan/` may remain after the close, and `status` reports the listing as incomplete with the reason. Every command and its exits are in [`src/facade/README.md`](src/facade/README.md).

The reviewer runs in a controlled environment. Codex gets a set model, `gpt-6.2-sol` unless the configuration names another (`models.codex`, below), effort `medium`, no user configuration, no MCP server and no user skills. A configuration an administrator manages for the whole machine is the exception: Codex still loads its instructions or skills with fresh homes, so it is outside tarlatan's control. It runs in a home under the state directory, `<stateDir>/codex-home`, with `HOME` and `CODEX_HOME` pointed there and every `CODEX_*` and `OPENAI_*` variable removed. Each review's Codex rollout, which shows what the review loaded, is copied beside its other files and recorded in the log when it is found. When it is not, the log records why, the review's outcome stands, and `status` shows the missing rollout with its reason. The repository's vendored skills reach Codex through `.agents/skills`, a link to `.claude/skills`. The reviewer has its own login, which a Codex implementer or corrector shares, and which the owner makes once, in this order:

1. Run a Codex launch that gets past its rules: a `review` with work awaiting review, or an `implement` or `correct` whose editor is Codex, in an open session with the verified or an accepted Codex pin. It needs no `--waive`. In a fresh state directory it creates `codex-home`, `home/` and `codex/`, each mode 0700, and then stops with `CodexLoginMissing`, which prints the login command with the state directory filled in.
2. Run that command. It has this form:

   ```sh
   HOME=<stateDir>/codex-home/home CODEX_HOME=<stateDir>/codex-home/codex codex -c cli_auth_credentials_store=file login
   ```

   The failure is printed as JSON. When the state directory's path is valid Unicode with no apostrophe, `"`, `\` or control character, the displayed command is the line itself and can be pasted as shown. For any other path the displayed text may differ from the line, so take the decoded line from JSON, for example from the read-only `status` with `bun src/facade/main.ts --config <file> status | jq -r .codexLogin.command`. Don't type such a path by hand in single quotes: an apostrophe ends the quoting early. For a path with none of those characters you can also type the form above with the state directory in place of `<stateDir>`. Put each complete path in single quotes, as in `HOME='<stateDir>/codex-home/home'`, so the shell expands nothing in it. [`src/facade/README.md`](src/facade/README.md) has the details.

3. Run the same command again, with `--waive`, which the launch itself still needs under the current pacing policy.

Do not run the login command before step 1. The three directories would not exist, and Codex might create them with a mode other than 0700, which the home refuses. A Codex `review`, `implement` or `correct` refuses to run without the login. It also refuses when the configured Codex pin and model are neither `codex-cli 0.170.0` with `gpt-6.2-sol`, the pair the review and editing profiles were verified on, nor a pair the owner accepted (below). A Claude step (`--client claude`) needs neither: it checks only Claude's configured pin. `status` shows the home, the login, the pin check and each review's rollout.

### Accepting a new Codex version or model

Since v0.3.1 the owner can accept a Codex version other than the verified one without a code change. Since v0.3.2 the configuration can also choose the model every Codex launch runs, for a login that does not offer `gpt-6.2-sol`; v0.3.1 refuses a configuration that names `models` or an entry's `model`. The configuration names the model in `models.codex` and the accepted pair in `acceptedPins`:

```json
"pins": { "codex": "codex-cli 0.174.0" },
"models": { "codex": "gpt-6-sol" },
"acceptedPins": [
  {
    "client": "codex",
    "version": "codex-cli 0.174.0",
    "model": "gpt-6-sol",
    "note": "E1 and E2 passed on 0.174.0 with gpt-6-sol; record in probes/codex-0.174.0.md"
  }
]
```

The example shows only the keys that change. Set `pins.codex` inside your existing `pins` object and keep its other entries: a `pins` object without `claude` is refused when a Claude role is configured.

Whenever Codex launches, `models.codex` supplies the `-m` argument. The effort stays `medium`. Without `models`, or with `"models": {}`, it is `gpt-6.2-sol`, so a configuration written before reads as before. A model is 1 to 100 ASCII letters, digits, `.`, `-` and `_`. Its first character must be a letter or digit. A model that breaks this rule, another key under `models`, or a `models` that is not an object refuses the configuration with `ConfigUndecodable`. `models` is not part of the target binding.

The configured pin and model are judged as a pair. The pair passes the check that refuses an unverified pin, for Codex reviews, task reviews and editing alike, when it is the verified pair, or when an entry's `version` equals `pins.codex` and its `model` equals `models.codex`. An entry without `model` accepts its version with `gpt-6.2-sol` only, so an entry written before still means what it meant. The installed Codex must still print the pin exactly, or the step is refused with `PinMismatch`. Each entry holds exactly the three keys `client`, `version` and `note`, and may hold `model`, which follows the rule above. `client` is `codex`; Claude has no verified version to depart from, so a `claude` entry is refused. `version` reads as `codex --version` prints it: `codex-cli <major>.<minor>.<patch>`, with no leading zeros. A pre-release may follow after a `-`: one or more parts of ASCII letters or digits, separated by single dots, none of them empty, as in `codex-cli 0.175.0-alpha.2`. `note` follows the rules of a change's note: 1 to 500 code points on one line, at least one of them visible. Two entries with the same version and the same model are refused, an entry without `model` counting as one with `gpt-6.2-sol`; one version may be listed with several models. An entry may name the verified pair, which then shows as verified. Any of these faults refuses the whole configuration with `ConfigUndecodable`, and the reason gives the entry's index. `acceptedPins` is not part of the target binding, so adding or removing an entry leaves the binding as it is.

Nothing in tarlatan checks that a version or model was probed: an entry is the owner's word. A new model needs the probes as a new version does, since containment rests on what the pair does. Until a command runs the probe (planned for a later release), accept a pair this way:

1. Install the version.
2. Have the containment probes E1 and E2 run against it with the model, as the Codex editing design defines them (`docs/plans/2026-12-07-codex-editing-design.md`, "Probes still needed"). E1 runs both final argvs with a brief that lists its tools; E2 runs the containment script under the final argv and rendered profile. The scripts are not in this repository; the coordinator runs them by hand (`research/live/codex-editing-probe-2026-12-07.md` summarizes them).
3. Keep the record of both runs beside the configuration.
4. Add the entry, with `model` when it is not `gpt-6.2-sol` and a note that names the record.
5. Set `pins.codex` to the version and, for another model, `models.codex` to the model.

`status` shows each profile's pin beside its model (`configured`, `model`, `verified`, `verifiedModel`) and the pair's `trust`: `PinVerified`, `PinAccepted` with the note, or `PinUnverified`, which the command refuses. Read `trust`, not `matches`, to know whether a command will refuse: `matches` is `true` exactly when the pinned version equals the verified version, whatever the model and whatever `trust` says. An accepted pair at another version shows `matches: false`. An accepted pair at the verified version with another model shows `matches: true` and `trust: PinAccepted`. `CodexPinUnverified` names the pins alone, but the model counts too.

When Codex ends a run because the login does not offer the configured model, the outcome stays `Unclassified`, and the launch prints one line on stderr after its result. The line names the model and the fix: set `models.codex` to a model the login offers, and accept the pair after vetting it.

The cost a Codex step records holds the model passed to `-m`. A step with no cost record, because no turn completed, does not show it. The project log records no pin and no trust, so it cannot show afterwards whether a step ran under a verified pair or an accepted one. The configuration and the probe record are the only evidence for that.

### The Codex reviewer's temporary directory

Since v0.3.3, each Codex review, a session review or a task review, gets a fresh temporary directory under `<HOME>/.tarlatan/scratch`, and it is the only place the reviewer may write. Tarlatan therefore needs `HOME` set to launch a Codex review. Codex gets `TMPDIR`, `TMP` and `TEMP` set to it, `TMPPREFIX` set to `<tmp>/zsh` for zsh's here-documents, `XDG_CACHE_HOME` set to `<tmp>/cache`, `HOME` set to `<tmp>/home`, an empty directory made with mode 0700, since a tool such as Vitest writes under `$HOME`, and `xcrun_db` set to `<tmp>/xcrun_db`, the cache Xcode's tools (git or the `python3` shim) would otherwise try to create under `/tmp`. `CODEX_HOME` stays the reviewer's own Codex home. A tool whose cache ignores `XDG_CACHE_HOME`, such as Go's, needs its own variable, which the configuration may list:

```json
"reviewerCacheVariables": ["GOCACHE", "GOLANGCI_LINT_CACHE"]
```

Each listed name is set to `<tmp>/cache/<NAME>` for the reviewer, over any value tarlatan had. A name is 1 to 64 characters of `A-Z`, `0-9` and `_` and may not start with a digit. It may not be one of the variables the review sets itself, nor `HOME`, `CODEX_HOME` or `PATH`, nor start with `GIT_`, `CODEX_` or `OPENAI_`, which the reviewer's environment strips. A name may appear once. Anything else refuses the configuration with `ConfigUndecodable`, and the reason gives the name's index. Absent, the list is empty. It is not part of the target binding. v0.3.2 refuses a configuration that names it, so move the release clone and the wrapper to v0.3.3 first. The directory is removed after the review, or left and named on stderr when Codex may still be running. The Claude reviewer gets none of this.

### Test commands

The configuration may also name test commands, which the implementer and the corrector run on files they choose, through `tl-test`, inside their Bash sandbox. A run is the agent's own feedback and never a gate: the owner's check stays the gate. Each entry looks like this:

```json
"testCommands": [
  {
    "name": "unit",
    "command": ["bun", "--bun", "vitest", "run"],
    "files": ["test/**/*.test.ts"],
    "timeLimitSeconds": 300,
    "maxFiles": 50,
    "env": { "FREEZE": "1" },
    "writablePaths": ["/Users/me/.cache/bun"]
  }
]
```

- `name` is a lowercase letter followed by lowercase letters, digits and hyphens, unique in the list.
- `command` is an argv array, never a shell line. No word may be empty or hold a space, and each uses only letters, digits and `._/:=@+-`. The program may not be `git`, `curl` or `env`.
- `files` lists the patterns of files the agent may pass: relative, with no `..`, braces, `!` or extended glob, and not starting with `/`, `-` or a wildcard.
- `env` may not set `TMPDIR`, `TMP`, `TEMP`, `HOME`, `PATH` or a proxy variable in any case, or a `NODE_*` or `BUN_*` name other than `NODE_USE_ENV_PROXY`.
- `timeLimitSeconds` is a whole number from 1 to 540. `maxFiles` defaults to 50, and a runner that takes one script, such as plain `node`, sets 1.
- `writablePaths` must lie strictly under `~/.cache`, `~/Library/Caches` or `~/.bun/install/cache`, both as written and as real paths. The real path must stay under those names under your home directory's real path, so a cache root that is itself a link elsewhere is refused.
- `example` is optional: one file argument, such as `"test/greeting.test.ts"`, that the briefs show beside the command's call, as `e.g. <launcher> unit test/greeting.test.ts`. It must pass `tl-test`'s own argument check for this command. It must be non-empty, must not start with `-`, must be a plain relative path and must match one of this command's `files` patterns. Otherwise the configuration is refused, and the reason gives `testCommands[i].example` and why. The check reads the text only. It does not prove the file exists, is a regular file in the worktree, or selects a test: `tl-test` checks the file on disk when it runs, and the runner decides what runs. The example is not written to the launch file. An example is always a file in the repository, never a runner's own argument such as a Go import path; a Go command sets `passAs`, and its example is a `_test.go` file.
- `passAs` is optional: `"files"`, the default, passes the runner the files the agent names, or `"package"`, which passes each named file's directory instead, as `./<dir>` (`.` for a file at the worktree's root), once per directory in the order first named. `go test` given a `_test.go` file builds only that file, so a test that calls its package's code fails to build; given `./<dir>` it runs the package. The agent still names test files, and `tl-test` checks each one as before. `maxFiles` limits how many files the agent may pass, counted before they become directories. With `"package"`, a file whose directory holds `...` is refused (`package-pattern`), because Go reads `...` in a package path as a wildcard. Any other value refuses the configuration, and the reason gives `testCommands[i].passAs` and the value. A Go entry, for example, sets `"command": ["go", "test"]`, `"files": ["app/**/*_test.go"]` and `"passAs": "package"`. v0.3.5 and earlier refuse a configuration that sets `passAs`, so move the release clone first.

A malformed list refuses the whole configuration, and the reason gives the entry. Test commands are not part of the target binding. Each launch keeps its launch file, `<stateDir>/<sessionId>.<opId>.tl-test.json`, which records what that agent could run. The launch file holds each command's `passAs`, and `tl-test` reads it from there. This release's `tl-test` refuses a launch file without it and never reads a missing form as `"files"`. A normal launch writes the launch file and runs `tl-test` from the same release. An older `tl-test`, such as v0.3.5's, ignores `passAs` and passes the files themselves.

With test commands, `implement` and `correct` check before admission that each command's program is an executable file (a relative `PATH` entry such as `node_modules/.bin` is looked up from the worktree), that Node 26 or later is on the `PATH` of tarlatan's environment (a relative entry is looked up from tarlatan's own working directory), and that Node, `tl-test` and tarlatan's own files lie nowhere the agent may write. Node's version is read last, after its path has passed. These checks compare paths ignoring letter case, so on a case-sensitive volume they may refuse a path that was safe. They also compare each path's device and inode, and those of its parents, so another spelling of a directory, such as `/System/Volumes/Data/Users/...` for `/Users/...`, is refused as well. The worktree may not lie inside tarlatan's own checkout, the state directory, or the client's scratch area under `/private/tmp/claude-`, where `tl-test` will not run. After admission they make a fresh temporary directory under `~/.tarlatan/scratch` (mode 0700), write `<stateDir>/tl-test.sh` and `<stateDir>/tl-test.json`, and launch the client with its default Bash timeout raised to 600 seconds. The profile allows `<stateDir>/tl-test.sh` with arguments and lets the sandbox write the temporary directory and the `writablePaths`. Once the step has settled, tarlatan removes the temporary directory with Python's `shutil.rmtree`, after moving it to `~/.tarlatan/scratch/removed/`. A removal that fails or is skipped is one warning line on the command's error output. Without test commands, none of this happens.

Restrictions:

- The Bash tool's `PATH` may differ from the client environment's, since the client starts its shell from a snapshot. So preflight can pass a program the agent then cannot start, and the reverse.
- A step that crashes or is interrupted leaves its temporary directory in `~/.tarlatan/scratch`, named `<sessionId>.<opId>.<unique>`. Nothing removes it later; the owner removes it.
- Agent-run tests are claimed on macOS only. Linux launches are unverified.
- Network grants for test runs come in a later slice; a run has no network.

`back-up open|<opId> [--keep-count] --note <reason> --attest` returns the session to an earlier point. The worktree goes back to that point's kept tree. For a review it is the tree the review was given, and that review's findings become the session's findings draft again. For an implementation or a correction it is the tree the attempt left. The later attempts stay in the log as superseded. Their corrections are refunded unless `--keep-count` is given. The owner's rulings stay in force. `status` lists the targets a back-up may name in the state's `backUpTargets`.

A review normally follows an implementation or a correction. After a review that asked for changes, and before its correction, `review` may run again if the owner has overruled one of that review's findings. Since dogfood-56, `review` may also run again if a logged hand edit settles one of them and that settlement awaits a review. To settle a finding, log the edit with `change --by <who> --note <reason> --settles <reviewOpId>:<findingId> --evidence <text>`, which records that the edit fixes the finding. The ledger lists the finding as "settled" after a usable review of a tree that includes the edit, if tarlatan kept the tree at the end of that review and it is the tree the review was given. A settlement alone never makes a review pass and never allows `session close --finished`. Since dogfood-57 tarlatan can also give the reason a review did not count for an awaiting settlement. The reason concerns the last usable review on the current line that ran after the edit, and tarlatan can also give none. For example, tarlatan says so when the current tree is no longer the one that review saw. [Coordinating a session](docs/coordinating.md#findings) lists the four reasons, and the cases in which tarlatan gives none. `next` and `tl account` print the reason in their text, after "awaits a review", and `tl account` prints it after "awaiting a review" too. In the JSON of `status`, `next`, and `tl account` the reason is the key `notCounted`, which is absent when there is no reason.

## Design principles

- Decision-core architecture: a pure, total core of decisions with a thin shell around it. The CLI converts input and makes no decisions.
- TypeScript with Effect v4.
- Holds for quota, approval, uncertain operations and failures stay separate, and each is released only by its own event. Timers and notification timeouts never grant approval.
- No permission-bypass flags for either client.
- Agents may not edit protected instruction and git files.

## Architecture

![Concentric rings: Domain at the center, then Features and Format, Runtime, Program and Facade, with an arrow pointing inward](docs/diagrams/onion.svg)

Imports point inward. Domain imports nothing. Features and Format are the pure core and import only Domain. The drawing is generated by `docs/diagrams/onion.ts`; run `bun run diagram` after editing it.

## How it works

[How it works](docs/how-it-works.md) covers sequence diagrams for a tranche and a launch attempt, the hold states, pacing in plain words, and the current implementation. Each `src/` layer has a README linked from there. `bun run docs` builds the [API reference](https://tarlatan.org/api/) from the TSDoc in `src/`.

## Why not Ralph

A disposable trial of Ralph 2.12.0 preceded this design. Its cooperative review routing worked, but the trial could not establish supported resume of a suspended primary loop or recovery of an interrupted operation. Its default calls also pass each client's permission-bypass flags, and it is far larger than a sequential workflow needs (254 Rust files). Ralph was studied and none of it was copied. Details are in `docs/plans/2026-11-14-ralph-trial-results.md`.

## Layout

- `src/domain`: identifiers, roles, outcomes, observations, usage windows, policy, holds, events and the session.
- `src/features`: pure decisions: pacing, admission, holds, the session's phases, snapshot and worktree checks.
- `src/format`: decoders and encoders for client output, git listings, configuration and briefs.
- `src/runtime`: the Effect shell: SQLite stores, git, processes and files.
- `src/program`: wiring of Runtime capabilities into the commands.
- `src/facade`: the CLI; `main.ts` is its entry point.
- `test`: tests for every layer.
- `docs/plans`: the decision record, the design, the plans, the task files of each cycle and the reviews.
- `research/live`: the live tests of the clients (L1 to L3) and their results.
- `lint-fixtures`: files each house lint rule must reject; `tools/prose`: the prose check.
- `research/model`: bounded model checks of the design. `check3.py` covers holds and recovery. `check4.py` covers the usage ledger and the scheduler. `check5.py` covers the grant rules of revision 5. `check51.py` checks revision 5.1's grant rules against its own count of the provider's use, and `check52.py` covers revision 5.2's grant settling and periods. The checks back only the properties the design's claims ledger cites. Each has a mutation test and saved output.

## Development

Install dependencies with `bun install`. Then:

```sh
bun run check   # tsc, ESLint, size limits, format, and prose checks
bun run test    # vitest run
bun run diagram # rewrite docs/diagrams/onion.svg
bun run docs    # build the website into site/ and the API reference into site/api/
```

`check`, `test` and a warning-free `docs` must pass before a commit.

## Design and reviews

The spec of record is [docs/how-it-works.md](docs/how-it-works.md), `CHANGELOG.md`, and the decisions notes in `docs/plans` (files named `<date>-<subject>-decisions.md`, such as `2026-12-25-dogfood-41-decisions.md`). The original design, `docs/plans/2026-11-14-agent-supervisor-design.md`, has been a historical record since 2026-12-25; the admission contract and the implementation plan are beside it. The decision record and the Ralph trial results are in the same directory, along with prose reviews.

## License

MIT. See [LICENSE](LICENSE).
