// F2 and F5 of review mxgu14uj-is0agc, through Program over a real
// repository: `next` judges `correct` from the observation `correct`
// makes, the awaited unusable review's handoff read once through
// `readIfPresent`, and not from the handoff `status` selects to show.
// With the handoff replaced by a directory, `correct` fails with
// `StateFileFailed` and `next`'s `correct` line names it, not
// `ReportsNotIntact`. After `retry` withdraws an interrupted correction,
// the state awaits the stopped review again, and `next` reads its handoff
// for the fact, once, and allows `correct`, which then runs. After a stop,
// every line but `correct`'s is the command's own verdict as the 0.3.3
// oracle builds it (`verdictsAreAllowed`, with no stopped-review fact).
// For a Codex corrector whose pin is unaccepted and whose login is gone,
// the failed read comes first in both paths (F1 of review
// mxgw1knp-etwsmu): `correct` fails with `StateFileFailed` before its
// editor's pin check, and `next`'s line names `StateFileFailed` alone,
// with no editor refusal appended after a step before the rules.
// Counterexamples: `ReportsNotIntact` shown for an unreadable handoff;
// the fact skipped after a retry; another line changed by the fact;
// `correct` exiting `CodexPinUnverified` while `next` names the read, or
// `next` appending the editor's refusals after it.
//
// New behavior: at the base (v0.3.3) the first case shows `WrongState`
// beside `ReportsNotIntact`; the Codex case shows `WrongState` beside the
// editor's refusals and `correct` refuses `WrongState`; and in the retry
// case `next` reads no handoff through `readIfPresent` and `correct` is
// refused with `WrongState`. The last is a regression guard that passes
// there. None needs a stub.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { existsSync, mkdirSync, rmSync } from "node:fs"
import { Finished, Intended } from "../../src/domain/events.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextRefused,
} from "../../src/domain/next.ts"
import { Correct } from "../../src/domain/session.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { stepEnded } from "../../src/program/session.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { unaccepted } from "./accepted-pin-harness.ts"
import { codexEdit, codexOnlyClients } from "./codex-editing-fixtures.ts"
import {
  correctedFrom,
  correctorEdit,
  eventsWhere,
  reviewed,
} from "./handoff-steps.ts"
import { loginRemoved } from "./next-order-harness.ts"
import { summaryOver, verdictsAreAllowed } from "./next-verdicts-fixtures.ts"
import { failAppendOf, retried } from "./retry-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import {
  codexStopped,
  handoffPathOf,
  keptPathOf,
  tracedCorrection,
  twoFindings,
} from "./stop-correction-fixtures.ts"

/** The verdict of `next`'s `correct` line over `context`. */
const correctLine = (harness: Harness, context: StatusContext) =>
  Effect.map(summaryOver(harness, context), (summary) =>
    Option.getOrUndefined(
      Option.map(
        Arr.findFirst(
          Arr.filter(summary.lines, Schema.is(JudgedCommand)),
          (line) => Schema.is(Correct)(line.command),
        ),
        (line) => line.verdict,
      ),
    ),
  )

/**
 * `harness`'s status context with every state-file read kept in `reads`
 * as `read <path>` or `readIfPresent <path>`.
 */
const tracedStatus = (
  harness: Harness,
  reads: Array<string>,
): StatusContext => {
  const { capabilities } = harness.status
  const { stateFiles } = capabilities
  return {
    ...harness.status,
    capabilities: {
      ...capabilities,
      stateFiles: {
        read: (path) => {
          reads.push(`read ${path}`)
          return stateFiles.read(path)
        },
        readIfPresent: (path) => {
          reads.push(`readIfPresent ${path}`)
          return stateFiles.readIfPresent(path)
        },
      },
    },
  }
}

