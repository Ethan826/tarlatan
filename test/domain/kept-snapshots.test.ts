// How status prints one kept ref (dogfood-8 owner ruling 6, review 2 F6):
// an absent tree or point is an absent key, as `Launched.leaderStartedAt`
// is printed, and a present one is its encoded value, never an Option
// object. A kept ref's name keeps every character git accepts, U+2028 and
// U+2029 among them, and refuses a newline (review 3 F4 re-review).
import { describe, expect, it } from "@effect/vitest"
import { Option, Result, Schema } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { KeptAtOpen, KeptRef } from "../../src/domain/kept-points.ts"
import { KeptRefReading } from "../../src/domain/kept-ref-reading.ts"

const encode = Schema.encodeUnknownResult(KeptRefReading)
const decode = Schema.decodeUnknownResult(KeptRefReading)
const decodeRef = Schema.decodeUnknownResult(KeptRef)

const tree = Revision.make("c".repeat(40))
const ref = "refs/tarlatan/s-1/open"

describe("KeptRefReading", () => {
  it("prints a present tree as its id and a present point as its tag", () => {
    const reading = {
      ref,
      tree: Option.some(tree),
      point: Option.some(new KeptAtOpen()),
      orphan: false,
    }
    const printed = { ref, tree, point: { _tag: "KeptAtOpen" }, orphan: false }
    expect(encode(reading)).toEqual(Result.succeed(printed))
    expect(decode(printed)).toEqual(Result.succeed(reading))
  })

  it("prints no key for an absent tree or point", () => {
    const reading = {
      ref,
      tree: Option.none(),
      point: Option.none(),
      orphan: true,
    }
    expect(encode(reading)).toEqual(Result.succeed({ ref, orphan: true }))
    expect(decode({ ref, orphan: true })).toEqual(Result.succeed(reading))
  })
})

describe("KeptRef", () => {
  it("keeps a name git accepts that holds U+2028 or U+2029", () => {
    const lineSeparator = "refs/tarlatan/s-1/line sep"
    const paragraphSeparator = "refs/tarlatan/s-1/para sep"
    expect(decodeRef(lineSeparator)).toEqual(Result.succeed(lineSeparator))
    expect(decodeRef(paragraphSeparator)).toEqual(
      Result.succeed(paragraphSeparator),
    )
  })

  it(
    "refuses a name that holds a newline anywhere, or sits outside the " +
      "namespace",
    () => {
      expect(Result.isFailure(decodeRef("refs/tarlatan/s-1/bad\nname"))).toBe(
        true,
      )
      expect(Result.isFailure(decodeRef("refs/tarlatan/s-1/open\n"))).toBe(true)
      expect(Result.isFailure(decodeRef("refs/tarlatan/\n"))).toBe(true)
      expect(Result.isFailure(decodeRef("refs/tarlatan/"))).toBe(true)
      expect(Result.isFailure(decodeRef("refs/heads/main"))).toBe(true)
    },
  )
})
