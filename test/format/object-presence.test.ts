// The decoder of `git cat-file -e <oid>`'s exit code, the keeper's
// per-ref lookup (dogfood-8a3 ruling 1): an object that exists, one that
// is missing, which is a value and never a failure, and any other exit,
// which is no answer.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { decodeObjectPresence } from "../../src/format/object-presence.ts"

/** The exit code git uses when it dies, as `cat-file -e` does on a name it
 * cannot parse. */
const fatalExit = 128

/** An exit code git's `cat-file -e` does not give. */
const otherExit = 2

describe("decodeObjectPresence", () => {
  it("reads exit 0 as an object that exists", () => {
    expect(decodeObjectPresence(0)).toEqual(Option.some(true))
  })

  it("reads exit 1 as a missing object, a value rather than a failure", () => {
    expect(decodeObjectPresence(1)).toEqual(Option.some(false))
  })

  it("reads any other exit as no answer", () => {
    expect(decodeObjectPresence(fatalExit)).toEqual(Option.none())
    expect(decodeObjectPresence(otherExit)).toEqual(Option.none())
  })
})