const directoryFails = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    const handoff = yield* handoffPathOf(harness, stopped.opId)
    rmSync(handoff, { recursive: false, force: false })
    mkdirSync(handoff)
    expect(yield* correctLine(harness, harness.status)).toEqual(
      new NextRefused({ refusals: ["StateFileFailed"] }),
    )
    const exit = yield* Effect.exit(tracedCorrection(harness, kept, []))
    const failure = Exit.isFailure(exit)
      ? Exit.findErrorOption(exit)
      : Option.none()
    expect(Option.exists(failure, Schema.is(StateFileFailed))).toBe(true)
  })

/**
 * A review stopped with two findings, then a correction from its kept
 * file whose batch F fails, ended by the owner and withdrawn by `retry`.
 * Returns the stopped review's handoff path and kept file.
 */
const retriedAfterStop = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    failAppendOf(harness, Schema.is(Finished))
    const run = correctedFrom(harness, kept, correctorEdit, { waive: true })
    expect(Exit.isFailure(yield* Effect.exit(run))).toBe(true)
    harness.inject.appendFails = Option.none()
    const correction = yield* Effect.fromOption(
      Arr.last(yield* eventsWhere(harness, Schema.is(Intended))),
    )
    yield* stepEnded(harness.context, {
      opId: correction.opId,
      grantId: correction.grantId,
    })
    yield* retried(harness)
    const handoff = yield* handoffPathOf(harness, stopped.opId)
    return { handoff, kept }
  })

const factReadAfterRetry = (harness: Harness) =>
  Effect.gen(function* () {
    const { handoff, kept } = yield* retriedAfterStop(harness)
    const reads: Array<string> = []
    const shown = yield* correctLine(harness, tracedStatus(harness, reads))
    expect(shown).toEqual(new NextAllowed())
    expect(Arr.filter(reads, (read) => read.endsWith(` ${handoff}`))).toEqual([
      `readIfPresent ${handoff}`,
    ])
    yield* tracedCorrection(harness, kept, [])
  })

/** `harness`'s context with a private scratch root, as a Codex edit needs. */
const scratchRooted = (harness: Harness): SessionContext => {
  const scratch = `${harness.dir}/scratch`
  if (!existsSync(scratch)) mkdirSync(scratch, 0o700)
  return {
    ...harness.context,
    settings: {
      ...harness.context.settings,
      testRoots: {
        ...harness.context.settings.testRoots,
        scratchRoot: Option.some(scratch),
      },
    },
  }
}

const failedReadBeforeEditor = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.client.enqueue(codexEdit)
    yield* implement(scratchRooted(harness), { waive: true })
    const stopped = yield* reviewed(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    const handoff = yield* handoffPathOf(harness, stopped.opId)
    rmSync(handoff, { recursive: false, force: false })
    mkdirSync(handoff)
    yield* loginRemoved(harness)
    const pinned = unaccepted(harness)
    expect(yield* correctLine(pinned, pinned.status)).toEqual(
      new NextRefused({ refusals: ["StateFileFailed"] }),
    )
    const run = correct(scratchRooted(pinned), {
      findingsFile: kept,
      waive: true,
      attest: true,
    })
    const failure = yield* Effect.flip(run)
    expect(Schema.is(StateFileFailed)(failure)).toBe(true)
  })

const otherLinesAsBefore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* codexStopped(harness, codexReview(twoFindings))
    yield* verdictsAreAllowed(harness, harness.status, Schema.is(Correct))
  })

describe("next's correct line reads what correct reads (F2, F5)", () => {
  it.effect(
    "names StateFileFailed for a handoff replaced by a directory",
    () => withHarness({ repository: true }, directoryFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "fails the read before a Codex editor's pin and login, in both paths",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        failedReadBeforeEditor,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "reads the stopped review's handoff once after a retry, and allows",
    () => withHarness({ repository: true }, factReadAfterRetry),
    repositoryHarnessMillis,
  )
  it.effect(
    "shows every other line as the 0.3.3 oracle judges it after a stop",
    () => withHarness({ repository: true }, otherLinesAsBefore),
    repositoryHarnessMillis,
  )
})
