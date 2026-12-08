// The tail of a check's output (dogfood-27 ruling 5), chosen from the
// archived bytes: 120 lines with a final newline in full, 121 cut to the
// last 120 under "(earlier output omitted)", a last line with no final
// newline counted as a line, and a tail past 8,192 bytes cut at the start
// on a character boundary, a byte that is not UTF-8 right at the cut shown
// as U+FFFD; the cut moves only past the rest of a well-formed sequence,
// so a stray continuation byte there stays and shows as U+FFFD (correction
// finding F2). Counterexamples: a final newline counted as a line; a cut
// inside a character; the tail chosen from decoded text; continuation bytes
// skipped by their bit pattern alone.
import { describe, expect, it } from "@effect/vitest"
import { TextEncoder } from "node:util"
import { Exited } from "../../src/domain/check-endings.ts"
import { lenientUtf8 } from "../../src/runtime/child-output.ts"
import {
  outputTail,
  tailMaxBytes,
  tailMaxLines,
} from "../../src/format/brief-check-tail.ts"
import { checksSection } from "../../src/format/brief-checks.ts"
import {
  entryOf,
  head,
  sectionOf,
  standing,
  withOutput,
} from "./brief-checks-fixtures.ts"

/** Line `n` with its newline. */
const lineAt = (n: number) => `line ${String(n)}\n`

/** Lines `first` to `last`, each `line <n>` ending in a newline. */
const lines = (first: number, last: number) => {
  const count = last - first + 1
  return Array.from({ length: count }, (_, at) => lineAt(first + at)).join("")
}

/** `text` as UTF-8 bytes. */
const bytesOf = (text: string) => new TextEncoder().encode(text)

/** A tail as its text and whether it was cut. */
const tailOf = (bytes: Uint8Array) => {
  const tail = outputTail(bytes)
  return [lenientUtf8(tail.bytes), tail.cut]
}

/** The one section an entry with `output` gives, as text. */
const sectionWith = (output: string | Uint8Array) =>
  checksSection(standing([withOutput(docs, output)])).join("")

const docs = entryOf(0, "docs", ["bun", "run", "docs"], new Exited({ code: 0 }))

/** The head of `docs` and the lines before its cut tail. */
const cutHead =
  `${head(0, "docs", '["bun","run","docs"]', "Exited(0)")}\n\n` +
  "Output:\n\n(earlier output omitted)\n\n"

describe("an output's tail (dogfood-27 ruling 5)", () => {
  it("names its bounds", () => {
    expect([tailMaxLines, tailMaxBytes]).toEqual([120, 8192])
  })

  it("keeps 120 lines with a final newline whole", () => {
    expect(tailOf(bytesOf(lines(1, 120)))).toEqual([lines(1, 120), false])
  })

  it("cuts 121 lines to the last 120", () => {
    expect(tailOf(bytesOf(lines(1, 121)))).toEqual([lines(2, 121), true])
  })

  it("counts a last line with no final newline", () => {
    const text = `${lines(1, 120)}last`
    expect(tailOf(bytesOf(text))).toEqual([`${lines(2, 120)}last`, true])
  })

  it("shows the cut under (earlier output omitted)", () => {
    const fence = "```"
    const tail = `${fence}text\n${lines(2, 121)}${fence}`
    expect(sectionWith(lines(1, 121))).toBe(sectionOf(cutHead + tail))
  })

  it("cuts past 8,192 bytes on a character boundary", () => {
    const filler = "y".repeat(8192 - 3)
    const euro = [0xe2, 0x82, 0xac]
    const prefix = [...bytesOf("xxxxxxxxxx"), ...euro, 0xff]
    const bytes = Uint8Array.from([...prefix, ...bytesOf(filler)])
    expect(bytes.byteLength - 8192).toBe(11)
    const tail = outputTail(bytes)
    expect(tail.cut).toBe(true)
    expect(tail.bytes.byteLength).toBe(8192 - 2)
    expect(Array.from(tail.bytes.subarray(0, 2))).toEqual([0xff, 0x79])
    const fence = "```"
    const shown = `${fence}text\n�${filler}\n${fence}`
    expect(sectionWith(bytes)).toBe(sectionOf(cutHead + shown))
  })

  it("owns its bytes, holding no buffer of the whole (correction F3)", () => {
    const bytes = bytesOf(lines(1, 2000))
    const tail = outputTail(bytes)
    expect(tail.bytes.buffer).not.toBe(bytes.buffer)
    expect(tail.bytes.buffer.byteLength).toBe(tail.bytes.byteLength)
  })

  it("keeps a stray 0x80 after ASCII at the cut (correction F2)", () => {
    const filler = "y".repeat(8192 - 1)
    const bytes = Uint8Array.from([0x78, 0x80, ...bytesOf(filler)])
    const tail = outputTail(bytes)
    expect([tail.cut, tail.bytes.byteLength]).toEqual([true, 8192])
    expect(Array.from(tail.bytes.subarray(0, 2))).toEqual([0x80, 0x79])
    const fence = "```"
    const shown = `${fence}text\n�${filler}\n${fence}`
    expect(sectionWith(bytes)).toBe(sectionOf(cutHead + shown))
  })

  it("keeps continuations at the cut that end no well-formed lead", () => {
    const filler = "y".repeat(8192 - 2)
    const truncated = [0xe2, 0x79, 0x82, 0x79]
    const bytes = Uint8Array.from([...truncated, ...bytesOf(filler)])
    expect(bytes.byteLength - 8192).toBe(2)
    expect(Array.from(outputTail(bytes).bytes.subarray(0, 2))).toEqual([
      0x82, 0x79,
    ])
    const overlong = [0xe0, 0x80, 0x80, 0x79]
    const second = Uint8Array.from([...overlong, ...bytesOf(filler)])
    expect(outputTail(second).bytes.byteLength).toBe(8192)
  })
})
