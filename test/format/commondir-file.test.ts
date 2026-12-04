// The decoder of a linked worktree's `commondir` file (review F4A): the
// path as written, with every trailing newline and carriage return
// dropped, as git reads it; nothing left is none.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { decodeCommonDirFile } from "../../src/format/commondir-file.ts"

describe("decodeCommonDirFile", () => {
  it(
    "decodes a relative or an absolute path, dropping the trailing line " +
      "ends",
    () => {
      expect(decodeCommonDirFile("../..\n")).toEqual(Option.some("../.."))
      expect(decodeCommonDirFile("/repo/.git\r\n\n")).toEqual(
        Option.some("/repo/.git"),
      )
      expect(decodeCommonDirFile("/repo/.git")).toEqual(
        Option.some("/repo/.git"),
      )
    },
  )

  it(
    "keeps everything else, a leading space and an inner newline " + "included",
    () => {
      expect(decodeCommonDirFile(" /a\nb\n")).toEqual(Option.some(" /a\nb"))
    },
  )

  it("decodes an empty file or line ends alone to none", () => {
    expect(decodeCommonDirFile("")).toEqual(Option.none())
    expect(decodeCommonDirFile("\n\r\n")).toEqual(Option.none())
  })
})
