// The listing's `stat` column (dogfood-21 owner ruling 1): each row keeps
// its state text, a header without `STAT` fails, and a row with no state
// fails the whole listing rather than being dropped.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Result } from "effect"
import { decodePs } from "../../src/format/ps.ts"
import type { ProcessRow } from "../../src/domain/process.ts"

const header = "  PID  PGID STAT STARTED                      COMMAND\n"
const oldHeader = "  PID  PGID STARTED                      COMMAND\n"
const start = "Thu Dec  3 09:15:02 2026"

/** A row with `state` for pid `pid`. */
const row = (pid: number, state: string) =>
  `${String(pid).padStart(5)} ${String(pid).padStart(5)} ` +
  `${state.padEnd(4)} ${start}     /bin/tl await\n`

/** The states of a decoded listing, in order. */
const statesOf = (rows: ReadonlyArray<ProcessRow>) =>
  Arr.map(rows, (each) => each.state)

/** The reason a listing failed to decode, or none. */
const reasonOf = (text: string) =>
  Option.map(Result.getFailure(decodePs(text)), (failure) => failure.reason)

describe("decodePs's state column", () => {
  it("decodes Ss, R+, Z and Z+ with the state as printed", () => {
    const text =
      header + row(10, "Ss") + row(11, "R+") + row(12, "Z") + row(13, "Z+")
    expect(Result.map(decodePs(text), statesOf)).toEqual(
      Result.succeed(["Ss", "R+", "Z", "Z+"]),
    )
  })

  it("keeps the other columns of a zombie row", () => {
    expect(decodePs(`${header}${row(12, "Z")}`)).toEqual(
      Result.succeed([
        {
          pid: 12,
          pgid: 12,
          state: "Z",
          startedAt: start,
          command: "/bin/tl await",
        },
      ]),
    )
  })

  it("fails on a header without STAT", () => {
    const text = `${oldHeader}   10    10 ${start}     /bin/tl\n`
    expect(reasonOf(text)).toEqual(
      Option.some(expect.stringContaining("unexpected header")),
    )
  })

  it("fails the whole listing on a row with no state after a good row", () => {
    const stateless = `   11    11 ${start}     /bin/tl\n`
    const text = `${header}${row(10, "Ss")}${stateless}`
    expect(Result.isFailure(decodePs(text))).toBe(true)
    expect(reasonOf(text)).toEqual(
      Option.some(expect.stringContaining("undecodable row")),
    )
  })
})
