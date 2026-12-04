// The restore's pure judgments (v0.2.0 design, "The restore", step 1;
// dogfood-8 owner ruling 7; the oracle's `precheck`, review I4): the
// `.gitignore` files that differ between two trees, the ignored files that
// are `.gitignore` files themselves, and the ignored files that collide
// with the target, a tree entry included, each under a conservative path
// equivalence: NFC-normalized, and case-folded too when `core.ignorecase`
// is true (owner ruling R2 on review 2 F1).
import { describe, it, expect } from "@effect/vitest"
import {
  differingIgnoreFiles,
  normalizedPathKey,
  caseFoldedPathKey,
  ambiguousIgnoreFiles,
  selfIgnoredIgnoreFiles,
} from "../../src/features/restore.ts"
import { Array as Arr } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { blobA, composedE, decomposedE, file } from "./restore-fixtures.ts"

const blobB = Revision.make("b".repeat(40))

describe("differingIgnoreFiles", () => {
  it(
    "names a .gitignore in one tree and not the other, or with another " +
      "blob or mode, at any depth",
    () => {
      const current = [
        file(".gitignore"),
        file("sub/.gitignore", blobA),
        file("deep/x/.gitignore"),
        file("a.txt", blobA),
      ]
      const target = [
        file("sub/.gitignore", blobB),
        file("deep/x/.gitignore", blobA, "100755"),
        file("other/.gitignore"),
        file("a.txt", blobB),
      ]
      expect(differingIgnoreFiles(current, target, normalizedPathKey)).toEqual([
        ".gitignore",
        "sub/.gitignore",
        "deep/x/.gitignore",
        "other/.gitignore",
      ])
    },
  )

  it(
    "names nothing when every .gitignore is the same blob at the same " +
      "mode, whatever else differs",
    () => {
      expect(
        differingIgnoreFiles(
          [file(".gitignore"), file("a.txt", blobA)],
          [file(".gitignore"), file("a.txt", blobB)],
          normalizedPathKey,
        ),
      ).toEqual([])
      expect(
        differingIgnoreFiles([file("x.gitignore")], [], normalizedPathKey),
      ).toEqual([])
    },
  )

  it(
    "case-folded, names a .gitignore spelled in another case, and one " +
      "whose spelling changed",
    () => {
      expect(
        differingIgnoreFiles([file("sub/.GitIgnore")], [], caseFoldedPathKey),
      ).toEqual(["sub/.GitIgnore"])
      expect(
        differingIgnoreFiles(
          [file("Sub/.gitignore")],
          [file("sub/.gitignore")],
          caseFoldedPathKey,
        ),
      ).toEqual(["Sub/.gitignore", "sub/.gitignore"])
      expect(
        differingIgnoreFiles(
          [file("sub/.gitignore")],
          [file("sub/.gitignore")],
          caseFoldedPathKey,
        ),
      ).toEqual([])
    },
  )

  it(
    "compares every .gitignore at its exact path, so an unchanged " +
      "spelling hides no changed one with its NFC key (review 3 F1)",
    () => {
      const current = [
        file(`${decomposedE}/.gitignore`, blobA),
        file(`${composedE}/.gitignore`, blobB),
      ]
      const target = [
        file(`${decomposedE}/.gitignore`, blobA),
        file(`${composedE}/.gitignore`, blobA),
      ]
      Arr.forEach([normalizedPathKey, caseFoldedPathKey], (key) => {
        expect(differingIgnoreFiles(current, target, key)).toEqual([
          `${composedE}/.gitignore`,
        ])
        expect(differingIgnoreFiles(target, current, key)).toEqual([
          `${composedE}/.gitignore`,
        ])
      })
    },
  )
})

describe("ambiguousIgnoreFiles (review 3 F1)", () => {
  it(
    "names the distinct .gitignore paths of one tree that share an NFC " +
      "key, in either tree",
    () => {
      const both = [
        file(`${decomposedE}/.gitignore`),
        file(`${composedE}/.gitignore`),
        file("a/.gitignore"),
      ]
      const one = [file(`${composedE}/.gitignore`), file("a/.gitignore")]
      Arr.forEach([normalizedPathKey, caseFoldedPathKey], (key) => {
        expect(ambiguousIgnoreFiles(both, one, key)).toEqual([
          `${decomposedE}/.gitignore`,
          `${composedE}/.gitignore`,
        ])
        expect(ambiguousIgnoreFiles(one, both, key)).toEqual([
          `${decomposedE}/.gitignore`,
          `${composedE}/.gitignore`,
        ])
        expect(ambiguousIgnoreFiles(one, one, key)).toEqual([])
      })
    },
  )

  it(
    "case-folded, names two spellings in different cases too, and only " +
      "then",
    () => {
      const cases = [
        file("Sub/.gitignore"),
        file("sub/.gitignore"),
        file("sub/x.txt"),
      ]
      expect(ambiguousIgnoreFiles(cases, [], normalizedPathKey)).toEqual([])
      expect(ambiguousIgnoreFiles([], cases, caseFoldedPathKey)).toEqual([
        "Sub/.gitignore",
        "sub/.gitignore",
      ])
    },
  )
})

describe("selfIgnoredIgnoreFiles", () => {
  it("names the ignored files that are .gitignore files", () => {
    expect(
      selfIgnoredIgnoreFiles(
        ["build/.gitignore", "k.log", ".gitignore", "x.gitignore"],
        normalizedPathKey,
      ),
    ).toEqual(["build/.gitignore", ".gitignore"])
  })

  it("case-folded, names an ignored .GITIGNORE too", () => {
    expect(
      selfIgnoredIgnoreFiles(["build/.GITIGNORE"], normalizedPathKey),
    ).toEqual([])
    expect(
      selfIgnoredIgnoreFiles(["build/.GITIGNORE"], caseFoldedPathKey),
    ).toEqual(["build/.GITIGNORE"])
  })
})
