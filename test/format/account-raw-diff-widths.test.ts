// The raw diff decoder takes only full object ids, 40 or 64 hexadecimal
// digits (dogfood-40b1 ruling 4; the verifier's m10b and task review F7,
// carried to dogfood-40b2; new behavior). Ids of one invalid width on both
// sides, so "ids of different lengths" cannot refuse them first, are
// refused by the header's own grammar, and so is an invalid width on
// either side beside a full id; ids of 40 or of 64 digits on both sides
// decode, and one of each is refused for their lengths. Counterexamples:
// a header pattern that takes any width on one side or both; two
// abbreviated ids of equal length accepted.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { UnsupportedReasons } from "../../src/domain/account-vocabularies.ts"
import { decodeAccountDiff } from "../../src/format/account-raw-diff.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { bytesOf } from "../program/account-fake-git.ts"

const decode = decodeAccountDiff(strictUtf8)

/** A modification of one path from an id of `from` to one of `to`. */
const modified = (from: string, to: string) =>
  bytesOf(`:100644 100644 ${from} ${to} M\0a.txt\0`)

/** How a decode ended: the reason and detail, or the ids decoded. */
const outcomeOf = (bytes: Uint8Array) =>
  Result.match(decode(bytes), {
    onFailure: (failed) => [failed.reason, failed.detail],
    onSuccess: (changes) => changes.map((each) => [each.fromId, each.toId]),
  })

/** The refusal of a header the grammar does not take. */
const unparsed = [
  UnsupportedReasons.ReadUndecodable,
  "a header that does not parse",
]

/** Widths that are no full id. */
const invalidWidths = [7, 39, 41, 63, 65]

describe("the account's raw diff decoder, by id width", () => {
  it("refuses two abbreviated ids of equal length", () => {
    for (const width of invalidWidths) {
      const outcome = outcomeOf(modified("a".repeat(width), "b".repeat(width)))
      expect([width, outcome]).toEqual([width, unparsed])
    }
  })

  it("refuses an invalid width on either side beside a full id", () => {
    for (const width of invalidWidths) {
      const short = "a".repeat(width)
      for (const full of ["b".repeat(40), "b".repeat(64)]) {
        const before = outcomeOf(modified(short, full))
        const after = outcomeOf(modified(full, short))
        expect([width, before, after]).toEqual([width, unparsed, unparsed])
      }
    }
  })

  it("decodes full ids of 40 or 64 digits, one width on both sides", () => {
    for (const width of [40, 64]) {
      const [from, to] = ["a".repeat(width), "b".repeat(width)]
      expect(outcomeOf(modified(from, to))).toEqual([[from, to]])
    }
    expect(outcomeOf(modified("a".repeat(40), "b".repeat(64)))).toEqual([
      UnsupportedReasons.ReadUndecodable,
      "ids of different lengths",
    ])
  })
})
