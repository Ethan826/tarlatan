// A launch refused before its intent through the CLI's `main` (dogfood-19
// owner ruling 3): a hold, `HeadMoved`, and a task review refused for a
// missing login each exit 1 with the refusal on stderr as before, print
// nothing on stdout and announce nothing, with `--follow` given too.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect } from "effect"
import { HoldCreated, LogPosition } from "../../src/domain/events.ts"
import { Failure } from "../../src/domain/holds.ts"
import { OpId } from "../../src/domain/ids.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { emptyCommit } from "../runtime/git-repo.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { loggedEvents } from "./production-harness-ledger.ts"
import {
  type CliRun,
  type Layout,
  ledgerBusyMillis,
  withLayout,
} from "./production-harness-layout.ts"
import {
  cli,
  failureTag,
  openedSession,
  succeeded,
} from "./production-harness-run.ts"

/** The exit status of a command that failed. */
const failedStatus = 1

/** Asserts a refusal with `tag`, nothing on stdout and no `Launching` line. */
const refusedQuietly = (run: CliRun, tag: string) => {
  expect([run.status, failureTag(run), run.out]).toEqual([
    failedStatus,
    tag,
    [],
  ])
  expect(Arr.some(run.err, (line) => line.includes("Launching"))).toBe(false)
}

/** Appends a failure hold to the layout's log after its last event. */
const heldFailure = (layout: Layout) =>
  Effect.gen(function* () {
    const events = yield* loggedEvents(layout)
    yield* Effect.scoped(
      Effect.flatMap(
        openProjectLog(`${layout.state}/log.sqlite`, ledgerBusyMillis),
        (log) =>
          log.append(LogPosition.make(Arr.length(events)), [
            new HoldCreated({
              hold: new Failure({
                opId: OpId.make("op-held"),
                outcome: new Unclassified(),
              }),
            }),
          ]),
      ),
    )
  })

const heldImplement = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* heldFailure(layout)
      const run = yield* cli(layout, ["implement", "--waive", "--follow"])
      refusedQuietly(run, "CommandRefused")
    }),
  )

const movedHead = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* openedSession(layout)
      yield* emptyCommit(layout.supervisor, "moved by the agent")
      const run = yield* cli(layout, ["implement", "--follow", "--waive"])
      refusedQuietly(run, "CommandRefused")
      expect(Arr.join(run.err, "\n")).toContain('"HeadMoved"')
    }),
  )

const missingLogin = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* succeeded(layout, ["worktree", "create"])
      const words = ["task", "review", "--follow", layout.taskFile]
      refusedQuietly(yield* cli(layout, words), "CodexLoginMissing")
    }),
  )

describe("a launch refused before its intent (dogfood-19)", () => {
  it.effect("under a hold", heldImplement, endToEndMillis)
  it.effect("for a moved HEAD", movedHead, endToEndMillis)
  it.effect("a task review with no login", missingLogin, endToEndMillis)
})
