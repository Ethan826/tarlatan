import { describe, expect, it } from "@effect/vitest"
import { writeAllWith } from "../../src/runtime/partial-write.ts"

describe("descriptor writes (dogfood-49b1)", () => {
  it("writes every byte in 200,000 one-byte writes", () => {
    const bytes = Uint8Array.from(
      { length: 200_000 },
      (_, index) => index % 251,
    )
    const output = new Uint8Array(bytes.length)
    const offsets: Array<number> = []
    const wrongArguments: Array<number> = []
    const written = writeAllWith((descriptor, buffer, offset, length) => {
      if (descriptor !== 7 || length !== bytes.length - offset)
        wrongArguments.push(offset)
      offsets.push(offset)
      output.set(buffer.subarray(offset, offset + 1), offset)
      return 1
    })(7, bytes, 0)
    expect(written).toBe(bytes.length)
    expect(wrongArguments).toEqual([])
    expect(offsets).toEqual(Array.from(bytes, (_, index) => index))
    expect(output).toEqual(bytes)
  })

  it("retries the same offset after a zero write", () => {
    const bytes = Uint8Array.of(10, 20, 30)
    const output = new Uint8Array(bytes.length)
    const offsets: Array<number> = []
    const written = writeAllWith((_descriptor, buffer, offset) => {
      offsets.push(offset)
      if (offsets.length === 2) return 0
      output.set(buffer.subarray(offset, offset + 1), offset)
      return 1
    })(7, bytes, 0)
    expect(written).toBe(3)
    expect(offsets).toEqual([0, 1, 1, 2])
    expect(output).toEqual(bytes)
  })
})
