// Filling the patch placeholders in one pass (correction F8): `filledSlots`
// puts each placeholder's text in, keeps a `$` in a text as it is, leaves
// a placeholder whose operation it is not given as it was, and keeps a NUL
// outside a placeholder. Counterexample: a fill that reads `$&` as a
// pattern or drops an unknown placeholder.
import { describe, expect, it } from "@effect/vitest"
import { OpId } from "../../src/domain/ids.ts"
import { filledSlots, patchSlot } from "../../src/format/brief-patch.ts"

const a = OpId.make("op-a")
const b = OpId.make("op-b")
const unknown = OpId.make("op-z")

describe("filledSlots (correction F8)", () => {
  it("fills every placeholder with its own text", () => {
    const brief = `head ${patchSlot(a)} mid ${patchSlot(b)} tail`
    expect(filledSlots(brief, { [a]: "A", [b]: "B$&" })).toBe(
      "head A mid B$& tail",
    )
  })

  it("leaves a placeholder it is not given, and a stray NUL", () => {
    const brief = `x\u0000y ${patchSlot(unknown)} ${patchSlot(a)}`
    expect(filledSlots(brief, { [a]: "A" })).toBe(
      `x\u0000y ${patchSlot(unknown)} A`,
    )
  })

  it("leaves a brief with no placeholder as it is", () => {
    expect(filledSlots("plain", { [a]: "A" })).toBe("plain")
  })
})
