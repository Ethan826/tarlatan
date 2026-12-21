import { describe, expect, it } from "@effect/vitest"
import { looseNamesUnder } from "../../src/runtime/snapshot-refs.ts"

describe("loose refs depth-first walk (dogfood-49b1)", () => {
  it("walks 2,000 nested directories in depth-first order", () => {
    const root = "refs/tarlatan/"
    const deepest = `${root}${"d/".repeat(2_000)}`
    const read = (path: string) =>
      path === `/git/${deepest}` ? ["leaf", "ignored.lock"] : ["d", "sibling"]
    const stat = (path: string) => ({
      isDirectory: () => path.endsWith("/d"),
      isFile: () => !path.endsWith("/d"),
      isSymbolicLink: () => false,
    })
    const expected = [
      `${deepest}leaf`,
      ...Array.from(
        { length: 2_000 },
        (_, index) => `${root}${"d/".repeat(1_999 - index)}sibling`,
      ),
    ]
    expect(looseNamesUnder(read, stat)("/git", root)).toEqual(expected)
  })
})
