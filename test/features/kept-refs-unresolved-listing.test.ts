// `withUnresolvedRefs`, `unlistedLooseNames` and `listingGap`: loose refs git
// did not list are added as unresolved; non-kept names are left out.
import { describe, it, expect } from "@effect/vitest"
import { listed } from "./kept-refs-fixtures.ts"
import {
  withUnresolvedRefs,
  unlistedLooseNames,
  listingGap,
} from "../../src/features/kept-refs.ts"
import { UnresolvedRef } from "../../src/domain/kept-ref-reading.ts"
import { Option } from "effect"

describe("withUnresolvedRefs (review 2 F2)", () => {
  it(
    "adds each loose ref git did not list as unresolved, all in name " +
      "order, and none it listed",
    () => {
      const gitListed = [
        listed("refs/tarlatan/s-1/op-1/start"),
        listed("refs/tarlatan/s-1/open"),
      ]
      const loose = [
        "refs/tarlatan/s-1/open",
        "refs/tarlatan/s-2/open",
        "refs/tarlatan/s-1/op-1/end",
      ]
      expect(withUnresolvedRefs(gitListed, loose)).toEqual([
        new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }),
        listed("refs/tarlatan/s-1/op-1/start"),
        listed("refs/tarlatan/s-1/open"),
        new UnresolvedRef({ ref: "refs/tarlatan/s-2/open" }),
      ])
    },
  )

  it(
    "is git's listing alone when every loose ref is listed or there is " +
      "none",
    () => {
      const gitListed = [listed("refs/tarlatan/s-1/open")]
      expect(withUnresolvedRefs(gitListed, ["refs/tarlatan/s-1/open"])).toEqual(
        gitListed,
      )
      expect(withUnresolvedRefs(gitListed, [])).toEqual(gitListed)
    },
  )

  it(
    "leaves out, never throws on, a loose name that is not a kept ref's " +
      "name (review 3 F4)",
    () => {
      const gitListed = [listed("refs/tarlatan/s-1/open")]
      const loose = [
        "refs/tarlatan/s-1/bad\nname",
        "refs/tarlatan/s-1/op-1/end",
      ]
      expect(withUnresolvedRefs(gitListed, loose)).toEqual([
        new UnresolvedRef({ ref: "refs/tarlatan/s-1/op-1/end" }),
        listed("refs/tarlatan/s-1/open"),
      ])
    },
  )
})

describe("unlistedLooseNames (review 3 F4)", () => {
  it(
    "names each loose name git did not " + "list, whatever it is, in its order",
    () => {
      const loose = [
        "refs/tarlatan/s-1/open",
        "refs/tarlatan/s-1/bad\nname",
        "refs/tarlatan/s-1/op-1/end",
      ]
      expect(
        unlistedLooseNames([listed("refs/tarlatan/s-1/open")], loose),
      ).toEqual(["refs/tarlatan/s-1/bad\nname", "refs/tarlatan/s-1/op-1/end"])
    },
  )
})

describe("listingGap (review 3 F3)", () => {
  it("is none for the files backend, set or not", () => {
    expect(listingGap(Option.none())).toEqual(Option.none())
    expect(listingGap(Option.some("files"))).toEqual(Option.none())
  })

  it(
    "names the storage and the dangling symbolic ref that may be missing " +
      "on any other backend",
    () => {
      const gap = Option.getOrElse(
        listingGap(Option.some("reftable")),
        () => "",
      )
      expect(gap).toContain("reftable storage")
      expect(gap).toContain("dangling symbolic ref")
    },
  )
})
