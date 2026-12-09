# Running tarlatan v0.3.0 on a Codex-only machine

A setup guide for a Mac with Codex and no Claude, where tarlatan runs
from a clone of the public repository and the target repository never
leaves that machine. It assumes the reader has the [README](../README.md)
and [how it works](how-it-works.md) at the same tag. Every name in angle
brackets is yours to choose; `<id>` is a short project id such as `foo`.

## What you need

- Bun 1.4.5 (`bun --version`). Bun 1.3.6 crashes some of tarlatan's
  tests and is not supported.
- Codex at the verified pin. A Codex launch makes two checks before
  anything is staged. First, `pins.codex` in the configuration must be
  `codex-cli 0.170.0`, the verified version; any other configured pin
  refuses with `CodexPinUnverified`. Second, `codex --version` must
  print the configured pin; a different installed Codex refuses with
  `PinMismatch`. From v0.3.1 the first check also passes a configured
  pin the owner has accepted, while the second still requires the
  installed Codex to print that pin; see "A new Codex version (v0.3.1
  or later)" below.
- git, and `jq` for reading `status`.
- Node 26 or later on `PATH`, only if you configure `testCommands`.
- No Claude. A pin is required only for a client some role uses.

## 1. Tarlatan at the release

```
git clone --branch v0.3.0 https://github.com/Ethan826/tarlatan ~/tarlatan-release/v0.3.0
cd ~/tarlatan-release/v0.3.0 && bun install --frozen-lockfile
```

Leave this clone untouched: it is the release, and the wrapper below
refuses to run it at another commit or with changes.

## 2. The configuration

Save as `~/.config/tarlatan/<id>.json`, with absolute paths:

```json
{
  "projectId": "<id>",
  "stateDir": "/Users/<you>/<id>-state",
  "ownerCheckout": "/Users/<you>/<path to the repository>",
  "supervisor": { "path": "/Users/<you>/<id>-wt/work", "name": "work" },
  "attributeAllowance": { "rootLines": [] },
  "pins": { "codex": "codex-cli 0.170.0" },
  "checkCommands": ["<your build>", "<your lint>", "<your tests>"],
  "clients": {
    "implementer": "codex",
    "corrector": "codex",
    "reviewer": "codex"
  }
}
```

- `ownerCheckout` is the repository as you work on it. Tarlatan works in
  its own worktree (`supervisor`), and you land its work yourself.
- `reviewer: codex` makes Codex review every round on the whole tree.
  Every passing review is then a gate review, so a finished close needs
  no Claude review and no waiver. Do not set `review.between` to
  `claude` on this machine.
- `checkCommands` are the commands the editor may run in its sandbox.
  Optionally add a `checks` block (see how it works, "The check gates")
  to have `tl check` run them on an export of each tree before every
  review and finished close.

## 3. A wrapper

Save as `~/.config/tarlatan/tl-<id>` and make it executable. It refuses
a release clone at another commit, with changes, or without its
packages:

```bash
#!/usr/bin/env bash
set -euo pipefail
tl="$HOME/tarlatan-release/v0.3.0"
pin="$(git -C "$tl" rev-parse 'v0.3.0^{commit}')"
head="$(git -C "$tl" rev-parse HEAD)"
[ "$head" = "$pin" ] || { echo "tl-<id>: $tl is at $head, not v0.3.0" >&2; exit 3; }
[ -z "$(git -C "$tl" status --porcelain --untracked-files=all)" ] ||
  { echo "tl-<id>: $tl has changes" >&2; exit 3; }
[ -d "$tl/node_modules/effect" ] ||
  { echo "tl-<id>: run 'bun install --frozen-lockfile' in $tl" >&2; exit 3; }
exec bun "$tl/src/facade/main.ts" --config "$HOME/.config/tarlatan/<id>.json" "$@"
```

Run every `tl-<id>` launch with its output sent to a file (`> out.json
2>&1`): a launch prints one JSON result, and `--follow` copies the
client's stream to stderr.

## 4. The worktree and the login

```
tl-<id> worktree create
```

Write a task file for the first slice inside the repository (the editor
reads only its worktree). Then open a session and start the first
editing step:

```
tl-<id> session open --tranche <name> --task <path to the task>
tl-<id> implement --waive
```

In a fresh state directory this creates `codex-home`, `home/` and
`codex/` (each mode 0700) and stops with `CodexLoginMissing`, printing
the login command. Sign in with exactly that command, which for a plain
path reads:

```
HOME='<stateDir>/codex-home/home' CODEX_HOME='<stateDir>/codex-home/codex' codex -c cli_auth_credentials_store=file login
```

`tl-<id> status | jq -r .codexLogin.command` prints the same line. The
login is a file inside the state directory, outside your keychain, and
the editor's own commands cannot read it. Then run `tl-<id> implement --waive`
again.

## 5. The loop

```
tl-<id> task review <task file>               # optional, before session open
tl-<id> implement --waive
tl-<id> check                                 # if `checks` is configured
tl-<id> review --waive --attest
tl-<id> correct --findings <file> --waive --attest
tl-<id> session close --finished --attest
tl-<id> next                                  # what may run now, and why
```

Every Codex launch needs `--waive`: Codex's usage windows are not in the
pacing policy yet. Log any edit you make by hand in the worktree with
`tl-<id> change --by owner --note <reason>`, or the next command refuses
with `Drift`. An implement or correct that Codex finishes cleanly but
that changed `AGENTS.md`, `CLAUDE.md`, `.codex`, `.agents`,
`.gitattributes` or another protected name at any depth ends
`ProtectedPathChanged`, when the end snapshot was kept and the changed
paths could be read. Codex's own failure verdicts stay as they are, and
a comparison that cannot be read records `Unclassified`. Make such a
change by hand and log it. Since
v0.3.1 `.agents`, where Codex loads a repository's skills, is one of
them; a link there that the step leaves as it was is fine.

