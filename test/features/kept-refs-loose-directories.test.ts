// `looseDirectoriesOf` and `guardedDirectoriesOf`: the directories from
// `refs/tarlatan` down to each ref that the close must check.
import { describe, it, expect } from "@effect/vitest"
import {
  looseDirectoriesOf,
  guardedDirectoriesOf,
} from "../../src/features/kept-ref-paths.ts"

describe("looseDirectoriesOf (review F3A)", () => {
  it(
    "names every directory from refs/tarlatan down to the ref's own, " +
      "never the ref's file",
    () => {
      expect(looseDirectoriesOf("refs/tarlatan/s-1/op-1/end")).toEqual([
        "refs/tarlatan",
        "refs/tarlatan/s-1",
        "refs/tarlatan/s-1/op-1",
      ])
      expect(looseDirectoriesOf("refs/tarlatan/s-1/open")).toEqual([
        "refs/tarlatan",
        "refs/tarlatan/s-1",
      ])
    },
  )
})

describe("guardedDirectoriesOf (review F4A)", () => {
  it(
    "starts at the refs directory itself " + "and names each directory once",
    () => {
      expect(
        guardedDirectoriesOf([
          "refs/tarlatan/s-1/open",
          "refs/tarlatan/s-1/op-1/end",
        ]),
      ).toEqual([
        "refs",
        "refs/tarlatan",
        "refs/tarlatan/s-1",
        "refs/tarlatan/s-1/op-1",
      ])
    },
  )

  it("checks the refs directory even when nothing is listed", () => {
    expect(guardedDirectoriesOf([])).toEqual(["refs"])
  })
})
