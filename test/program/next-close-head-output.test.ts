// Dogfood-28 ruling 4, as printed (correction 2, F2): a HEAD read for
// `session close --finished` that fails shows the command's failure tag as
// the close line's reason under `NextRefused`, in the text (`renderNext`)
// and in `--json` (`NextReportJson`), for `GitCommandFailed` and for
// `GitOutputUndecodable`. next-close-head.test.ts compares the verdict with
// the command run; this file reads what the owner and a script are shown.
// Counterexamples: either output dropping the tag, rewriting it, or
// printing the line allowed.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import { JudgedCommand, type NextLine } from "../../src/domain/next.ts"
import { CloseKinds, SessionClose } from "../../src/domain/session.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { afterClean } from "./handoff-steps.ts"
import {
  gitFailed,
  gitUndecodable,
  readingHeadWith,
} from "./next-order-harness.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The part of the printed report this test reads. */
const Printed = Schema.Struct({ lines: Schema.Array(Schema.Unknown) })

/** The part of a printed line this test reads. */
const PrintedLine = Schema.Struct({
  command: Schema.Unknown,
  verdict: Schema.Unknown,
})

/** Whether a line of `next` is its `session close --finished` line. */
const isFinishedCloseLine = (line: NextLine) =>
  Schema.is(JudgedCommand)(line) &&
  Schema.is(SessionClose)(line.command) &&
  line.command.how === CloseKinds.Finished

/** Each failure of a HEAD read with the tag the line shows for it. */
const readFailures = [
  { failure: gitFailed, tag: "GitCommandFailed" },
  { failure: gitUndecodable, tag: "GitOutputUndecodable" },
]

/** `next`'s text and its `--json` close line over `harness`. */
const printedClose = (harness: Harness) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, harness.status)
    const printed = yield* Schema.decodeUnknownEffect(Printed)(
      yield* Schema.encodeEffect(NextReportJson)(summary),
    )
    const index = yield* Effect.fromOption(
      Arr.findFirstIndex(summary.lines, isFinishedCloseLine),
    )
    const line = yield* Schema.decodeUnknownEffect(PrintedLine)(
      printed.lines[index],
    )
    return { text: renderNext(summary), verdict: line.verdict }
  })

const failedReadPrinted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    for (const { failure, tag } of readFailures) {
      const failing = readingHeadWith(harness, () => Effect.fail(failure))
      const { text, verdict } = yield* printedClose(failing)
      const closeLines = Arr.filter(text.split("\n"), (line) =>
        line.startsWith("session close --finished"),
      )
      expect(closeLines).toEqual([`session close --finished: refused (${tag})`])
      expect(verdict).toEqual({ _tag: "NextRefused", refusals: [tag] })
    }
  })

describe("a failed close HEAD read, as printed (ruling 4)", () => {
  it.effect(
    "the failure tag in the text and in --json",
    () => withHarness({ repository: true }, failedReadPrinted),
    repositoryHarnessMillis,
  )
})
