// The decoder of `git config --get` for a string setting (review 3 F3):
// one non-empty newline-terminated line decodes to its value, anything
// else does not.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { decodeConfigValue } from "../../src/format/config-value.ts"

describe("decodeConfigValue", () => {
  it("decodes one value on one line", () => {
    expect(decodeConfigValue("reftable\n")).toEqual(Result.succeed("reftable"))
    expect(decodeConfigValue("files\n")).toEqual(Result.succeed("files"))
  })

  it(
    "refuses a missing newline, two lines, an empty value and empty " +
      "output",
    () => {
      expect(Result.isFailure(decodeConfigValue("reftable"))).toBe(true)
      expect(Result.isFailure(decodeConfigValue("a\nb\n"))).toBe(true)
      expect(Result.isFailure(decodeConfigValue("\n"))).toBe(true)
      expect(Result.isFailure(decodeConfigValue(""))).toBe(true)
    },
  )
})
