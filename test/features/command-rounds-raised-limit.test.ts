// The correction limit raised by grants: grants add to it, a grant between
// corrections counts, and a grant of one session or naming another does not
// count in the open one.
import { describe, it, expect } from "@effect/vitest"
import {
  throughFourCorrections,
  roundAfter,
  limitOf,
  sessionOf,
} from "./command-rounds-fixtures.ts"
import { granted } from "./rulings-fixtures.ts"
import { decide, ok, refusals, twiceCorrected } from "./command-fixtures.ts"
import { Correct, CloseKinds } from "../../src/domain/session.ts"
import { CorrectionsExhausted } from "../../src/features/command-rules.ts"
import { maxCorrections } from "../../src/features/correction-limit.ts"
import { closed } from "./session-fixtures.ts"
import { Option, Array as Arr, Schema } from "effect"
import { otherSession, secondSession } from "./command-rounds-other-session.ts"

describe("the limit raised by grants", () => {
  it(
    "two grants of 1 allow a third and a fourth correction, and refuse a " +
      "fifth",
    () => {
      const { third, fourth, fifth } = throughFourCorrections([
        granted(1),
        granted(1),
      ])
      expect(decide(new Correct(), third)).toEqual(ok)
      expect(decide(new Correct(), fourth)).toEqual(ok)
      expect(refusals(new Correct(), fifth)).toEqual([
        new CorrectionsExhausted({ corrections: 4, limit: 4 }),
      ])
    },
  )

  it("a single grant of 2 does the same", () => {
    const { third, fourth, fifth } = throughFourCorrections([granted(2)])
    expect(decide(new Correct(), third)).toEqual(ok)
    expect(decide(new Correct(), fourth)).toEqual(ok)
    expect(refusals(new Correct(), fifth)).toEqual([
      new CorrectionsExhausted({ corrections: 4, limit: 4 }),
    ])
  })

  it("a grant given between corrections counts as well", () => {
    const fourth = [...twiceCorrected, granted(1), ...roundAfter(6)]
    expect(refusals(new Correct(), fourth)).toEqual([
      new CorrectionsExhausted({ corrections: 3, limit: 3 }),
    ])
    expect(decide(new Correct(), [...fourth, granted(1)])).toEqual(ok)
  })

  it("a grant in one session does not count in the next", () => {
    const earlier = [
      ...twiceCorrected,
      granted(2),
      closed(CloseKinds.Unconverged),
    ]
    const next = [...earlier, ...secondSession]
    expect(limitOf(next)).toEqual(Option.some(maxCorrections))
    expect(refusals(new Correct(), next)).toContainEqual(
      new CorrectionsExhausted({ corrections: 2, limit: 2 }),
    )
    const grantedNext = [...next, granted(2, otherSession)]
    expect(limitOf(grantedNext)).toEqual(Option.some(maxCorrections + 2))
    expect(
      Arr.filter(
        refusals(new Correct(), grantedNext),
        Schema.is(CorrectionsExhausted),
      ),
    ).toEqual([])
  })

  it(
    "a grant naming another session while one is open leaves the limit " +
      "unchanged",
    () => {
      const elsewhere = [...twiceCorrected, granted(2, otherSession)]
      expect(limitOf(elsewhere)).toEqual(Option.some(maxCorrections))
      expect(
        Option.map(sessionOf(elsewhere), (session) => session.roundsGranted),
      ).toEqual(Option.some([]))
      expect(refusals(new Correct(), elsewhere)).toEqual([
        new CorrectionsExhausted({ corrections: 2, limit: 2 }),
      ])
    },
  )
})
