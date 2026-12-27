// C2 of dogfood-27 (third gate F1 of dogfood-26): status's liveness reread
// adopts the later read whole. The first read of the log shows a check of
// tree A with its holder 700 running; the listing shows neither its
// launcher nor group 700, and the log read after it shows that check ended,
// a review that asked for changes, a change to a new tree logged, and a
// `Passed` check of that tree. Status, through the production reads, folds
// that later read: the current tree is the change's, its check evidence is
// the later check, the events are the later read's, the line is the later
// one (it holds the review, which the first does not) and the awaited
// review is that review, which the first read has none of (finding F2 of
// review mxey853a-cf34g0); and `next`'s `check` line, which depends on both
// the tree and the check, is `AlreadyChecked` for the later check.
// Counterexamples: a reread of checks alone; the events, the line or the
// awaited review taken from the first read.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import { NextRefused, JudgedCommand } from "../../src/domain/next.ts"
import { RunCheck } from "../../src/domain/session-commands.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { statusObserved } from "../../src/program/status.ts"
import { changeTree } from "../features/line-changes.ts"
import { opId } from "../features/session-fixtures.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { firstRead, laterRead, staleStatus } from "./status-reread-reads.ts"

const adoptsLaterRead = (harness: Harness) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(staleStatus(harness))
    const session = yield* Effect.fromOption(
      openSessionOf(observed.report.state),
    )
    expect(session.currentTree).toEqual(Option.some(changeTree(1)))
    const checks = Option.fromNullishOr(session.checks)
    const satisfied = Option.flatMap(checks, (shown) => shown.satisfied)
    expect(Option.map(satisfied, (item) => item.opId)).toEqual(
      Option.some(OpId.make("ck-2")),
    )
    expect(observed.events).toEqual(laterRead)
    expect(lineOf(laterRead)).not.toEqual(lineOf(firstRead))
    expect(observed.line).toEqual(lineOf(laterRead))
    expect(
      Option.map(observed.awaitedReview, (awaited) => awaited.opId),
    ).toEqual(Option.some(opId(2)))
    const summary = yield* summaryOver(harness, staleStatus(harness))
    const judged = summary.lines.filter(Schema.is(JudgedCommand))
    const check = judged.find((line) => Schema.is(RunCheck)(line.command))
    expect(check?.verdict).toEqual(
      new NextRefused({ refusals: ["AlreadyChecked"] }),
    )
  })

describe("status adopts the later read whole (C2 of dogfood-27)", () => {
  it.effect("reports the later tree, check, line and next's verdict", () =>
    withHarness({}, adoptsLaterRead),
  )
})
