// A log whose grants pass the safe-integer bound still folds and refuses
// further grants; `close --finished` and `--unconverged` at the limit.
import { describe, it, expect } from "@effect/vitest"
import {
  opened,
  rejected,
  closed,
  finished,
  approved,
  intended,
} from "./session-fixtures.ts"
import { granted, recorded, overruled } from "./rulings-fixtures.ts"
import { Option, Array as Arr } from "effect"
import {
  refusals,
  wrongState,
  decide,
  ok,
  twiceCorrected,
  implemented,
  good,
  lockNotHeld,
  broken,
  corrected,
} from "./command-fixtures.ts"
import {
  CorrectionsRemain,
  RoundsLimitUnsafe,
} from "../../src/features/command-rules.ts"
import {
  Correct,
  CloseKinds,
  SessionOpen,
  SessionClose,
} from "../../src/domain/session.ts"
import { foldSession } from "../../src/features/session.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  awaitsClose,
  awaitsUnconverged,
} from "../../src/features/session-phases.ts"
import { Success, ChangesRequested } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import {
  grant,
  limitOf,
  throughFourCorrections,
  withMovedHead,
} from "./command-rounds-fixtures.ts"

const unconverged = new SessionClose({ how: CloseKinds.Unconverged })

/** Review op-6, at the limit, with findings F1 and F2 recorded. */
const atLimitFindings = [...twiceCorrected, recorded(6, ["F1", "F2"])]

const atLimitOneOverruled = [...atLimitFindings, ...overruled(6, "F1", 1)]

const atLimitBothOverruled = [...atLimitOneOverruled, ...overruled(6, "F2", 2)]

/** The twice-corrected session whose last review succeeded instead. */
const atLimitClean = Arr.append(
  Arr.dropRight(twiceCorrected, 1),
  finished(6, new Success()),
)

/** One correction, then a review that asks for changes: one below the limit. */
const oneBelow = [
  ...corrected,
  approved(3, Roles.Reviewer),
  intended(4, Roles.Reviewer),
  finished(4, new ChangesRequested()),
]

describe("a replayed log whose grants pass the safe-integer bound", () => {
  /**
   * A hand-edited log: `SessionOpened`, then a schema-valid grant the rule
   * would refuse.
   */
  const replayed = [opened(), granted(Number.MAX_SAFE_INTEGER)]
  /** Two such grants, whose sum is no longer exact. */
  const replayedTwice = [...replayed, granted(Number.MAX_SAFE_INTEGER)]

  it("folds to a limit of exactly Number.MAX_SAFE_INTEGER", () => {
    expect(limitOf(replayed)).toEqual(Option.some(Number.MAX_SAFE_INTEGER))
    expect(limitOf(replayedTwice)).toEqual(Option.some(Number.MAX_SAFE_INTEGER))
  })

  it("returns refusals for close --unconverged without throwing", () => {
    expect(refusals(unconverged, replayed)).toEqual([
      wrongState(replayed),
      new CorrectionsRemain({ corrections: 0, limit: Number.MAX_SAFE_INTEGER }),
    ])
  })

  it("returns refusals for correct without throwing", () => {
    expect(refusals(new Correct(), replayed)).toContainEqual(
      wrongState(replayed),
    )
    expect(refusals(new Correct(), replayedTwice)).toContainEqual(
      wrongState(replayedTwice),
    )
  })

  it("refuses any further grant with saturated fields", () => {
    expect(refusals(grant(1), replayedTwice)).toEqual([
      new RoundsLimitUnsafe({ granted: Number.MAX_SAFE_INTEGER, count: 1 }),
    ])
  })
})

describe("session close --unconverged", () => {
  it(
    "is allowed at the limit with an unoverruled finding of a review " +
      "that asked for changes",
    () => {
      expect(decide(unconverged, atLimitFindings)).toEqual(ok)
      expect(decide(unconverged, atLimitOneOverruled)).toEqual(ok)
    },
  )

  it("is allowed at the limit for a review with no FindingsRecorded", () => {
    expect(decide(unconverged, twiceCorrected)).toEqual(ok)
  })

  it(
    "is allowed at a limit raised by a grant once the granted " +
      "corrections are used",
    () => {
      const { fourth } = throughFourCorrections([granted(1)])
      expect(decide(unconverged, fourth)).toEqual(ok)
    },
  )

  it("is refused with CorrectionsRemain one correction below the limit", () => {
    expect(refusals(unconverged, oneBelow)).toEqual([
      new CorrectionsRemain({ corrections: 1, limit: 2 }),
    ])
  })

  it("is refused with CorrectionsRemain after a grant lifts the limit", () => {
    expect(refusals(unconverged, [...twiceCorrected, granted(1)])).toEqual([
      new CorrectionsRemain({ corrections: 2, limit: 3 }),
    ])
  })

  it(
    "is refused with WrongState when every finding is overruled, where " +
      "--finished applies",
    () => {
      expect(refusals(unconverged, atLimitBothOverruled)).toEqual([
        wrongState(atLimitBothOverruled),
      ])
    },
  )

  it("is refused with WrongState after a Success review", () => {
    expect(refusals(unconverged, atLimitClean)).toEqual([
      wrongState(atLimitClean),
    ])
  })

  it(
    "is refused with WrongState while an implement awaits its handoff, " +
      "its corrections short as well",
    () => {
      expect(refusals(unconverged, implemented)).toEqual([
        wrongState(implemented),
        new CorrectionsRemain({ corrections: 0, limit: 2 }),
      ])
    },
  )

  it("is refused with WrongState in Rejected", () => {
    const rejectedAtLimit = [...twiceCorrected, rejected(6)]
    expect(refusals(unconverged, rejectedAtLimit)).toEqual([
      wrongState(rejectedAtLimit),
    ])
  })

  it(
    "needs the lock, and no attestation, worktree check, pin, report or " +
      "snapshot",
    () => {
      expect(
        refusals(unconverged, twiceCorrected, { ...good, lockHeld: false }),
      ).toEqual([lockNotHeld])
      expect(decide(unconverged, twiceCorrected, broken)).toEqual(ok)
    },
  )

  it("is not refused by a moved HEAD", () => {
    expect(decide(unconverged, twiceCorrected, withMovedHead(good))).toEqual(ok)
  })

  it(
    "leaves the session ended unconverged, and session open allowed " +
      "after it",
    () => {
      const ended = [...twiceCorrected, closed(CloseKinds.Unconverged)]
      expect(foldSession(ended).state).toMatchObject({
        _tag: "SessionEnded",
        how: CloseKinds.Unconverged,
      })
      expect(decide(new SessionOpen(), ended)).toEqual(ok)
    },
  )
})

describe("at the limit, exactly one of --finished and --unconverged", () => {
  const closeFinished = new SessionClose({ how: CloseKinds.Finished })
  const cases: ReadonlyArray<readonly [string, ReadonlyArray<ProjectEvent>]> = [
    ["no FindingsRecorded", twiceCorrected],
    ["two findings, none overruled", atLimitFindings],
    ["two findings, one overruled", atLimitOneOverruled],
    ["two findings, both overruled", atLimitBothOverruled],
  ]

  it.each(cases)("applies with %s", (_name, log) => {
    const state = foldSession(log).state
    expect(awaitsClose(state) !== awaitsUnconverged(state)).toBe(true)
    const allowedKinds = Arr.filter([closeFinished, unconverged], (close) =>
      Arr.isReadonlyArrayEmpty(refusals(close, log)),
    )
    expect(Arr.length(allowedKinds)).toBe(1)
  })
})
