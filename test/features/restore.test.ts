// The restore's pure judgments (v0.2.0 design, "The restore", step 1;
// dogfood-8 owner ruling 7; the oracle's `precheck`, review I4): the
// `.gitignore` files that differ between two trees, the ignored files that
// are `.gitignore` files themselves, and the ignored files that collide
// with the target, a tree entry included, each under a conservative path
// equivalence: NFC-normalized, and case-folded too when `core.ignorecase`
// is true (owner ruling R2 on review 2 F1).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr } from "effect"
import { type TreeEntry, TreeEntryTypes } from "../../src/domain/attributes.ts"
import { Revision } from "../../src/domain/ids.ts"
import {
  ambiguousIgnoreFiles,
  caseFoldedPathKey,
  collidingIgnoredFiles,
  differingIgnoreFiles,
  normalizedPathKey,
  selfIgnoredIgnoreFiles,
} from "../../src/features/restore.ts"

const blobA = Revision.make("a".repeat(40))
const blobB = Revision.make("b".repeat(40))
const treeId = Revision.make("c".repeat(40))

/** `é` composed: U+00E9. */
const composedE = "é"

/** `é` decomposed: `e` and U+0301 COMBINING ACUTE ACCENT. */
const decomposedE = "é"

/** `É` decomposed: `E` and U+0301 COMBINING ACUTE ACCENT. */
const decomposedUpperE = "É"

/** Greek small letter sigma: U+03C3. */
const sigma = "σ"

/** Greek small letter final sigma: U+03C2. Lowercasing leaves it apart from {@link sigma}; case folding does not. */
const finalSigma = "ς"

/** Latin small letter sharp s: U+00DF, whose full case folding is `ss`. */
const sharpS = "ß"

/** A regular file entry at `path` holding `object`. */
const file = (path: string, object = blobA, mode = "100644"): TreeEntry => ({
  mode,
  type: TreeEntryTypes.Blob,
  object,
  path,
})

/** A tree entry at `path`. */
const dir = (path: string): TreeEntry => ({
  mode: "040000",
  type: TreeEntryTypes.Tree,
  object: treeId,
  path,
})

describe("differingIgnoreFiles", () => {
  it("names a .gitignore in one tree and not the other, or with another blob or mode, at any depth", () => {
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
  })

  it("names nothing when every .gitignore is the same blob at the same mode, whatever else differs", () => {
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
  })

  it("case-folded, names a .gitignore spelled in another case, and one whose spelling changed", () => {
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
  })

  it("compares every .gitignore at its exact path, so an unchanged spelling hides no changed one with its NFC key (review 3 F1)", () => {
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
  })
})

