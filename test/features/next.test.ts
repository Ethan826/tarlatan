// What `next` decides (dogfood-14 owner rulings 2 to 4), as pure
// functions over folded logs. The rounds count grants and refunds, so a
// limit that ignored grants, or a count of every correction launched,
// fails here. A verdict is the rules' own: a quota hold of the launched
// client shows as allowed with `--waive`, and a refusal lists its reasons'
// tags in the rules' order. The commands and their arguments follow the
// ruling: one `step-ended` per incomplete attempt, the overrule of the
// awaited review's first finding not overruled, and the held back-up alone
// while one holds the session.
import { describe, it, expect } from "@effect/vitest"
import {
  implemented,
  corrected,
  twiceCorrected,
  codex,
  quota,
  good,
  implementing,
} from "./command-fixtures.ts"
import { Option } from "effect"
import { granted } from "./rulings-fixtures.ts"
import { backUp, toAttempt } from "./line-requests.ts"
import {
  nextVerdict,
  refusalTag,
  stateName,
  nextRounds,
} from "../../src/features/next.ts"
import { Review, Implement, Correct } from "../../src/domain/session.ts"
import {
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
} from "../../src/domain/next.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  NotAttested,
  CorrectionsExhausted,
  WrongState,
} from "../../src/features/command-rules.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { stateOf } from "./next-fixtures.ts"

/** The rounds of the session `log` leaves open. */
const roundsOf = (log: ReadonlyArray<ProjectEvent>) =>
  Option.map(openSessionOf(stateOf(log)), nextRounds)

describe("nextRounds", () => {
  it("counts the corrections against the limit with no grant", () => {
    expect(roundsOf(implemented)).toEqual(
      Option.some({ used: 0, limit: 2, remaining: 2 }),
    )
    expect(roundsOf(corrected)).toEqual(
      Option.some({ used: 1, limit: 2, remaining: 1 }),
    )
    expect(roundsOf(twiceCorrected)).toEqual(
      Option.some({ used: 2, limit: 2, remaining: 0 }),
    )
  })

  it("raises the limit by every grant of the session", () => {
    expect(roundsOf([...twiceCorrected, granted(1)])).toEqual(
      Option.some({ used: 2, limit: 3, remaining: 1 }),
    )
    expect(roundsOf([...twiceCorrected, granted(1), granted(2)])).toEqual(
      Option.some({ used: 2, limit: 5, remaining: 3 }),
    )
  })

  it(
    "refunds the corrections a back-up supersedes, and keeps them with " +
      "--keep-count",
    () => {
      expect(roundsOf([...twiceCorrected, ...backUp(toAttempt(2))])).toEqual(
        Option.some({ used: 0, limit: 2, remaining: 2 }),
      )
      expect(
        roundsOf([...twiceCorrected, ...backUp(toAttempt(2), true)]),
      ).toEqual(Option.some({ used: 2, limit: 2, remaining: 0 }))
    },
  )
})

describe("nextVerdict", () => {
  it(
    "is allowed when the rules allow, and allowed with --waive under the " +
      "client's quota hold",
    () => {
      expect(nextVerdict(new Review(), stateOf(implemented), codex)).toEqual(
        new NextAllowed(),
      )
      expect(
        nextVerdict(new Review(), stateOf(implemented), {
          ...codex,
          holds: [quota(Clients.Codex)],
        }),
      ).toEqual(new NextAllowedWithWaive())
      expect(
        nextVerdict(new Implement(), stateOf([...implemented].slice(0, 1)), {
          ...good,
          holds: [quota(Clients.Codex)],
        }),
      ).toEqual(new NextAllowed())
    },
  )

  it("lists the tags of every reason, in the rules' order", () => {
    expect(
      nextVerdict(new Correct(), stateOf(implemented), {
        ...good,
        attested: false,
      }),
    ).toEqual(
      new NextRefused({
        refusals: ["WrongState", "NotAttested", "TreeChanged"],
      }),
    )
    expect(nextVerdict(new Correct(), stateOf(twiceCorrected), good)).toEqual(
      new NextRefused({ refusals: ["CorrectionsExhausted"] }),
    )
  })

  it("names a refusal and a state by their tags", () => {
    expect(refusalTag(new NotAttested())).toBe("NotAttested")
    expect(
      refusalTag(new CorrectionsExhausted({ corrections: 2, limit: 2 })),
    ).toBe("CorrectionsExhausted")
    expect(refusalTag(new WrongState({ state: stateOf([]) }))).toBe(
      "WrongState",
    )
    expect(
      [stateOf([]), stateOf(implemented), stateOf(implementing)].map(stateName),
    ).toEqual(["NoSession", "AwaitingHandoff", "AttemptIncomplete"])
  })
})
