// Shared steps of the inherited-pipe tests: the watch and poll times, the
// marker paths of a descendant that holds the pipe, and the script it runs.
// Split from inherited-pipe.test.ts; its full header is in
// inherited-pipe.test.ts.
import { Array as Arr, Effect } from "effect"
import type { SessionContext } from "../../src/program/session-context.ts"
import type { RunningClient } from "../../src/runtime/client-launch.ts"
import { startRealClient } from "../runtime/client-start.ts"
import { type Harness } from "./session-harness-types.ts"

/**
 * How long the command is watched after the leader exited, to see that it still
 * waits, in milliseconds.
 */
export const watchMillis = 400

/**
 * The bound on every wait in these tests, in seconds, and so the longest
 * the descendant waits for its release before it ends on its own.
 */
export const waitBoundSeconds = 15

/**
 * The poll interval of the bounded waits and of the descendant's checks for its
 * release file, in milliseconds.
 */
export const pollMillis = 100

/**
 * Milliseconds in a second, for the descendant's `sleep`, which takes seconds.
 */
const millisPerSecond = 1_000

/**
 * What the descendant writes in its done marker when the release file let it
 * end.
 */
export const releasedText = "released"

/**
 * What the descendant writes in its done marker when it ended on its own, never
 * released.
 */
const expiredText = "expired"

/** The descendant's script, next to the markers in the harness directory. */
export const descendantPathOf = (harness: Harness) =>
  `${harness.dir}/descendant.sh`

/** The descendant's pid, which it writes as it starts. */
export const startedPathOf = (harness: Harness) =>
  `${harness.dir}/descendant-started`

/** The file whose existence lets the descendant end. */
export const releasePathOf = (harness: Harness) =>
  `${harness.dir}/descendant-release`

/**
 * Whether the descendant was released or expired, which it writes just before
 * it ends.
 */
export const donePathOf = (harness: Harness) => `${harness.dir}/descendant-done`

/** The done marker's text as it is written, renamed into place whole. */
const doneDraftPathOf = (harness: Harness) =>
  `${harness.dir}/descendant-done.draft`

/**
 * The descendant's lines that record `text` as what ended its wait, in the done
 * marker, whole, and end it.
 */
const endsWith = (harness: Harness, text: string) =>
  `    echo ${text} > "${doneDraftPathOf(harness)}"; mv ` +
  `"${doneDraftPathOf(harness)}" "${donePathOf(harness)}"; exit 0`

/**
 * The descendant: reads the clock and sets its deadline `waitBoundSeconds`
 * ahead, and only then writes its pid, so the deadline cannot start later
 * than the test learns of it (dogfood-6e, correction 2, finding F2). Then,
 * keeping the inherited stdout open and never writing to it, it checks
 * every poll interval, sleeping in between, for the release file and then
 * whether the deadline has passed. It accepts the release only if a fresh
 * clock read, taken after it has seen the release file, is still before
 * the deadline; otherwise it records the expiry (dogfood-6f, finding F2).
 * So a release file written after the deadline never counts, even when
 * the shell was descheduled between any two of its checks. The check that
 * ends the wait writes its condition, `expired` or `released`, to the done
 * marker at that moment.
 * Every `date`, `sleep` and `mv` it starts ends before the next step, so
 * nothing it starts outlives it.
 */
export const descendantScript = (harness: Harness) =>
  Arr.join(
    [
      `end=$(( $(date +%s) + ${String(waitBoundSeconds)} ))`,
      `echo $$ > "${startedPathOf(harness)}"`,
      "while :; do",
      `  if [ -e "${releasePathOf(harness)}" ]; then`,
      `    if [ "$(date +%s)" -lt "$end" ]; then`,
      `  ${endsWith(harness, releasedText)}`,
      "    fi",
      endsWith(harness, expiredText),
      "  fi",
      `  if [ "$(date +%s)" -ge "$end" ]; then`,
      endsWith(harness, expiredText),
      "  fi",
      `  sleep ${String(pollMillis / millisPerSecond)}`,
      "done",
      "",
    ],
    "\n",
  )

/**
 * The leader's script: start the descendant in the background, where it
 * inherits stdout, then exit at once. The leader's exit does not close
 * the pipe, because the descendant still holds it.
 */
const leaderScript = (harness: Harness) =>
  `/bin/sh "${descendantPathOf(harness)}" & exit 0`

/**
 * The real starter, running the leader script in place of the client's argv,
 * keeping each client it starts.
 */
export const realLeader = (
  harness: Harness,
  started: Array<RunningClient>,
): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    startClient: (launch) =>
      Effect.tap(
        startRealClient({
          ...launch,
          argv: ["/bin/sh", "-c", leaderScript(harness)],
          cwd: harness.dir,
          env: { PATH: "/bin:/usr/bin" },
        }),
        (running) => Effect.sync(() => started.push(running)),
      ),
  },
})
