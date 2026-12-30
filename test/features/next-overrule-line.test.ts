// `next`'s `overrule` line (dogfood-55 rulings 2 and 10, facts 9 and 10;
// new behavior): the exact finding the line names and its verdict, each
// equal to what the command does with the same ledger as its fact: with a
// review awaited, its finding as before; with none, the ledger's first
// open or superseded finding whose id may be offered, an answered one
// before it passed over; with only answered findings and unreadable
// reviews, the bare placeholder and its refusal; and with an earlier
// finding whose id holds a line break, the next open one with a plain id;
// under a held restore, the placeholder refused with `RestoreHeld` and
// `WrongState` (review my6mm57i-qdhfyb F3); and since dogfood-56 a settled
// finding passed over, as neither open nor superseded (ruling 15).
// Counterexamples: two paths that agree on the wrong finding; a search
// that stops at the first. Here both paths share one synthetic ledger; the
// same three cases through Program's `next` and `overrule`, each reading
// the ledger itself, are in test/program/next-overrule-program.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import {
  type FindingDisposition,
  LedgerAnsweredReviewed,
  LedgerFinding,
  LedgerOpen,
  LedgerSettled,
  LedgerSuperseded,
  LedgerUnreadable,
} from "../../src/domain/account-ledger.ts"
import { ChangeAuthors } from "../../src/domain/change-events.ts"
import { backUpRequested, toOpen } from "./line-requests.ts"
import {
  NextAllowed,
  NextRefused,
  placeholderFindingId,
} from "../../src/domain/next.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import {
  nextCandidates,
  nextVerdict,
  refusalTag,
} from "../../src/features/next.ts"
import { corrected, decide, good, ok, refusals } from "./command-fixtures.ts"
import { twoFindings } from "./command-rulings-fixtures.ts"
import { stateOf } from "./next-fixtures.ts"
import { opId } from "./session-fixtures.ts"

/** Finding `findingId` of attempt n as the ledger lists it. */
const listed = (
  n: number,
  findingId: string,
  disposition: FindingDisposition,
) =>
  new LedgerFinding({
    qualifiedId: `${opId(n)}:${findingId}`,
    reviewOpId: opId(n),
    findingId,
    severity: "major",
    path: Option.none(),
    disposition,
  })

/** An answer by correction op-3, seen by review op-4. */
const answered = new LedgerAnsweredReviewed({
  correction: { opId: opId(3), round: 1 },
  reviewOpId: opId(4),
})

/** A ledger, as the checks hold it. */
type Ledger = CommandChecks["ledger"]

/** The checks with `ledger` as the ledger fact. */
const withLedger = (ledger: Ledger): CommandChecks => ({ ...good, ledger })

/** `next`'s `overrule` command over `log` and `ledger`. */
const lineCommand = (log: ReadonlyArray<ProjectEvent>, ledger: Ledger) =>
  Option.fromNullishOr(
    nextCandidates(stateOf(log), ledger).find(Schema.is(Overrule)),
  )

/** The verdict `next` gives `command` over `log` and `ledger`. */
const lineVerdict = (
  command: Overrule,
  log: ReadonlyArray<ProjectEvent>,
  ledger: Ledger,
) => nextVerdict(command, stateOf(log), withLedger(ledger))

/** The overrule of `findingId` of attempt n, qualified. */
const qualified = (n: number, findingId: string) =>
  new Overrule({ findingId, reviewOpId: Option.some(opId(n)) })

/** The bare placeholder. */
const placeholder = new Overrule({
  findingId: placeholderFindingId,
  reviewOpId: Option.none(),
})

describe("next's overrule line", () => {
  // Fact 9, with a review awaited.
  it("names the awaited review's finding, as the command takes it", () => {
    const ledger = [listed(1, "F9", new LedgerOpen())]
    const command = qualified(2, "F1")
    expect(lineCommand(twoFindings, ledger)).toEqual(Option.some(command))
    expect(decide(command, twoFindings, withLedger(ledger))).toEqual(ok)
    expect(lineVerdict(command, twoFindings, ledger)).toEqual(new NextAllowed())
  })

  // Fact 9, with none awaited.
  it("passes over an answered finding to the first open one", () => {
    const ledger = [
      listed(2, "F1", answered),
      listed(2, "F2", new LedgerOpen()),
      listed(4, "F1", new LedgerSuperseded()),
    ]
    const command = qualified(2, "F2")
    expect(lineCommand(corrected, ledger)).toEqual(Option.some(command))
    expect(decide(command, corrected, withLedger(ledger))).toEqual(ok)
    expect(lineVerdict(command, corrected, ledger)).toEqual(new NextAllowed())
  })

  it("offers the placeholder with only answered and unreadable entries", () => {
    const ledger = [
      listed(2, "F1", answered),
      new LedgerUnreadable({ reviewOpId: opId(4), reason: "gone" }),
    ]
    expect(lineCommand(corrected, ledger)).toEqual(Option.some(placeholder))
    const refused = refusals(placeholder, corrected, withLedger(ledger))
    expect(refused.map(refusalTag)).toEqual(["WrongState"])
    expect(lineVerdict(placeholder, corrected, ledger)).toEqual(
      new NextRefused({ refusals: ["WrongState"] }),
    )
  })

  // Review my6mm57i-qdhfyb F3 (dogfood-56 ruling 16): under a held
  // restore the placeholder's line gives both refusals.
  it("offers the placeholder under a held restore, refused twice", () => {
    const ledger = [listed(2, "F1", answered)]
    const held = [...corrected, backUpRequested(toOpen)]
    expect(lineCommand(held, ledger)).toEqual(Option.some(placeholder))
    expect(lineVerdict(placeholder, held, ledger)).toEqual(
      new NextRefused({ refusals: ["RestoreHeld", "WrongState"] }),
    )
  })

  // Dogfood-56 ruling 15: a settled finding is neither open nor
  // superseded, so the line passes over it.
  it("passes over a settled finding to the first open one", () => {
    const settled = new LedgerSettled({
      settlement: {
        changeOpId: opId(9),
        by: ChangeAuthors.Owner,
        evidence: "Fixed.",
      },
      reviewOpId: opId(4),
    })
    const ledger = [listed(2, "F1", settled), listed(2, "F2", new LedgerOpen())]
    expect(lineCommand(corrected, ledger)).toEqual(
      Option.some(qualified(2, "F2")),
    )
  })

  // Fact 10.
  it("offers the next open finding past an id with a line break", () => {
    const ledger = [
      listed(2, "F\n1", new LedgerOpen()),
      listed(2, "F2", new LedgerOpen()),
    ]
    const command = qualified(2, "F2")
    expect(lineCommand(corrected, ledger)).toEqual(Option.some(command))
    expect(lineVerdict(command, corrected, ledger)).toEqual(new NextAllowed())
  })
})
