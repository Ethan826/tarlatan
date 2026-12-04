// `collidingIgnoredFiles`: an ignored file collides when its path is an entry
// of the target, lies below a link the target holds, or shares a path key;
// and the path keys themselves: Unicode normalization and case folding.
import { describe, it, expect } from "@effect/vitest"
import {
  collidingIgnoredFiles,
  normalizedPathKey,
  caseFoldedPathKey,
} from "../../src/features/restore.ts"
import { Array as Arr } from "effect"
import { Revision } from "../../src/domain/ids.ts"
import { type TreeEntry, TreeEntryTypes } from "../../src/domain/attributes.ts"
import { blobA, composedE, decomposedE, file } from "./restore-fixtures.ts"

const treeId = Revision.make("c".repeat(40))

/** `É` decomposed: `E` and U+0301 COMBINING ACUTE ACCENT. */
const decomposedUpperE = "É"

/** Greek small letter sigma: U+03C3. */
const sigma = "σ"

/**
 * Greek small letter final sigma: U+03C2. Lowercasing leaves it apart from
 * {@link sigma}; case folding does not.
 */
const finalSigma = "ς"

/** Latin small letter sharp s: U+00DF, whose full case folding is `ss`. */
const sharpS = "ß"

/** A tree entry at `path`. */
const dir = (path: string): TreeEntry => ({
  mode: "040000",
  type: TreeEntryTypes.Tree,
  object: treeId,
  path,
})

describe("collidingIgnoredFiles", () => {
  it(
    "names an ignored file inside a " + "directory the target has as a file",
    () => {
      expect(
        collidingIgnoredFiles(
          ["e/k.log", "d/k.log"],
          [file("e"), dir("d"), file("d/x")],
          normalizedPathKey,
        ),
      ).toEqual(["e/k.log"])
    },
  )

  it(
    "names an ignored file whose own path is any entry of the target, a " +
      "tree included",
    () => {
      expect(
        collidingIgnoredFiles(
          ["k.log", "e"],
          [file("k.log"), dir("e"), file("e/z")],
          normalizedPathKey,
        ),
      ).toEqual(["k.log", "e"])
    },
  )

  it("names an ignored file below a symbolic link the target holds", () => {
    expect(
      collidingIgnoredFiles(
        ["l/k.log"],
        [file("l", blobA, "120000")],
        normalizedPathKey,
      ),
    ).toEqual(["l/k.log"])
  })

  it(
    "names no ignored file whose ancestors are trees of the target or " +
      "absent from it",
    () => {
      expect(
        collidingIgnoredFiles(
          ["d/k.log", "new/k.log", "k.log"],
          [dir("d"), file("d/x"), file("a")],
          normalizedPathKey,
        ),
      ).toEqual([])
    },
  )

  it(
    "case-folded, names an ignored file whose ancestor or own path the " +
      "target spells in another case",
    () => {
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
    },
  )

  it(
    "case-folded, names an ignored file when the target spells its " +
      "ancestor twice, a tree and a file",
    () => {
      expect(
        collidingIgnoredFiles(
          ["x/k.log"],
          [dir("X"), file("X/y"), file("x")],
          caseFoldedPathKey,
        ),
      ).toEqual(["x/k.log"])
    },
  )

  it(
    "under either key, names an ignored file whose ancestor or own path " +
      "the target spells composed and it decomposed (R2)",
    () => {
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
    },
  )

  it(
    "case-folded, names a decomposed upper-case ancestor against a " +
      "composed lower-case file (R2)",
    () => {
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
    },
  )
})

describe("the path keys (owner ruling R2)", () => {
  it(
    "give a composed and a decomposed name one key, and fold case only " +
      "when case-folded",
    () => {
      expect(normalizedPathKey(decomposedE)).toEqual(
        normalizedPathKey(composedE),
      )
      expect(caseFoldedPathKey(decomposedUpperE)).toEqual(
        caseFoldedPathKey(composedE),
      )
      expect(normalizedPathKey(decomposedUpperE)).not.toEqual(
        normalizedPathKey(composedE),
      )
    },
  )

  it(
    "case-folded, equate the pairs lowercasing alone misses: σ and ς, ß " +
      "and ss (review 3 F2)",
    () => {
      expect(caseFoldedPathKey(sigma)).toEqual(caseFoldedPathKey(finalSigma))
      expect(caseFoldedPathKey(sharpS)).toEqual(caseFoldedPathKey("ss"))
      expect(normalizedPathKey(sigma)).not.toEqual(
        normalizedPathKey(finalSigma),
      )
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
    },
  )
})
