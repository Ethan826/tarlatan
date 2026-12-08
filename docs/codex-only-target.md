# Running tarlatan v0.3.0 on a Codex-only machine

A setup guide for a Mac with Codex and no Claude, where tarlatan runs
from a clone of the public repository and the target repository never
leaves that machine. It assumes the reader has the [README](../README.md)
and [how it works](how-it-works.md) at the same tag. Every name in angle
brackets is yours to choose; `<id>` is a short project id such as `foo`.

## What you need

- Bun 1.4.5 (`bun --version`). Bun 1.3.6 crashes some of tarlatan's
  tests and is not supported.
- Codex at the verified pin: `codex --version` must print
  `codex-cli 0.170.0`. A Codex launch on any other version refuses with
  `CodexPinUnverified` before anything is staged.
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
with `Drift`. A step that changes `AGENTS.md`, `CLAUDE.md`, `.codex`,
`.gitattributes` or another protected name at any depth ends
`ProtectedPathChanged`; make such a change by hand and log it.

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
  profile, with no network in the sandbox.
