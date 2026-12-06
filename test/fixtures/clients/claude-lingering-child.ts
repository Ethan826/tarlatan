// A Claude run whose leader exits cleanly while a child it started keeps
// writing in the working directory (plan "Quiescence, inspection and
// snapshots"). The child is a real `sh` that waits for a gate file to
// appear, then appends a line to `lingering.txt` five times, a tenth of a
// second apart, and then ends on its own; tarlatan never signals it. The
// gate lets a test hold the writes until the run's end snapshot is kept
// (dogfood-22 correction finding 8), so the end is always kept and the
// writes are always an edit after it. The child writes only once the gate
// exists (F5 of review mxbokj7h-fa2gsv): when it has waited about thirty
// seconds for it, it exits with status 3 and writes nothing, and `ended`
// then fails the test, so a slow run never turns the writes into part of
// the kept end. A test waits for `ended` before it removes the directory.
import { Effect, Schema } from "effect"
import { type ChildProcess, spawn } from "node:child_process"
import { claudeSuccess } from "./claude-success.ts"
import type { ClientScript } from "./fake-client.ts"

/** The file the child appends to, in the working directory. */
export const lingeringFile = "lingering.txt"

/** The polls of the gate, a twentieth of a second apart, before giving up. */
const gatePolls = 600

/** The child's status when the gate never appeared. */
const gateTimedOut = 3

/**
 * The child's script: wait for `gate`, exiting with {@link gateTimedOut}
 * and writing nothing after {@link gatePolls} polls, then five appends,
 * then it exits.
 */
const childScript = (gate: string) =>
  `polls=0; while [ ! -e '${gate}' ]; do ` +
  `if [ "$polls" -ge ${String(gatePolls)} ]; then ` +
  `exit ${String(gateTimedOut)}; fi; ` +
  "sleep 0.05; polls=$((polls + 1)); done; " +
  `for line in 1 2 3 4 5; do echo "$line" >> ${lingeringFile}; ` +
  "sleep 0.1; done"

const lingeringChildFailedClass = Schema.TaggedError<LingeringChildFailed>()
/**
 * The lingering child ended with a status other than 0, as when its gate
 * never appeared; `code` is none when a signal ended it.
 */
export class LingeringChildFailed extends lingeringChildFailedClass(
  "LingeringChildFailed",
  { code: Schema.NullOr(Schema.Number) },
) {}

/**
 * A lingering-child client, and an effect that ends once its child has
 * ended, and dies with {@link LingeringChildFailed} when the child failed.
 */
export interface LingeringChild {
  readonly script: ClientScript
  readonly ended: Effect.Effect<unknown>
}

/**
 * A successful Claude run that leaves a child writing in its working
 * directory once the file `gate` exists; `gate` must lie outside that
 * directory, so the snapshot never sees it.
 */
export const claudeLingeringChild = (gate: string): LingeringChild => {
  const children: Array<Effect.Effect<undefined, LingeringChildFailed>> = []
  const script: ClientScript = {
    ...claudeSuccess,
    alongside: (launch) => {
      children.push(
        closeOf(spawn("sh", ["-c", childScript(gate)], options(launch.cwd))),
      )
    },
  }
  return {
    script,
    ended: Effect.orDie(
      Effect.suspend(() => Effect.all(children, { discard: true })),
    ),
  }
}

/** The child's options: its own process group, a minimal PATH, no input. */
const options = (cwd: string) =>
  ({
    cwd,
    env: { PATH: "/bin:/usr/bin" },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  }) as const

/** How the child ended: done on status 0, else failed with its status. */
const endOf = (
  code: number | null,
): Effect.Effect<undefined, LingeringChildFailed> =>
  code === 0
    ? Effect.undefined
    : Effect.fail(new LingeringChildFailed({ code }))

/**
 * An effect that ends once `child` has closed, at once if it already has,
 * failing when it closed with a status other than 0.
 */
const closeOf = (
  child: ChildProcess,
): Effect.Effect<undefined, LingeringChildFailed> => {
  let ended: Effect.Effect<undefined, LingeringChildFailed> | undefined
  const waiting: Array<
    (done: Effect.Effect<undefined, LingeringChildFailed>) => void
  > = []
  child.on("close", (code: number | null) => {
    const done = endOf(code)
    ended = done
    for (const resume of waiting) resume(done)
  })
  return Effect.callback<undefined, LingeringChildFailed>((resume) => {
    if (ended === undefined) waiting.push(resume)
    else resume(ended)
  })
}