## A new Codex version (v0.3.1 or later)

v0.3.0 accepts only `codex-cli 0.170.0`, and its strict decoder
refuses a configuration that names `acceptedPins`. To run another Codex
version, the release clone and the wrapper must be at v0.3.1 or later:
clone that tag as in step 1 and put its tag in the wrapper in place of
`v0.3.0`. The steps above for v0.3.0 are unchanged.

Accepting a version is the owner's decision, and tarlatan does not check
it against a probe:

1. Install the version, so `codex --version` prints it.
2. Have the containment probes E1 and E2 run against it, as the Codex
   editing design defines them (its probe list, "E1. Both final argvs"
   and "E2. p2's script"). The scripts are not in the repository; today
   the coordinator runs them by hand.
3. Keep the record of both runs beside the configuration.
4. Add an entry naming the record in its note, and set the pin:

```json
"pins": { "codex": "codex-cli 0.174.0" },
"acceptedPins": [
  {
    "client": "codex",
    "version": "codex-cli 0.174.0",
    "note": "E1 and E2 passed; record in <id>-probes/codex-0.174.0.md"
  }
]
```

`tl-<id> status | jq '(.report // .).reviewProfile.trust'` then shows
`PinAccepted` with the note. The selector reads the profile under
`report` on a target with a project log, and at the top level in
`StateMissing`, before the first session. `PinUnverified` means the
launch will refuse. `matches` depends on version equality alone, so it
stays `false` here, where the accepted version is not the verified one;
an accepted model at the verified version shows `matches: true` beside
`PinAccepted`. The log records no pin, so it
cannot show later which steps ran under an accepted version; keep the
probe record.

## A login that does not offer the model (v0.3.2 and later)

Every Codex launch runs `gpt-6.2-sol` unless the configuration names
another model. Some logins do not offer it: on such a machine the first
`task review` ended `Unclassified` (GitHub #1). v0.3.2 and later read
`models.codex`; v0.3.1 refuses a configuration that names it, so put
v0.3.2 or later in the release clone and the wrapper first.

Then set the model and accept the (version, model) pair after vetting
it, as for a new version above: run E1 and E2 against the installed
version with that model, keep the record, and add an entry whose `model`
names it. `gpt-6-sol` passed E1 and E2 on Codex 0.174.0 at `medium`
(`research/live/gpt-6-sol-vetting-2026-12-09.md`):

```json
"pins": { "codex": "codex-cli 0.174.0" },
"models": { "codex": "gpt-6-sol" },
"acceptedPins": [
  {
    "client": "codex",
    "version": "codex-cli 0.174.0",
    "model": "gpt-6-sol",
    "note": "E1 and E2 passed with gpt-6-sol; record in <id>-probes/gpt-6-sol.md"
  }
]
```

An entry without `model` accepts its version with `gpt-6.2-sol` only,
so with `models.codex` set the launch is refused with
`CodexPinUnverified` until an entry names the pair. `status` shows
`model` beside `configured` and `verifiedModel` beside `verified` in
each profile. If Codex still ends a run because the login does not
offer the model, the outcome stays `Unclassified`, and the launch prints
one line on stderr after its result naming the model and the fix. The
cost a step records names the model it ran.

## Go caches and other tool caches in a review (v0.3.3 and later)

Before dogfood-33 the Codex reviewer could write nothing, so a review
whose checks ran `go test` or `golangci-lint` stopped incomplete: those
tools write a cache, and Go's default cache on macOS is
`~/Library/Caches`, outside the temporary directory. Now each Codex review
gets a fresh temporary directory, `$TMPDIR`, which is the one place it
may write, under `<HOME>/.tarlatan/scratch` (so tarlatan needs `HOME`
set). `XDG_CACHE_HOME` points into it, and so does each variable named in
`reviewerCacheVariables`, each at `<tmp>/cache/<NAME>`:

```json
"reviewerCacheVariables": ["GOCACHE", "GOLANGCI_LINT_CACHE"]
```

Each name is 1 to 64 characters of `A-Z`, `0-9` and `_`, starts with a
letter or `_`, and appears once. The variables the review sets itself
(`TMPDIR`, `TMP`, `TEMP`, `TMPPREFIX`, `XDG_CACHE_HOME`), `HOME`,
`CODEX_HOME`, `PATH` and any name starting `GIT_`, `CODEX_` or `OPENAI_`
are refused with `ConfigUndecodable`. The list is not part of the target
binding. The reviewer can no longer list its Codex home, which holds the
login.

## Known limits on this machine

- Secrets: an editor's commands can read your whole disk, `~/.ssh` and
  other credentials included. Tarlatan hides only its own Codex login.
  Keep work credentials out of that account's reach where you can.
- A test runner that needs a writable cache outside the worktree (a
  browser download, for example) cannot run under Codex in v0.3.0:
  `writablePaths` is refused with `WritablePathsNeedClaude`.
- `tl next` can say a Codex review or `task review` is allowed where the
  command then refuses on the pin or the login (CHANGELOG, "Known
  issues"); the command's own refusal is the authority. v0.3.1 fixes it.
- Codex runs `gpt-6.2-sol` at medium effort, the verified editing
  profile, with no network in the sandbox; since v0.3.2, the model
  `models.codex` names, at the same effort.
