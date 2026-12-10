// Dogfood-34 task review F3 (owner, 2026-12-09), through Program over a
// real repository: `next`'s `correct` line follows the new admission and
// refusals, judged from `status`'s one read of the stopped review's
// handoff. After a review stopped with two findings it is allowed; with
// the marker and an empty block it is refused with `NoFindingsToCorrect`;
// with no marker (a crashed review whose block decodes) with `WrongState`.
// After a review that asked for changes the review's handoff is read once,
// through `read`, for its integrity, and never through `readIfPresent` for
// the fact (F2 of review mxgw1knp-etwsmu). The `correct` command
// itself agrees each time. Counterexamples: `WrongState` shown for a stop
// with findings; the fact read on a usable review.
//
// New behavior: at the base (v0.3.3) the first two lines are refused with
// `WrongState`; the last two cases are regression guards that pass there.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import {
  JudgedCommand,
  NextAllowed,
  NextRefused,
  type NextVerdict,
} from "../../src/domain/next.ts"
import { Correct } from "../../src/domain/session.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { afterFindings } from "./handoff-steps.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  codexCrashed,
  codexStopped,
  handoffPathOf,
  markedWith,
  twoFindings,
  twoFindingsBlock,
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
 * `harness`'s status context with every state-file read kept in `reads` as
 * `read <path>` or `readIfPresent <path>` (F1 of review mxgu14uj-is0agc;
 * F2 of review mxgw1knp-etwsmu: the method tells the fact's read from the
 * integrity read).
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

/** After a Codex review played by `message`, `next` shows `verdict`. */
const shownAfter =
  (message: string, crashed: boolean, verdict: NextVerdict) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      const script = crashed ? codexCrashed(message) : codexReview(message)
      yield* codexStopped(harness, script)
      expect(yield* correctLine(harness, harness.status)).toEqual(verdict)
    })

const usableUnread = (harness: Harness) =>
  Effect.gen(function* () {
    const review = yield* afterFindings(harness)
    const reads: Array<string> = []
    const shown = yield* correctLine(harness, tracedStatus(harness, reads))
    expect(shown).toEqual(new NextAllowed())
    const handoff = yield* handoffPathOf(harness, review.opId)
    expect(Arr.filter(reads, (read) => read.endsWith(` ${handoff}`))).toEqual([
      `read ${handoff}`,
    ])
  })

/** `next`'s rows: the message, whether the review crashed, the verdict. */
const rows: ReadonlyArray<readonly [string, string, boolean, NextVerdict]> = [
  ["two findings", twoFindings, false, new NextAllowed()],
  [
    "an empty block",
    markedWith("```json\n[]\n```\n"),
    false,
    new NextRefused({ refusals: ["NoFindingsToCorrect"] }),
  ],
  [
    "no marker",
    `Two problems so far.\n\n${twoFindingsBlock}`,
    true,
    new NextRefused({ refusals: ["WrongState"] }),
  ],
]

/**
 * A stopped review whose handoff is edited to drop the marker: `next`'s
 * `correct` line is refused for `ReportsNotIntact` alone (mutation gap F3b:
 * a fact taken off the digest would add `WrongState`).
 */
const markerDroppedRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const path = yield* handoffPathOf(harness, stopped.opId)
    const text = readFileSync(path, "utf8")
    expect(text).toMatch(/^Review incomplete:/m)
    writeFileSync(path, text.replace(/^Review incomplete:[^\n]*\n/m, ""))
    expect(yield* correctLine(harness, harness.status)).toEqual(
      new NextRefused({ refusals: ["ReportsNotIntact"] }),
    )
  })

describe("next's correct line after a stopped review (F3)", () => {
  it.effect.each(rows)(
    "after a review with %s",
    ([, message, crashed, verdict]) =>
      withHarness({ repository: true }, shownAfter(message, crashed, verdict)),
    repositoryHarnessMillis,
  )
  it.effect(
    "after a handoff edited to drop the marker: ReportsNotIntact alone",
    () => withHarness({ repository: true }, markerDroppedRefused),
    repositoryHarnessMillis,
  )
  it.effect(
    "reads a usable review's handoff once, for its integrity alone",
    () => withHarness({ repository: true }, usableUnread),
    repositoryHarnessMillis,
  )
})
