// The decoder of `git for-each-ref --format=%(refname)%00%(objectname)`
// over `refs/tarlatan/` (dogfood-8 owner rulings 5 and 6, dogfood-8a3
// ruling 1): each line decodes into its ref and the object id it holds,
// whether that object exists or not, which the keeper looks up per ref;
// the decoder is otherwise strict, so a listing that does not end in a
// newline, or a line that is not a kept ref and an object, makes the whole
// listing undecodable, never a shorter one, as does a commit whose tree
// line holds a bad id. The cases of each ref's tree, beside a kept commit
// or none for a tree or a blob, are in `test/features/kept-refs.test.ts`
// (`entryOfNamed`), where the tree is now resolved (dogfood-8a4 F3). A
// malformed tree id is refused both by `decodeCommitTree` and by
// `decodeRevParseRevision`, the decoder of the recorded-tree command the
// keeper now runs; the refusal through the keeper's own lookup is in
// `test/program/snapshot-keeper.test.ts` (dogfood-8a5 F3).
import { describe, expect, it } from "@effect/vitest"
import { Result, String } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { NamedRef } from "../../src/domain/kept-ref-reading.ts"
import { decodeCommitTree } from "../../src/format/commit-tree.ts"
import { decodeRefListing } from "../../src/format/ref-listing.ts"
import { decodeRevParseRevision } from "../../src/format/rev-parse.ts"

const commit = Revision.make("a".repeat(40))
const tree = Revision.make("b".repeat(40))

/** The number of hex digits in a SHA-1 object id. */
const objectIdLength = 40

describe("decodeRefListing", () => {
  it("decodes no output as no refs", () => {
    expect(decodeRefListing("")).toEqual(Result.succeed([]))
  })

  it("decodes each line into its ref and object, in git's order", () => {
    const output =
      `refs/tarlatan/s-1/op-1/end\0${commit}\n` +
      `refs/tarlatan/s-1/open\0${tree}\n`
    expect(decodeRefListing(output)).toEqual(
      Result.succeed([
        new NamedRef({ ref: "refs/tarlatan/s-1/op-1/end", object: commit }),
        new NamedRef({ ref: "refs/tarlatan/s-1/open", object: tree }),
      ]),
    )
  })

  it(
    "decodes a ref whose object is missing like any other, beside a kept " +
      "commit (dogfood-8a3)",
    () => {
      const missing = Revision.make(String.repeat(objectIdLength)("1"))
      const output =
        `refs/tarlatan/s-1/op-8/end\0${missing}\n` +
        `refs/tarlatan/s-1/open\0${commit}\n`
      expect(decodeRefListing(output)).toEqual(
        Result.succeed([
          new NamedRef({ ref: "refs/tarlatan/s-1/op-8/end", object: missing }),
          new NamedRef({ ref: "refs/tarlatan/s-1/open", object: commit }),
        ]),
      )
    },
  )

  it(
    "decodes a name git accepts that holds U+2028 or U+2029, beside the " +
      "others (review 3 F4 re-review)",
    () => {
      const lineSeparator = "refs/tarlatan/s-1/line sep"
      const paragraphSeparator = "refs/tarlatan/s-1/para sep"
      const output =
        `${lineSeparator}\0${commit}\n` +
        `refs/tarlatan/s-1/open\0${commit}\n` +
        `${paragraphSeparator}\0${commit}\n`
      expect(decodeRefListing(output)).toEqual(
        Result.succeed([
          new NamedRef({ ref: lineSeparator, object: commit }),
          new NamedRef({ ref: "refs/tarlatan/s-1/open", object: commit }),
          new NamedRef({ ref: paragraphSeparator, object: commit }),
        ]),
      )
    },
  )

  it("refuses a listing that does not end in a newline", () => {
    expect(
      Result.isFailure(decodeRefListing(`refs/tarlatan/s-1/open\0${commit}`)),
    ).toBe(true)
  })

  it(
    "refuses a ref outside the namespace, a bad object or tree id, and a " +
      "short or empty line",
    () => {
      expect(
        Result.isFailure(decodeRefListing(`refs/heads/main\0${commit}\n`)),
      ).toBe(true)
      expect(
        Result.isFailure(decodeRefListing(`refs/tarlatan/s-1/open\0\n`)),
      ).toBe(true)
      expect(
        Result.isFailure(decodeRefListing(`refs/tarlatan/s-1/open\0xyz\n`)),
      ).toBe(true)
      expect(
        Result.isFailure(
          decodeRefListing(`refs/tarlatan/s-1/open\0\0${tree}\n`),
        ),
      ).toBe(true)
      expect(
        Result.isFailure(
          decodeRefListing(`refs/tarlatan/s-1/open\0${commit}\0xyz\n`),
        ),
      ).toBe(true)
      expect(
        Result.isFailure(decodeCommitTree(`tree xyz\nparent ${commit}\n`)),
      ).toBe(true)
      expect(Result.isFailure(decodeRevParseRevision("tree xyz\n"))).toBe(true)
      expect(Result.isFailure(decodeRevParseRevision("xyz\n"))).toBe(true)
      expect(
        Result.isFailure(decodeRefListing(`refs/tarlatan/s-1/open\n`)),
      ).toBe(true)
      expect(
        Result.isFailure(
          decodeRefListing(`refs/tarlatan/s-1/open\0${commit}\n\n`),
        ),
      ).toBe(true)
    },
  )
})
