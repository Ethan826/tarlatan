import { describe, expect, it } from "@effect/vitest"
import { readAllWith } from "../../src/runtime/partial-read.ts"

describe("positional descriptor reads (dogfood-49b1)", () => {
  it("reads every byte in 200,000 one-byte reads", () => {
    const expected = Uint8Array.from(
      { length: 200_000 },
      (_, index) => index % 251,
    )
    const bytes = new Uint8Array(expected.length)
    const positions: Array<number> = []
    const wrongArguments: Array<number> = []
    const read = readAllWith((descriptor, buffer, offset, length, position) => {
      if (descriptor !== 7 || length !== bytes.length - offset)
        wrongArguments.push(offset)
      positions.push(position)
      buffer.set(expected.subarray(offset, offset + 1), offset)
      return 1
    })(7, bytes, 0, 11)
    expect(read).toBe(bytes.length)
    expect(wrongArguments).toEqual([])
    expect(positions).toEqual(Array.from(bytes, (_, index) => index + 11))
    expect(bytes).toEqual(expected)
  })

  it("stops at the first zero read, keeping the offset so far", () => {
    const bytes = Uint8Array.of(9, 0, 0, 0)
    const positions: Array<number> = []
    const read = readAllWith(
      (_descriptor, buffer, offset, _length, position) => {
        positions.push(position)
        if (positions.length === 3) return 0
        buffer.set(Uint8Array.of(position), offset)
        return 1
      },
    )(7, bytes, 1, 11)
    expect(read).toBe(3)
    expect(positions).toEqual([11, 12, 13])
    expect(bytes).toEqual(Uint8Array.of(9, 11, 12, 0))
  })
})
