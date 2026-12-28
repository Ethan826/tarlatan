// The finding ledger in `next`'s text and JSON (dogfood-54; new behavior):
// a finding id, a severity, a path and a reason that hold a line break, an
// escape or a backslash are printed in exactly the reversible form, escaped
// once (fact 15); a report saved before dogfood-54, without the new key,
// decodes with the ledger empty, and a report built without it has it empty
// too (16); with the ledger empty the text is as before, the awaited
// review's words "open" and "overruled" included (11). Counterexamples: a
// value printed as it is, or escaped twice; a new field that is required,
// or a default only the constructor applies; ledger lines with no ledger.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { CandidateUnreadable } from "../../src/domain/account-justification.ts"
import {
  type FindingDisposition,
  LedgerFinding,
  LedgerOpen,
  LedgerUnreadable,
} from "../../src/domain/account-ledger.ts"
import {
  emptyFindingLedger,
  type FindingLedgerReport,
} from "../../src/domain/finding-ledger-report.ts"
import { OpId } from "../../src/domain/ids.ts"
import { type AwaitedFinding, NextSummary } from "../../src/domain/next.ts"
import { reversiblyPrintable } from "../../src/domain/printable.ts"
import { NextReportJson, renderNext } from "../../src/format/next.ts"
import { unprintableMark } from "../../src/format/next-findings.ts"

const escape = "\u{1b}"

const awaitedOp = OpId.make("op-4")

const earlierOp = OpId.make("op-2")

/** A finding id with a line break and a backslash. */
const brokenId = "F\n1\\"

/** A severity with an escape. */
const coloredSeverity = `${escape}[31mmajor`

/** A finding of `reviewOpId` with `disposition`. */
const entryOf = (
  reviewOpId: OpId,
  findingId: string,
  disposition: FindingDisposition,
) =>
  new LedgerFinding({
    qualifiedId: `${reviewOpId}:${findingId}`,
    reviewOpId,
    findingId,
    severity: coloredSeverity,
    path: Option.none(),
    disposition,
  })

/** The awaited review's one finding, as `status` records it. */
const awaitedFinding = (overruled: boolean): AwaitedFinding => ({
  qualifiedId: `${awaitedOp}:${brokenId}`,
  severity: coloredSeverity,
  overruled,
})

/** A summary awaiting review op-4, with `ledger`. */
const summaryWith = (ledger: FindingLedgerReport, overruled = false) =>
  new NextSummary({
    state: "AwaitingHandoff",
    session: Option.none(),
    lastAttempt: Option.none(),
    rounds: Option.none(),
    awaitedReview: Option.some({
      opId: awaitedOp,
      findings: [awaitedFinding(overruled)],
    }),
    handoff: Option.none(),
    findingsDraft: Option.none(),
    lines: [],
    findingLedger: ledger,
  })

/** A ledger whose every value holds characters the text must escape. */
const unsafeLedger: FindingLedgerReport = {
  entries: [
    entryOf(awaitedOp, brokenId, new LedgerOpen()),
    entryOf(earlierOp, brokenId, new LedgerOpen()),
    new LedgerUnreadable({
      reviewOpId: earlierOp,
      reason: `no file\nat \\${escape}`,
    }),
  ],
  problems: [
    new CandidateUnreadable({
      path: `/state/a\nb\\.findings.md`,
      detail: `de${escape}nied`,
    }),
  ],
}

/** The awaited finding's line up to its word, before escaping. */
const awaitedHead = `finding ${awaitedOp}:${brokenId} ${coloredSeverity}`

/** The earlier review's finding's line up to its word, before escaping. */
const earlierHead = `finding ${earlierOp}:${brokenId} ${coloredSeverity}`

/**
 * The lines `next` must print for `unsafeLedger`, before escaping. Changed
 * by dogfood-55 (ruling 11, F1 of review my67jci9-quvwyu): the earlier
 * review's finding, whose id `overrule` cannot be offered, now carries
 * {@link unprintableMark} as the awaited review's does; it had none.
 */
const rawLines = [
  `${awaitedHead} open ${unprintableMark}`,
  `${earlierHead} open ${unprintableMark}`,
  `review ${earlierOp}: findings unreadable: no file\nat \\${escape}`,
  `could not read /state/a\nb\\.findings.md: de${escape}nied`,
]

/** An encoded report as its fields. */
const EncodedFields = Schema.Record(Schema.String, Schema.Unknown)

/** Whether an encoded key and value are any field but the ledger. */
const notTheLedger = ([key]: readonly [string, unknown]) =>
  key !== "findingLedger"

describe("the finding ledger in next's text and JSON", () => {
  // Fact 15.
  it("prints every new value reversibly, escaped once", () => {
    const lines = renderNext(summaryWith(unsafeLedger)).split("\n")
    for (const raw of rawLines) {
      expect(lines).toContain(reversiblyPrintable(raw))
      expect(lines).not.toContain(reversiblyPrintable(reversiblyPrintable(raw)))
    }
  })

  // Fact 16.
  it.effect("decodes a report saved without the ledger, empty", () =>
    Effect.gen(function* () {
      const encoded = yield* Schema.encodeEffect(NextReportJson)(
        summaryWith(unsafeLedger),
      )
      const saved = yield* Schema.decodeUnknownEffect(EncodedFields)(encoded)
      expect(Object.keys(saved)).toContain("findingLedger")
      const before = Object.fromEntries(
        Object.entries(saved).filter(notTheLedger),
      )
      const decoded = yield* Schema.decodeUnknownEffect(NextReportJson)(before)
      expect(decoded).toMatchObject({ findingLedger: emptyFindingLedger() })
    }),
  )

  it("builds a report without the ledger, the ledger empty", () => {
    const built = new NextSummary({
      state: "NoSession",
      session: Option.none(),
      lastAttempt: Option.none(),
      rounds: Option.none(),
      awaitedReview: Option.none(),
      handoff: Option.none(),
      findingsDraft: Option.none(),
      lines: [],
    })
    expect(built.findingLedger).toEqual(emptyFindingLedger())
  })

  // Fact 11, the text.
  it("prints the awaited review as before when the ledger is empty", () => {
    const text = renderNext(summaryWith(emptyFindingLedger(), true))
    expect(text.split("\n").slice(1)).toEqual([
      "session: none",
      "last attempt: none",
      "rounds: none",
      `awaited review: ${awaitedOp}`,
      reversiblyPrintable(`${awaitedHead} overruled ${unprintableMark}`),
      expect.any(String),
    ])
  })
})
