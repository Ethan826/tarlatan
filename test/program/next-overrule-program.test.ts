// `next`'s `overrule` line and the command, both through Program
// (dogfood-55 rulings 2 and 10, fact 9; review my6kbe5p-e48kp6 F8): over
// one made-up log and state directory, Program's `next` reads the ledger
// and names a finding on its `overrule` line, and Program's `overrule` is
// then run with exactly that command over the same log and directory.
// Each case fixes the exact finding the line names, and the command's
// result is the line's verdict: with a review awaited, its finding,
// accepted; with none, where an answered finding comes before an open
// one, the open one, accepted; and with only answered findings and an
// unreadable review, the bare placeholder, refused by both with
// `WrongState`. Counterexamples: two paths that agree on the wrong
// finding; a line judged over a ledger the command does not read.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import {
  LedgerAnsweredReviewed,
  LedgerUnreadable,
} from "../../src/domain/account-ledger.ts"
import { Finished } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import {
  JudgedCommand,
  NextAllowed,
  type NextReport,
  NextRefused,
  NextSummary,
  placeholderFindingId,
} from "../../src/domain/next.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import { op } from "../features/account-fixtures.ts"
import { legacyReview } from "./account-ledger-fixtures.ts"
import { correction3, f1, review2 } from "./account-ledger-sessions.ts"
import { implemented, trees } from "./account-trees.ts"
import {
  dispositionsOf,
  leftOut,
  leftOutFiles,
} from "./overrule-elsewhere-fixtures.ts"
import { type Files, overruleOver, refusalTags } from "./overrule-ledger-run.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { statusFiles } from "./status-ledger-directory.ts"
import { ledgerContext, nextOver } from "./status-ledger-run.ts"

/** `events` with review 2 asking for changes, so a correction awaits it. */
const review2AsksChanges = (events: ReadonlyArray<ProjectEvent>) =>
  events.map((event) =>
    Schema.is(Finished)(event) && event.opId === op(2)
      ? new Finished({
          opId: event.opId,
          outcome: new ChangesRequested(),
          endedAt: event.endedAt,
        })
      : event,
  )

/** Review 2 raising F1 and F2, its correction awaited. */
const awaited = review2AsksChanges([...implemented, ...review2()])

/**
 * Review 2 raising F1 alone, its correction answering it, and review 4,
 * from before `FindingsRecorded`, whose handoff is not in the directory.
 */
const answeredAndUnreadable = [
  ...implemented,
  ...review2([f1]),
  ...correction3(),
  ...legacyReview(4, trees.reviewed, new Uint8Array()),
]

/** The overrule of `findingId` of review 2, qualified. */
const ofReview2 = (findingId: string) =>
  new Overrule({ findingId, reviewOpId: Option.some(op(2)) })

/** The bare placeholder. */
const placeholder = new Overrule({
  findingId: placeholderFindingId,
  reviewOpId: Option.none<OpId>(),
})

/** `report`'s `overrule` line. */
const overruleLineOf = (report: NextReport) =>
  Effect.fromOption(
    Option.fromNullishOr(
      (Schema.is(NextSummary)(report) ? report.lines : [])
        .filter(Schema.is(JudgedCommand))
        .find((line) => Schema.is(Overrule)(line.command)),
    ),
  )

/**
 * Program's `next` over `events` and `files`, then Program's `overrule`
 * with the command its line offers; checks the command is `expected` and
 * the command's result is the line's verdict, `verdict`.
 */
const lineAndCommand = (
  harness: Harness,
  events: ReadonlyArray<ProjectEvent>,
  files: Files,
  expected: Overrule,
  verdict: NextAllowed | NextRefused,
) =>
  Effect.gen(function* () {
    const made = statusFiles(files)
    const context = ledgerContext(harness, events, made)
    const summary = yield* nextOver(context, made)
    const line = yield* overruleLineOf(summary)
    expect(line.command).toEqual(expected)
    expect(line.verdict).toEqual(verdict)
    const command = yield* Effect.fromOption(
      Option.liftPredicate(line.command, Schema.is(Overrule)),
    )
    const run = yield* overruleOver(
      harness,
      events,
      files,
      command.findingId,
      command.reviewOpId,
    )
    const refused = Schema.is(NextRefused)(verdict) ? verdict.refusals : []
    expect(refusalTags(run.result)).toEqual(refused)
    expect(Result.isSuccess(run.result)).toBe(refused.length === 0)
    return Schema.is(NextSummary)(summary) ? summary.findingLedger.entries : []
  })

/**
 * The placeholder case, its ledger checked to hold the answered finding
 * and the unreadable review alone.
 */
const placeholderOffered = (harness: Harness) =>
  Effect.gen(function* () {
    const entries = yield* lineAndCommand(
      harness,
      answeredAndUnreadable,
      leftOutFiles,
      placeholder,
      new NextRefused({ refusals: ["WrongState"] }),
    )
    expect(entries).toHaveLength(2)
    expect(entries.filter(Schema.is(LedgerUnreadable))).toHaveLength(1)
    const [disposition] = dispositionsOf(entries, "op-2:F1")
    expect(Schema.is(LedgerAnsweredReviewed)(disposition)).toBe(true)
  })

/** The awaited case. */
const awaitedOffered = (harness: Harness) =>
  lineAndCommand(harness, awaited, {}, ofReview2("F1"), new NextAllowed())

/** The case with none awaited, an answered finding before an open one. */
const openOffered = (harness: Harness) =>
  lineAndCommand(
    harness,
    leftOut,
    leftOutFiles,
    ofReview2("F2"),
    new NextAllowed(),
  )

describe("next's overrule line and the command, through Program", () => {
  it.effect("names the awaited finding, which the command takes", () =>
    withHarness({}, awaitedOffered),
  )

  it.effect("passes over an answered finding to an open one it takes", () =>
    withHarness({}, openOffered),
  )

  it.effect(
    "offers the placeholder with only answered and unreadable findings, " +
      "which the command refuses alike",
    () => withHarness({}, placeholderOffered),
  )
})