describe("ambiguousIgnoreFiles (review 3 F1)", () => {
  it("names the distinct .gitignore paths of one tree that share an NFC key, in either tree", () => {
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
  })

  it("case-folded, names two spellings in different cases too, and only then", () => {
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
  })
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

describe("collidingIgnoredFiles", () => {
  it("names an ignored file inside a directory the target has as a file", () => {
    expect(
      collidingIgnoredFiles(
        ["e/k.log", "d/k.log"],
        [file("e"), dir("d"), file("d/x")],
        normalizedPathKey,
      ),
    ).toEqual(["e/k.log"])
  })

  it("names an ignored file whose own path is any entry of the target, a tree included", () => {
    expect(
      collidingIgnoredFiles(
        ["k.log", "e"],
        [file("k.log"), dir("e"), file("e/z")],
        normalizedPathKey,
      ),
    ).toEqual(["k.log", "e"])
  })

  it("names an ignored file below a symbolic link the target holds", () => {
    expect(
      collidingIgnoredFiles(
        ["l/k.log"],
        [file("l", blobA, "120000")],
        normalizedPathKey,
      ),
    ).toEqual(["l/k.log"])
  })

  it("names no ignored file whose ancestors are trees of the target or absent from it", () => {
    expect(
      collidingIgnoredFiles(
        ["d/k.log", "new/k.log", "k.log"],
        [dir("d"), file("d/x"), file("a")],
        normalizedPathKey,
      ),
    ).toEqual([])
  })

  it("case-folded, names an ignored file whose ancestor or own path the target spells in another case", () => {
    expect(
      collidingIgnoredFiles(["E/keep.log"], [file("e")], normalizedPathKey),
    ).toEqual([])
    expect(
      collidingIgnoredFiles(["E/keep.log"], [file("e")], caseFoldedPathKey),
    ).toEqual(["E/keep.log"])
    expect(
      collidingIgnoredFiles(["K.LOG"], [file("k.log")], caseFoldedPathKey),
    ).toEqual(["K.LOG"])
    expect(
      collidingIgnoredFiles(
        ["D/k.log"],
        [dir("d"), file("d/x")],
        caseFoldedPathKey,
      ),
    ).toEqual([])
  })

  it("case-folded, names an ignored file when the target spells its ancestor twice, a tree and a file", () => {
    expect(
      collidingIgnoredFiles(
        ["x/k.log"],
        [dir("X"), file("X/y"), file("x")],
        caseFoldedPathKey,
      ),
    ).toEqual(["x/k.log"])
  })

  it("under either key, names an ignored file whose ancestor or own path the target spells composed and it decomposed (R2)", () => {
    expect(composedE).not.toEqual(decomposedE)
    Arr.forEach([normalizedPathKey, caseFoldedPathKey], (key) => {
      expect(
        collidingIgnoredFiles(
          [`${decomposedE}/keep.log`],
          [file(composedE)],
          key,
        ),
      ).toEqual([`${decomposedE}/keep.log`])
      expect(
        collidingIgnoredFiles([decomposedE], [file(composedE)], key),
      ).toEqual([decomposedE])
      expect(
        collidingIgnoredFiles(
          [`${composedE}/keep.log`],
          [file(decomposedE)],
          key,
        ),
      ).toEqual([`${composedE}/keep.log`])
    })
  })

  it("case-folded, names a decomposed upper-case ancestor against a composed lower-case file (R2)", () => {
    expect(
      collidingIgnoredFiles(
        [`${decomposedUpperE}/keep.log`],
        [file(composedE)],
        normalizedPathKey,
      ),
    ).toEqual([])
    expect(
      collidingIgnoredFiles(
        [`${decomposedUpperE}/keep.log`],
        [file(composedE)],
        caseFoldedPathKey,
      ),
    ).toEqual([`${decomposedUpperE}/keep.log`])
  })
})

describe("the path keys (owner ruling R2)", () => {
  it("give a composed and a decomposed name one key, and fold case only when case-folded", () => {
    expect(normalizedPathKey(decomposedE)).toEqual(normalizedPathKey(composedE))
    expect(caseFoldedPathKey(decomposedUpperE)).toEqual(
      caseFoldedPathKey(composedE),
    )
    expect(normalizedPathKey(decomposedUpperE)).not.toEqual(
      normalizedPathKey(composedE),
    )
  })

  it("case-folded, equate the pairs lowercasing alone misses: σ and ς, ß and ss (review 3 F2)", () => {
    expect(caseFoldedPathKey(sigma)).toEqual(caseFoldedPathKey(finalSigma))
    expect(caseFoldedPathKey(sharpS)).toEqual(caseFoldedPathKey("ss"))
    expect(normalizedPathKey(sigma)).not.toEqual(normalizedPathKey(finalSigma))
    expect(
      collidingIgnoredFiles(
        [`${finalSigma}/keep.log`],
        [file(sigma)],
        caseFoldedPathKey,
      ),
    ).toEqual([`${finalSigma}/keep.log`])
    expect(
      collidingIgnoredFiles(
        [`${sharpS}/keep.log`],
        [file("SS")],
        caseFoldedPathKey,
      ),
    ).toEqual([`${sharpS}/keep.log`])
    expect(
      collidingIgnoredFiles(
        [`${finalSigma}/keep.log`],
        [file(sigma)],
        normalizedPathKey,
      ),
    ).toEqual([])
  })
})
