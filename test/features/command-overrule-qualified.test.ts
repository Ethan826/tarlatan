// `overrule [<reviewOpId>:]<findingId>` (dogfood-14 owner ruling 6, as
// dogfood-55 ruling 9 replaces it for qualified ids): while a correction
// is awaited, a qualified id naming the awaited review is judged as the
// bare id is; a finding recorded as `R2:F1` is overruled as `<op>:R2:F1`;
// any other qualified id, in any open session with no incomplete attempt,
// is judged by what the ledger lists for its review, so a qualifier that
// is parsed and ignored fails here; and a bare id outside a correction
// gets `WrongState` alone, as before.
//
// Changed by dogfood-55 ("Rules"): the cases that expected
// `ReviewNotAwaited` for another review's op now expect what the ledger
// fact gives (`FindingNotListed` with nothing listed, acceptance when the
// finding is listed open); the cases that expected `WrongState` for a
// qualified id outside a correction now expect `FindingNotListed`, since
// the state allows an overrule elsewhere there. The bare-id cases stay.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  type FindingDisposition,
  LedgerFinding,
  LedgerOpen,
} from "../../src/domain/account-ledger.ts"
import { findingReference } from "../../src/domain/findings.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import {
  FindingNotListed,
  RestoreHeld,
} from "../../src/features/command-rules.ts"
import {
  changesAsked,
  corrected,
  decide,
  good,
  implemented,
  ok,
  refusals,
  wrongState,
} from "./command-fixtures.ts"
import { backUpRequested, toAttempt } from "./line-requests.ts"
import { recorded } from "./rulings-fixtures.ts"
import { opId } from "./session-fixtures.ts"

/** The `Overrule` the owner's word names, read as the CLI reads it. */
const overruleOf = (word: string) => {
  const reference = findingReference(word)
  return new Overrule({
    findingId: reference.findingId,
    reviewOpId: reference.reviewOpId,
  })
}

/** Finding `findingId` of attempt n as the ledger lists it. */
const listed = (
  n: number,
  findingId: string,
  disposition: FindingDisposition = new LedgerOpen(),
) =>
  new LedgerFinding({
    qualifiedId: `${opId(n)}:${findingId}`,
    reviewOpId: opId(n),
    findingId,
    severity: "major",
    path: Option.none(),
    disposition,
  })

/** The checks with `entries` as the ledger fact. */
const withLedger = (entries: ReadonlyArray<LedgerFinding>): CommandChecks => ({
  ...good,
  ledger: entries,
})

const twoFindings = [...changesAsked, recorded(2, ["F1", "F2"])]

describe("overrule with a qualified id", () => {
  it(
    "overrules a finding of the awaited review named by its op, as the " +
      "bare id does",
    () => {
      expect(decide(overruleOf("op-2:F2"), twoFindings)).toEqual(ok)
      expect(decide(overruleOf("F2"), twoFindings)).toEqual(ok)
    },
  )

  it(
    "judges another review's op by the ledger: refused as not listed " +
      "with nothing listed, accepted when the ledger lists it open",
    () => {
      expect(refusals(overruleOf("op-1:F2"), twoFindings)).toEqual([
        new FindingNotListed({ reviewOpId: opId(1), findingId: "F2" }),
      ])
      expect(refusals(overruleOf("op-1:F9"), twoFindings)).toEqual([
        new FindingNotListed({ reviewOpId: opId(1), findingId: "F9" }),
      ])
      const listedOpen = withLedger([listed(1, "F2")])
      const decided = decide(overruleOf("op-1:F2"), twoFindings, listedOpen)
      expect(decided).toEqual(ok)
      expect(refusals(overruleOf("op-1:F2"), twoFindings)).not.toEqual(
        refusals(overruleOf("op-2:F2"), twoFindings),
      )
    },
  )

  it(
    "overrules a finding whose own id " + "holds a colon by its qualified id",
    () => {
      const colon = [...changesAsked, recorded(2, ["R2:F1"])]
      expect(overruleOf("op-2:R2:F1")).toEqual(
        new Overrule({ findingId: "R2:F1", reviewOpId: Option.some(opId(2)) }),
      )
      expect(decide(overruleOf("op-2:R2:F1"), colon)).toEqual(ok)
    },
  )

  it(
    "outside a correction, judges a qualified id by the ledger and " +
      "refuses a bare one with WrongState alone",
    () => {
      expect(refusals(overruleOf("op-1:F1"), implemented)).toEqual([
        new FindingNotListed({ reviewOpId: opId(1), findingId: "F1" }),
      ])
      expect(refusals(overruleOf("op-2:F1"), corrected)).toEqual([
        new FindingNotListed({ reviewOpId: opId(2), findingId: "F1" }),
      ])
      const listedOpen = withLedger([listed(2, "F1")])
      expect(decide(overruleOf("op-2:F1"), corrected, listedOpen)).toEqual(ok)
      expect(refusals(overruleOf("F1"), corrected)).toEqual([
        wrongState(corrected),
      ])
    },
  )
})

/**
 * Under a held back-up (coordinator's ruling R2, for review 1 F2):
 * `RestoreHeld` is listed with the command's other refusals, as for every
 * command, and "alone" still holds among overrule's own: one finding
 * refusal at most, and outside a correction a bare id's state refusal is
 * `WrongState` alone.
 */
describe("overrule with a qualified id under a held back-up", () => {
  const held = new RestoreHeld({ request: backUpRequested(toAttempt(1)) })
  const heldAwaiting = [...twoFindings, backUpRequested(toAttempt(1))]
  const heldImplemented = [...implemented, backUpRequested(toAttempt(1))]

  it("keeps RestoreHeld alone for an otherwise valid overrule", () => {
    expect(refusals(overruleOf("op-2:F2"), heldAwaiting)).toEqual([held])
    expect(refusals(overruleOf("F2"), heldAwaiting)).toEqual([held])
  })

  it("lists RestoreHeld beside FindingNotListed, and nothing else", () => {
    const reasons = refusals(overruleOf("op-1:F9"), heldAwaiting)
    expect(reasons).toHaveLength(2)
    expect(reasons).toEqual(
      expect.arrayContaining([
        held,
        new FindingNotListed({ reviewOpId: opId(1), findingId: "F9" }),
      ]),
    )
  })

  it(
    "lists RestoreHeld beside the ledger's refusal for a qualified id " +
      "and beside WrongState for a bare one, outside a correction",
    () => {
      const qualified = refusals(overruleOf("op-1:F1"), heldImplemented)
      expect(qualified).toHaveLength(2)
      expect(qualified).toEqual(
        expect.arrayContaining([
          held,
          new FindingNotListed({ reviewOpId: opId(1), findingId: "F1" }),
        ]),
      )
      const bare = refusals(overruleOf("F1"), heldImplemented)
      expect(bare).toHaveLength(2)
      expect(bare).toEqual(
        expect.arrayContaining([held, wrongState(heldImplemented)]),
      )
    },
  )
})
