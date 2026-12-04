// Test harness for the production composition (plan "Injected
// capabilities"; batch review B02 to B10): a disposable layout with an
// owner repository, a state directory, a ledger directory and a
// configuration file, and the CLI's `main` run over it exactly as the
// entry runs it. The clients are fake executables on the PATH the test
// passes as tarlatan's environment: `claude` and `codex` answer
// `--version` with the pins, record their argv and what they were given,
// run an optional shell action in their working directory, and print a
// recorded-shape successful run; `codex` also writes its rollout under
// its `CODEX_HOME`. `openedSession` first gives the state directory the
// reviewer's Codex home with a stand-in login (dogfood-9), as the owner's
// one-time login would; a fresh layout has none, so a command refused
// for its layout leaves the state directory empty (finding F10), and
// `openedSessionWithoutHome` leaves the home to the test. No live client
// runs.

// The fake clients of the production harness: `claude` and `codex`
// executables that answer `--version` with the pins, record their argv and
// what they were given, and print a recorded-shape successful run; and the
// end-to-end time budget `endToEndMillis`.
import { Array as Arr } from "effect"
import { chmodSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  codexCompletedLines,
  codexThreadId,
} from "../fixtures/clients/codex-events.ts"
import { cleanReviewMessage } from "../fixtures/clients/codex-review-clean.ts"
import {
  rolloutDateDirectories,
  rolloutName,
  rolloutText,
} from "../fixtures/clients/fake-client.ts"

/** Owner read, write and execute; group and others read and execute. */
export const executableMode = 0o755

/** A heredoc body that prints `lines`, one per line. */
export const printed = (lines: ReadonlyArray<string>) =>
  `cat <<'TARLATAN_EOF'\n${lines.join("\n")}\nTARLATAN_EOF\n`

/**
 * The time budget of one end-to-end test, in milliseconds: every test that
 * runs the CLI's `main` or `productionStatus`, here and in the facade's
 * status tests (dogfood-6e, owner ruling of 2026-11-27). Each runs CLI
 * commands, each with git, SQLite and process starts, which take more
 * than vitest's default 5 seconds on a loaded machine; a lone `status`,
 * with one `ps -A` and SQLite reads, passed 5 seconds under a load
 * average of 75 to 200. It is the ceiling for every test budget; a
 * larger one goes to the owner.
 *
 * What it bounds, counted from the code: the longest test of this kind
 * when the machine is idle, production-status-findings' "a refused
 * configured layout is a finding beside the session, its attempt and its
 * evidence", makes 45 git starts and 3 `ps -A`: the layout's repository
 * (4: `init`, two `config`, a commit), `worktree create` (11: two
 * `rev-parse`, the attribute check's `ls-tree` and two `config`, the
 * branch probe, `worktree add` and four identity `rev-parse`), the
 * startup check of `session open`, `implement` and the first `status`
 * (10 each: the worktree listing, two identity `rev-parse`, the attribute
 * check's three, `rev-parse HEAD` and the attribute check of the base
 * again), and the second `status`, whose check the refused layout skips
 * (none); one `ps -A` in the client's start and one in each `status`.
 * Besides those, five client `--version` reads and one fake client
 * launch. Since dogfood-8 the same test makes 94 git starts: `session
 * open` keeps its tree (16: the two attribute checks, the snapshot,
 * `symbolic-ref`, `commit-tree` and `update-ref`), `implement` keeps its
 * start and its end (32), and the first `status` lists the kept refs (one
 * `for-each-ref`; the second skips it with its worktree check). Idle
 * duration before dogfood-8: 4,565 ms, measured by the
 * coordinator on 2026-11-28 at a load average of about 3; not yet
 * measured since. Under load averages of 39 to
 * 145 the slowest test of this kind, production-profile's "configured
 * check commands reach the profile and the brief alike", took
 * 55,242 ms (idle 2,201 ms); that headroom is with the owner.
 */
export const endToEndMillis = 60_000

/** The pins the fake clients print. */
export const pins = {
  [Clients.Claude]: "2.1.328 (Claude Code)",
  [Clients.Codex]: "codex-cli 0.170.0",
}

/**
 * The fake `claude`: records argv and the bytes of the `--settings` file, then
 * succeeds.
 */
export const fakeClaude = [
  "#!/bin/sh",
  `if [ "$1" = "--version" ]; then echo '${pins[Clients.Claude]}'; exit 0; fi`,
  'echo ran >> "$FAKE_RECORD/claude-launches"',
  'printf "%s\\n" "$@" > "$FAKE_RECORD/claude-argv"',
  'settings=""',
  'while [ $# -gt 0 ]; do if [ "$1" = "--settings" ]; then ' +
    'settings="$2"; fi; shift; done',
  'cat "$settings" > "$FAKE_RECORD/claude-settings-received"',
  'if [ -n "$FAKE_EDIT" ]; then sh -c "$FAKE_EDIT"; fi',
  printed(claudeSuccess.lines),
].join("\n")

/**
 * The directory under `CODEX_HOME` where the fake `codex` writes its rollout,
 * as Codex does.
 */
const rolloutDirectory = `sessions/${Arr.join(rolloutDateDirectories, "/")}`

/**
 * The fake `codex`: records its argv and the environment variables the
 * reviewer's environment governs, writes `$FAKE_MESSAGE`, or else a clean
 * review, to its `--output-last-message` file, and writes the rollout of
 * its thread under `$CODEX_HOME/sessions/...` (dogfood-9).
 */
export const fakeCodex = [
  "#!/bin/sh",
  `if [ "$1" = "--version" ]; then echo '${pins[Clients.Codex]}'; exit 0; fi`,
  'echo ran >> "$FAKE_RECORD/codex-launches"',
  'printf "%s\\n" "$@" > "$FAKE_RECORD/codex-argv"',
  'env | grep -E "^(HOME|CODEX_HOME|CODEX_[A-Z_]*|OPENAI_[A-Z_]*)=" | ' +
    'sort > "$FAKE_RECORD/codex-env"',
  'out=""',
  'while [ $# -gt 0 ]; do if [ "$1" = "--output-last-message" ]; then ' +
    'out="$2"; fi; shift; done',
  'if [ -n "$FAKE_MESSAGE" ]; then printf "%s" "$FAKE_MESSAGE" > "$out"; fi',
  `if [ -z "$FAKE_MESSAGE" ]; then cat > "$out" <<'TARLATAN_EOF'\n` +
    `${cleanReviewMessage}TARLATAN_EOF\nfi`,
  `mkdir -p "$CODEX_HOME/${rolloutDirectory}"`,
  `cat > "$CODEX_HOME/${rolloutDirectory}/${rolloutName(codexThreadId)}" ` +
    `<<'TARLATAN_EOF'\n${rolloutText(codexThreadId)}TARLATAN_EOF`,
  printed(codexCompletedLines),
].join("\n")

export const script = (path: string, text: string) => {
  writeFileSync(path, text)
  chmodSync(path, executableMode)
}
