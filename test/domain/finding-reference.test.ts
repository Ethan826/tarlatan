// Qualified finding ids (dogfood-14 owner ruling 6): an owner's word is
// qualified when it holds `:` and its text before the first `:` decodes
// as an op id; the rest, colons included, is the finding id. Any other
// word is a bare finding id, as before. `qualifiedFindingId` writes what
// `findingReference` reads back.
import { describe, expect, it } from "@effect/vitest"
import { Option } from "effect"
import {
  findingReference,
  qualifiedFindingId,
} from "../../src/domain/findings.ts"
import { OpId } from "../../src/domain/ids.ts"

const op = OpId.make("op-7")

describe("findingReference", () => {
  it("splits a qualified word at its first colon", () => {
    expect(findingReference("op-7:F2")).toEqual({
      reviewOpId: Option.some(op),
      findingId: "F2",
    })
    expect(findingReference("op-7:R2:F1")).toEqual({
      reviewOpId: Option.some(op),
      findingId: "R2:F1",
    })
    expect(findingReference("op-7:")).toEqual({
      reviewOpId: Option.some(op),
      findingId: "",
    })
  })

  it("keeps a word bare when it has no colon or its prefix is no op id", () => {
    expect(findingReference("F2")).toEqual({
      reviewOpId: Option.none(),
      findingId: "F2",
    })
    expect(findingReference(":F2")).toEqual({
      reviewOpId: Option.none(),
      findingId: ":F2",
    })
    expect(findingReference("a b:F2")).toEqual({
      reviewOpId: Option.none(),
      findingId: "a b:F2",
    })
    expect(findingReference("--edge")).toEqual({
      reviewOpId: Option.none(),
      findingId: "--edge",
    })
  })

  it("reads back what qualifiedFindingId writes", () => {
    expect(qualifiedFindingId(op, "R2:F1")).toBe("op-7:R2:F1")
    expect(findingReference(qualifiedFindingId(op, "R2:F1"))).toEqual({
      reviewOpId: Option.some(op),
      findingId: "R2:F1",
    })
  })
})
