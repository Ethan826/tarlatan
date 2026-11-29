// The decoder of `git config --type=bool --get` (dogfood-8, owner ruling
// R1 on review F1): git's two canonical lines decode, anything else does
// not.
import { describe, expect, it } from "@effect/vitest"
import { Result } from "effect"
import { decodeConfigBool } from "../../src/format/config-bool.ts"

describe("decodeConfigBool", () => {
  it("decodes git's canonical true and false lines", () => {
    expect(decodeConfigBool("true\n")).toEqual(Result.succeed(true))
    expect(decodeConfigBool("false\n")).toEqual(Result.succeed(false))
  })

  it("refuses any other spelling, a missing newline and empty output", () => {
    expect(Result.isFailure(decodeConfigBool("yes\n"))).toBe(true)
    expect(Result.isFailure(decodeConfigBool("true"))).toBe(true)
    expect(Result.isFailure(decodeConfigBool(""))).toBe(true)
  })
})
