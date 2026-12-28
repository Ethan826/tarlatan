// The shared session record's Domain (dogfood-22 owner rulings 1 to 3 and
// 9): the note's rule, counted in code points; the change event and its
// kept point round-trip through the log's schema; the change point's ref
// and message; and the format each needs, a `SnapshotKept` at any other
// point staying at 2.
import { describe, expect, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import { ChangeNote } from "../../src/domain/change-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import {
  keptCommitMessage,
  keptRefName,
} from "../../src/domain/kept-snapshots.ts"
import { batchFormat, formatNeeded } from "../../src/domain/log-format.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { knownLogVersion } from "../../src/domain/store-version.ts"
import { SessionId } from "../../src/domain/session.ts"
import { changeRecorded, keptAtChange, keptAtEnd } from "./change-fixtures.ts"

const noteOk = (text: string) =>
  Result.isSuccess(Schema.decodeUnknownResult(ChangeNote)(text))

/** A supplementary character: one code point, two UTF-16 units. */
const supplementary = "\u{1F600}"

describe("ChangeNote", () => {
  it("accepts one line of 1 to 500 code points, kept as given", () => {
    expect(noteOk("x")).toBe(true)
    expect(noteOk("  spaced  ")).toBe(true)
    expect(noteOk(supplementary.repeat(500))).toBe(true)
    expect(Schema.decodeUnknownResult(ChangeNote)("  a ")).toEqual(
      Result.succeed("  a "),
    )
  })

  it("refuses an empty or blank note and one past 500 code points", () => {
    expect(noteOk("")).toBe(false)
    expect(noteOk("   ")).toBe(false)
    expect(noteOk(supplementary.repeat(501))).toBe(false)
    expect(noteOk("x".repeat(501))).toBe(false)
  })

  it("refuses every character that would break the line", () => {
    const breaking = [
      "\u0000",
      "\n",
      "\r",
      "\t",
      "\u001f",
      "\u007f",
      "\u0085",
      " ",
      " ",
    ]
    breaking.forEach((character) => {
      expect(noteOk(`a${character}b`)).toBe(false)
    })
    expect(noteOk("a\u0084b")).toBe(true)
  })
})

describe("the change events in the log", () => {
  it("round-trips ChangeRecorded and SnapshotKept(KeptAtChange)", () => {
    const encode = Schema.encodeUnknownResult(ProjectEvent)
    const decode = Schema.decodeUnknownResult(ProjectEvent)
    const roundTrip = (event: ProjectEvent) =>
      Result.flatMap(encode(event), decode)
    expect(roundTrip(changeRecorded)).toEqual(Result.succeed(changeRecorded))
    expect(roundTrip(keptAtChange)).toEqual(Result.succeed(keptAtChange))
    expect(Result.map(encode(keptAtChange), JSON.stringify)).toEqual(
      Result.succeed(
        JSON.stringify({
          _tag: "SnapshotKept",
          sessionId: "s-1",
          point: { _tag: "KeptAtChange", opId: "op-7" },
          tree: "b".repeat(40),
          ref: "refs/tarlatan/s-1/op-7/change",
          excludeDigest:
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        }),
      ),
    )
  })

  it(
    "needs format 5 for each of them alone, 2 for any other SnapshotKept, " +
      "and the release knows 6 (5 until dogfood-55)",
    () => {
      expect(knownLogVersion).toBe(6)
      expect(formatNeeded(changeRecorded)).toBe(5)
      expect(formatNeeded(keptAtChange)).toBe(5)
      expect(formatNeeded(keptAtEnd)).toBe(2)
      expect(batchFormat([keptAtEnd])).toBe(2)
      expect(batchFormat([keptAtEnd, changeRecorded])).toBe(5)
      expect(batchFormat([keptAtChange, keptAtEnd])).toBe(5)
    },
  )
})

describe("the change point's ref", () => {
  const point = new KeptAtChange({ opId: OpId.make("op-7") })

  it("is refs/tarlatan/<session>/<op>/change with its own message", () => {
    expect(keptRefName(SessionId.make("s-1"), point)).toEqual(
      Option.some("refs/tarlatan/s-1/op-7/change"),
    )
    expect(keptCommitMessage(SessionId.make("s-1"), point)).toBe(
      "tarlatan: session s-1, op op-7, kept at change",
    )
  })

  it("is refused for an id that is not ref-safe", () => {
    expect(
      keptRefName(
        SessionId.make("s-1"),
        new KeptAtChange({ opId: OpId.make("op.7") }),
      ),
    ).toEqual(Option.none())
    expect(keptRefName(SessionId.make("s.1"), point)).toEqual(Option.none())
  })
})
