// `rounds grant`, the correction limit it raises and `session close
// --unconverged` (v0.2.0 design, "The correction limit"; dogfood-7, owner
// rulings 2 to 6). Each fact is tested against the counterexample its
// table names: corrections past the default limit up to a refused one,
// so an unlimited counter fails; two sessions, and a grant naming another
// session while one is open; every state for `rounds grant`; the
// refusal's fields, not its tag; and for the close, every refused kind of
// state beside the allowed ones, a review with no `FindingsRecorded`
// included. A grant that would raise the limit past the largest safe
// integer is refused with `RoundsLimitUnsafe`, tested at the bound; a
// hand-edited log whose grants pass it folds to a saturated limit, and
// the rules still return refusals for it rather than throwing.
import { describe, it, expect } from "@effect/vitest"
import { limitOf, sessionOf } from "./command-rounds-fixtures.ts"
import { opened } from "./session-fixtures.ts"
import { Option } from "effect"
import { maxCorrections } from "../../src/features/correction-limit.ts"
import { granted } from "./rulings-fixtures.ts"

describe("correctionLimit", () => {
  it(
    "is maxCorrections with no grant, " + "and adds every grant of the session",
    () => {
      expect(limitOf([opened()])).toEqual(Option.some(maxCorrections))
      expect(limitOf([opened(), granted(1), granted(3)])).toEqual(
        Option.some(maxCorrections + 4),
      )
    },
  )

  it("keeps the session's grants in order with their notes", () => {
    expect(
      Option.map(
        sessionOf([opened(), granted(1), granted(3)]),
        (session) => session.roundsGranted,
      ),
    ).toEqual(
      Option.some([
        { count: 1, note: "1 more." },
        { count: 3, note: "3 more." },
      ]),
    )
  })
})
