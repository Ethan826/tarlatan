// A UTC `lstart` text read as whole epoch seconds by its fields alone
// (dogfood-21 owner ruling 2), never through the process's time zone, so
// each read here runs with TZ set to Asia/Kolkata (UTC+5:30): a decoder
// that went through the local zone would be off by 19,800 seconds. A text
// that is no valid calendar time does not decode, and no date rolls over.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result } from "effect"
import {
  decodeUtcPs,
  utcEpochSeconds,
  utcStartOf,
} from "../../src/format/utc-start.ts"

/** Runs `check` with TZ set to Asia/Kolkata, restoring TZ afterwards. */
const inKolkata = (check: () => void) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const saved = process.env.TZ
      process.env.TZ = "Asia/Kolkata"
      return saved
    }),
    () => Effect.sync(check),
    (saved) =>
      Effect.sync(() => {
        if (saved === undefined) delete process.env.TZ
        else process.env.TZ = saved
      }),
  )

/** Asserts that `text` reads as `expected`, with TZ set to Asia/Kolkata. */
const readsAs = (text: string, expected: Option.Option<number>) =>
  inKolkata(() => {
    expect(utcEpochSeconds(text)).toEqual(expected)
  })

const header = "  PID  PGID STAT STARTED                      COMMAND\n"

describe("utcEpochSeconds", () => {
  it.effect("reads the epoch's first second as 0", () =>
    readsAs("Thu Jan  1 00:00:00 1970", Option.some(0)),
  )

  it.effect("reads a 2026 date whose one-digit day is padded", () =>
    readsAs("Thu Dec  3 09:15:02 2026", Option.some(1_796_289_302)),
  )

  it.effect("reads 29 February of a leap year", () =>
    readsAs("Tue Feb 29 12:00:00 2028", Option.some(1_835_438_400)),
  )

  it.effect("refuses a 31st of November rather than rolling it over", () =>
    readsAs("Mon Nov 31 10:00:00 2026", Option.none()),
  )

  // A decoder that rolled 31 November over to 1 December (a Tuesday) and
  // then checked the weekday would pass on the Monday fixture alone.
  it.effect("refuses a 31st of November named by its rolled-over day", () =>
    readsAs("Tue Nov 31 10:00:00 2026", Option.none()),
  )

  it.effect("refuses an hour of 24", () =>
    readsAs("Thu Dec  3 24:00:00 2026", Option.none()),
  )

  // Hour 24 of Thursday 3 December rolls over to Friday 4 December, so
  // this fixture fails a decoder that rolls over and checks the weekday.
  it.effect("refuses an hour of 24 named by its rolled-over day", () =>
    readsAs("Fri Dec  3 24:00:00 2026", Option.none()),
  )

  it.effect("refuses 29 February of a common year", () =>
    readsAs("Sun Feb 29 12:00:00 2026", Option.none()),
  )

  it.effect("refuses a weekday that does not fall on the date", () =>
    readsAs("Fri Jan  1 00:00:00 1970", Option.none()),
  )

  it.effect("refuses a text with anything after the year", () =>
    readsAs("Thu Jan  1 00:00:00 1970 x", Option.none()),
  )
})

describe("utcStartOf", () => {
  const listing =
    `${header}   10    10 Ss   Thu Jan  1 00:00:00 1970     /bin/tl\n` +
    `   11    11 S    Mon Nov 31 10:00:00 2026     /bin/tl\n`

  it("is the listed start of the pid as epoch seconds", () => {
    expect(utcStartOf(listing, 10)).toEqual(Option.some(0))
  })

  it("is none for a pid not listed, or a start that does not decode", () => {
    expect(utcStartOf(listing, 12)).toEqual(Option.none())
    expect(utcStartOf(listing, 11)).toEqual(Option.none())
    expect(utcStartOf("no listing\n", 10)).toEqual(Option.none())
  })
})

describe("decodeUtcPs", () => {
  const zombie = "   10    10 Z+   Thu Dec  3 09:15:02 2026     /bin/tl\n"
  const impossible = "   11    11 S    Mon Nov 31 10:00:00 2026     /bin/tl\n"

  it("gives each row's pid, state and start in epoch seconds", () => {
    expect(decodeUtcPs(`${header}${zombie}`)).toEqual(
      Result.succeed([{ pid: 10, state: "Z+", startedAt: 1_796_289_302 }]),
    )
  })

  it("fails the whole listing on one start that does not decode", () => {
    const decoded = decodeUtcPs(`${header}${zombie}${impossible}`)
    expect(Result.isFailure(decoded)).toBe(true)
  })
})
