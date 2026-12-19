// F1 of correction 3 (dogfood-28 rulings 2 and 3): `next` judges the Codex
// reviewer's home and login only on a line that reaches that step, its
// pin, hold and rules passed, over the one read-only reading of the home.
// The judgment's calls are counted, as close's HEAD reads are
// (next-close-head.test.ts): none where the pin, the hold or the rules
// refuse every Codex line; exactly one where only `task review` reaches the
// step, whether the step then passes or refuses. Counterexample: the
// judgment made for every line before any line is judged, its result
// hidden by an earlier refusal.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { BackUpToOpen } from "../../src/domain/events.ts"
import {
  JudgedCommand,
  type NextLine,
  NextAllowed,
  NextRefused,
} from "../../src/domain/next.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import { reviewerHomeRefusals } from "../../src/features/next-phases.ts"
import { backUp } from "../../src/program/back-up.ts"
import {
  codexHomePaths,
  judgedCodexHome,
} from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import { judgedLinesOf } from "../../src/program/next-lines.ts"
import { statusObserved } from "../../src/program/status.ts"
import { readCodexHome } from "../../src/runtime/codex-home.ts"
import {
  loginRemoved,
  pinnedTo,
  unready,
  unverifiedPin,
} from "./next-order-harness.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, failureHold, opened } from "./session-steps.ts"

/**
 * `next`'s judged lines over `harness`'s status, the reviewer's home and
 * login judged on one reading of the home, each judgment counted. Returns
 * the lines and how many times the judgment ran.
 */
const linesCounted = (harness: Harness) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(harness.status)
    const paths = codexHomePaths(harness.dir)
    const reading = yield* readCodexHome(paths.root)
    const calls = { count: 0 }
    const lines = yield* judgedLinesOf(harness.status, {
      observed: {
        status: observed,
        state: observed.report.state,
        reportsIntact: true,
        taskReviewer: Clients.Codex,
      },
      codexHome: yield* judgedCodexHome(paths),
      reviewerHome: () => {
        calls.count += 1
        return reviewerHomeRefusals(paths.root, reading)
      },
    })
    return { lines, calls: calls.count }
  })

/** The verdict of the `task review` line among `lines`, if any. */
const taskReviewVerdict = (lines: ReadonlyArray<NextLine>) =>
  Option.map(
    Arr.findFirst(Arr.filter(lines, Schema.is(JudgedCommand)), (line) =>
      Schema.is(TaskReview)(line.command),
    ),
    (line) => line.verdict,
  )

/** Refused for exactly `name`, as a line's verdict. */
const refusedFor = (name: string) =>
  Option.some(new NextRefused({ refusals: [name] }))

/** Opens a session, implements, then leaves a restore held. */
const heldRestore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
  })

const pinRefuses = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const counted = yield* linesCounted(pinnedTo(harness, unverifiedPin))
    expect(taskReviewVerdict(counted.lines)).toEqual(
      refusedFor("CodexPinUnverified"),
    )
    expect(counted.calls).toBe(0)
  })

const rulesRefuse = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* loginRemoved(harness)
    const counted = yield* linesCounted(unready(harness))
    expect(taskReviewVerdict(counted.lines)).toEqual(
      refusedFor("WorktreeCheckFailed"),
    )
    expect(counted.calls).toBe(0)
  })

const holdRefuses = (harness: Harness) =>
  Effect.gen(function* () {
    yield* heldRestore(harness)
    yield* append(harness, [failureHold])
    const counted = yield* linesCounted(unready(harness))
    expect(taskReviewVerdict(counted.lines)).toEqual(refusedFor("RestoreHeld"))
    expect(counted.calls).toBe(0)
  })

const stepReached = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const passing = yield* linesCounted(harness)
    expect(taskReviewVerdict(passing.lines)).toEqual(
      Option.some(new NextAllowed()),
    )
    expect(passing.calls).toBe(1)
    yield* loginRemoved(harness)
    const missing = yield* linesCounted(harness)
    expect(taskReviewVerdict(missing.lines)).toEqual(
      refusedFor("CodexLoginMissing"),
    )
    expect(missing.calls).toBe(1)
  })

describe("next judges the reviewer's home only where a line reaches it", () => {
  it.effect("not behind the pin", () => withHarness({}, pinRefuses))
  it.effect("not behind the rules", () => withHarness({}, rulesRefuse))
  it.effect("not behind the hold", () => withHarness({}, holdRefuses))
  it.effect("once where only task review reaches it", () =>
    withHarness({}, stepReached),
  )
})
