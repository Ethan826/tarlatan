// The decoder of `git rev-parse --show-ref-format` (review F3C): only one
// known storage format on one line is git's answer; the argument echoed
// back by a git that does not know the option, as 2.43 does with exit 0,
// an unknown name, or any other shape decodes to none.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import { decodeRefFormat } from "../../src/format/ref-format.ts"

describe("decodeRefFormat", () => {
  it("decodes each known format on one line", () => {
    expect(decodeRefFormat("files\n")).toEqual(Option.some("files"))
    expect(decodeRefFormat("reftable\n")).toEqual(Option.some("reftable"))
  })

  it(
    "decodes the echoed --show-ref-format of a git that does not know the " +
      "option to none",
    () => {
      expect(decodeRefFormat("--show-ref-format\n")).toEqual(Option.none())
    },
  )

  it(
    "decodes an unknown name, a missing newline, a second line or nothing " +
      "to none",
    () => {
      expect(decodeRefFormat("packed\n")).toEqual(Option.none())
      expect(decodeRefFormat("files")).toEqual(Option.none())
      expect(decodeRefFormat("files\nfiles\n")).toEqual(Option.none())
      expect(decodeRefFormat(" files\n")).toEqual(Option.none())
      expect(decodeRefFormat("")).toEqual(Option.none())
    },
  )
})
