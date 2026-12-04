// `overrule [<reviewOpId>:]<findingId>` (dogfood-14 owner ruling 6): while
// a correction is awaited, a qualified id naming the awaited review is
// judged as the bare id is; one naming another review is refused with
// `ReviewNotAwaited` naming both, alone, before the finding is looked up,
// so a qualifier that is parsed and ignored fails here; a finding recorded
// as `R2:F1` is overruled as `<op>:R2:F1`; and outside a correction a
// qualified id gets `WrongState` alone, as a bare one does.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { findingReference } from "../../src/domain/findings.ts"
import { Overrule } from "../../src/domain/session-commands.ts"
import {
  RestoreHeld,
  ReviewNotAwaited,
} from "../../src/features/command-rules.ts"
import {
  changesAsked,
  corrected,
  decide,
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
    "refuses another review's op with ReviewNotAwaited alone, naming " +
      "both reviews",
    () => {
      const refused = [
        new ReviewNotAwaited({ reviewOpId: opId(1), awaitedOpId: opId(2) }),
      ]
      expect(refusals(overruleOf("op-1:F2"), twoFindings)).toEqual(refused)
      expect(refusals(overruleOf("op-1:F9"), twoFindings)).toEqual(refused)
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

  it("gets WrongState alone outside a correction, qualified or not", () => {
    expect(refusals(overruleOf("op-1:F1"), implemented)).toEqual([
      wrongState(implemented),
    ])
    expect(refusals(overruleOf("op-2:F1"), corrected)).toEqual([
      wrongState(corrected),
    ])
    expect(refusals(overruleOf("F1"), corrected)).toEqual([
      wrongState(corrected),
    ])
  })
})

/**
 * Under a held back-up (coordinator's ruling R2, for review 1 F2):
 * `RestoreHeld` is listed with the command's other refusals, as for every
 * command, and "alone" still holds among overrule's own: `ReviewNotAwaited`
 * is never listed beside `FindingNotRecorded`, and outside a correction
 * the state's refusal is `WrongState` alone.
 */
describe("overrule with a qualified id under a held back-up", () => {
  const held = new RestoreHeld({ request: backUpRequested(toAttempt(1)) })
  const heldAwaiting = [...twoFindings, backUpRequested(toAttempt(1))]
  const heldImplemented = [...implemented, backUpRequested(toAttempt(1))]

  it("keeps RestoreHeld alone for an otherwise valid overrule", () => {
    expect(refusals(overruleOf("op-2:F2"), heldAwaiting)).toEqual([held])
    expect(refusals(overruleOf("F2"), heldAwaiting)).toEqual([held])
  })

  it(
    "lists RestoreHeld beside " + "ReviewNotAwaited, and no finding refusal",
    () => {
      const reasons = refusals(overruleOf("op-1:F9"), heldAwaiting)
      expect(reasons).toHaveLength(2)
      expect(reasons).toEqual(
        expect.arrayContaining([
          held,
          new ReviewNotAwaited({ reviewOpId: opId(1), awaitedOpId: opId(2) }),
        ]),
      )
    },
  )

  it("lists RestoreHeld beside WrongState outside a correction", () => {
    const reasons = refusals(overruleOf("op-1:F1"), heldImplemented)
    expect(reasons).toHaveLength(2)
    expect(reasons).toEqual(
      expect.arrayContaining([held, wrongState(heldImplemented)]),
    )
  })
})
