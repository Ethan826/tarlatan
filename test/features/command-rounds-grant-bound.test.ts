// `rounds grant` at the safe-integer bound: the largest grant that keeps the
// limit exact is allowed, and any larger one is refused.
import { describe, it, expect } from "@effect/vitest"
import { RoundsLimitUnsafe } from "../../src/features/command-rules.ts"
import { maxCorrections } from "../../src/features/correction-limit.ts"
import { decide, ok, refusals, twiceCorrected } from "./command-fixtures.ts"
import { grant, limitOf } from "./command-rounds-fixtures.ts"
import { opened, closed } from "./session-fixtures.ts"
import { granted } from "./rulings-fixtures.ts"
import { Option } from "effect"
import { CloseKinds } from "../../src/domain/session.ts"
import { secondSession } from "./command-rounds-other-session.ts"

describe("rounds grant at the safe-integer bound", () => {
  /**
   * The largest count a session with no grant may be granted: its limit is then
   * exactly the largest safe integer.
   */
  const largest = Number.MAX_SAFE_INTEGER - maxCorrections
  const earlierCount = 5

  it(
    "allows the largest grant that keeps the limit a safe integer, and " +
      "refuses one more",
    () => {
      expect(decide(grant(largest), [opened()])).toEqual(ok)
      expect(refusals(grant(largest + 1), [opened()])).toEqual([
        new RoundsLimitUnsafe({ granted: 0, count: largest + 1 }),
      ])
    },
  )

  it("counts the session's earlier grants", () => {
    const afterEarlier = [opened(), granted(earlierCount)]
    expect(decide(grant(largest - earlierCount), afterEarlier)).toEqual(ok)
    expect(refusals(grant(largest - earlierCount + 1), afterEarlier)).toEqual([
      new RoundsLimitUnsafe({
        granted: earlierCount,
        count: largest - earlierCount + 1,
      }),
    ])
  })

  it(
    "leaves an exact limit after the largest grant, and refuses any " +
      "grant past it",
    () => {
      const atBound = [opened(), granted(largest)]
      expect(limitOf(atBound)).toEqual(Option.some(Number.MAX_SAFE_INTEGER))
      expect(refusals(grant(1), atBound)).toEqual([
        new RoundsLimitUnsafe({ granted: largest, count: 1 }),
      ])
    },
  )

  it("does not count a grant of an earlier session", () => {
    const next = [
      ...twiceCorrected,
      granted(largest),
      closed(CloseKinds.Unconverged),
      ...secondSession,
    ]
    expect(decide(grant(largest), next)).toEqual(ok)
  })
})
