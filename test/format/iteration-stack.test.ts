import { describe, expect, it } from "@effect/vitest"
import { Formatter, Option } from "effect"
import { decodeCommonDirFile } from "../../src/format/commondir-file.ts"
import { filesFlaw } from "../../src/format/test-command-patterns.ts"

describe("long format inputs (dogfood-49b1)", () => {
  it("drops 200,000 trailing line ends, preserving the path", () => {
    expect(decodeCommonDirFile(` /a\nb${"\n".repeat(200_000)}`)).toEqual(
      Option.some(" /a\nb"),
    )
    expect(decodeCommonDirFile("\n".repeat(200_000))).toEqual(Option.none())
  })

  it("checks the effective start after 200,000 prefixes", () => {
    const pattern = `${"./".repeat(200_000)}-file`
    expect(filesFlaw([pattern])).toEqual(
      Option.some(
        `has the file pattern ${Formatter.formatJson(pattern)}, ` +
          "which starts with -",
      ),
    )
  })
})
