// `quotaReleased`: a reading releases a quota hold only when taken after the
// hold, ingested after it, from the same boot, and in the held window; never
// without a monotonic stamp, and not by the wall clock passing the reset time.
import { describe, it, expect } from "@effect/vitest"
import { bootA, reading, t0, stamp, inputFor, bootB } from "./fixtures.ts"
import { Windows } from "../../src/domain/window.ts"
import { Quota } from "../../src/domain/holds.ts"
import { quotaReleased } from "../../src/features/holds.ts"
import { Option } from "effect"
import { quota } from "./holds-fixtures.ts"

describe("quotaReleased", () => {
  const fresh = (micros: number, seq: number, used: number, bootId = bootA) =>
    reading({
      seq,
      usedPercent: used,
      resetsAt: t0 + 3_600_000,
      mono: stamp(micros, bootId),
    })
  const weekly = reading({
    seq: 9,
    window: Windows.Weekly,
    usedPercent: 0,
    mono: stamp(600_000_000),
  })
  const released = (
    hold: Quota,
    readings: ReadonlyArray<ReturnType<typeof reading>>,
  ) =>
    quotaReleased(
      hold,
      inputFor(readings, { nowMono: Option.some(stamp(600_000_000)) }),
    )

  it(
    "releases on a reading after the " + "hold by clock and seq that allows",
    () => {
      expect(released(quota(), [fresh(500_000_000, 6, 10), weekly])).toBe(true)
    },
  )

  it("does not release on a reading observed before the hold", () => {
    expect(released(quota(), [fresh(50, 6, 10), weekly])).toBe(false)
  })

  it(
    "does not release on a reading ingested at or before the hold's " +
      "ledger seq",
    () => {
      expect(released(quota(), [fresh(500_000_000, 5, 10), weekly])).toBe(false)
    },
  )

  it("does not release on a reading from another boot", () => {
    expect(released(quota(), [fresh(500_000_000, 6, 10, bootB), weekly])).toBe(
      false,
    )
  })

  it("does not release on a post-hold reading that does not allow", () => {
    expect(released(quota(), [fresh(500_000_000, 6, 69), weekly])).toBe(false)
  })

  it(
    "never releases a hold without a " + "monotonic stamp or with no windows",
    () => {
      expect(
        released(quota([Windows.FiveHour], Option.none()), [
          fresh(500_000_000, 6, 10),
          weekly,
        ]),
      ).toBe(false)
      expect(released(quota([]), [fresh(500_000_000, 6, 10), weekly])).toBe(
        false,
      )
    },
  )

  it("is not released by the wall clock passing the reset time", () => {
    const passed = quotaReleased(
      quota(),
      inputFor([fresh(50, 6, 10), weekly], {
        now: t0 + 7_200_000,
        nowMono: Option.some(stamp(600_000_000)),
      }),
    )
    expect(passed).toBe(false)
  })
})
