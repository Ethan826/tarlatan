// `entryOfNamed`: decodes each listed line into its ref, object and tree,
// including names with U+2028 and refs whose object is missing.
import { describe, it, expect } from "@effect/vitest"
import { Option, Result, Array as Arr } from "effect"
import { ListedRef, UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import { Revision } from "../../src/domain/ids.ts"
import { decodeRefListing } from "../../src/format/ref-listing.ts"
import { entryOfNamed } from "../../src/features/kept-refs.ts"
import { commit, tree } from "./kept-refs-fixtures.ts"

/**
 * Each named ref of `output`, as `for-each-ref` lists it, with what its lookup
 * found, in git's order.
 */
const entriesOf = (
  output: string,
  found: ReadonlyArray<Option.Option<Option.Option<Revision>>>,
) =>
  Result.map(decodeRefListing(output), (named) =>
    Arr.zipWith(named, found, entryOfNamed),
  )

// The first three cases below held `%(tree)` in the decoder's own tests
// until dogfood-8a3 moved each ref's tree to its own lookup; they keep
// their names and assertions here, where the tree is now resolved
// (dogfood-8a4 F3, dogfood-8a4 re-review F2).
describe("entryOfNamed (dogfood-8a3 ruling 1, dogfood-8a4)", () => {
  it("decodes each line into its ref, object and tree, in git's order", () => {
    const output =
      `refs/tarlatan/s-1/op-1/end\0${commit}\n` +
      `refs/tarlatan/s-1/open\0${tree}\n`
    expect(
      entriesOf(output, [
        Option.some(Option.some(tree)),
        Option.some(Option.some(commit)),
      ]),
    ).toEqual(
      Result.succeed([
        new ListedRef({
          ref: "refs/tarlatan/s-1/op-1/end",
          object: commit,
          tree: Option.some(tree),
        }),
        new ListedRef({
          ref: "refs/tarlatan/s-1/open",
          object: tree,
          tree: Option.some(commit),
        }),
      ]),
    )
  })

  it(
    "decodes a ref that points at a tree or a blob with no tree, beside " +
      "a kept commit",
    () => {
      const output =
        `refs/tarlatan/s-1/op-1/end\0${commit}\n` +
        `refs/tarlatan/s-1/odd\0${tree}\n`
      expect(
        entriesOf(output, [
          Option.some(Option.some(tree)),
          Option.some(Option.none()),
        ]),
      ).toEqual(
        Result.succeed([
          new ListedRef({
            ref: "refs/tarlatan/s-1/op-1/end",
            object: commit,
            tree: Option.some(tree),
          }),
          new ListedRef({
            ref: "refs/tarlatan/s-1/odd",
            object: tree,
            tree: Option.none(),
          }),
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
      expect(
        entriesOf(output, [
          Option.some(Option.some(tree)),
          Option.some(Option.some(tree)),
          Option.some(Option.none()),
        ]),
      ).toEqual(
        Result.succeed([
          new ListedRef({
            ref: lineSeparator,
            object: commit,
            tree: Option.some(tree),
          }),
          new ListedRef({
            ref: "refs/tarlatan/s-1/open",
            object: commit,
            tree: Option.some(tree),
          }),
          new ListedRef({
            ref: paragraphSeparator,
            object: commit,
            tree: Option.none(),
          }),
        ]),
      )
    },
  )

  it(
    "makes a ref whose object is missing unresolved with its listed id, " +
      "beside a kept commit (dogfood-8a4 F1)",
    () => {
      const output =
        `refs/tarlatan/s-1/op-8/end\0${tree}\n` +
        `refs/tarlatan/s-1/open\0${commit}\n`
      expect(
        entriesOf(output, [Option.none(), Option.some(Option.some(tree))]),
      ).toEqual(
        Result.succeed([
          new UnresolvedRef({
            ref: "refs/tarlatan/s-1/op-8/end",
            object: Option.some(tree),
          }),
          new ListedRef({
            ref: "refs/tarlatan/s-1/open",
            object: commit,
            tree: Option.some(tree),
          }),
        ]),
      )
    },
  )

  it(
    "leaves an unresolved ref git listed no id for, such as a dangling " +
      "symbolic ref, with none (dogfood-8a4 F1)",
    () => {
      expect(
        new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }).object,
      ).toEqual(Option.none())
    },
  )
})
