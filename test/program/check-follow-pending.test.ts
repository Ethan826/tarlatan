// The partial line `tl check --follow` keeps between polls (correction
// finding F4): each arrived chunk is added in constant time, sharing every
// earlier chunk rather than copying them, and the chunks are joined once,
// in arrival order, when a newline completes the line. Counterexample:
// `Arr.append`, which copies every earlier chunk reference on each poll,
// or a byte concatenation per poll.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option } from "effect"
import {
  noPending,
  pendingBytes,
  pendingWith,
} from "../../src/program/check-follow.ts"

const first = Uint8Array.from([0x61, 0x62])
const second = Uint8Array.from([0x63])
const third = Uint8Array.from([0x64, 0x65])

describe("the follow's partial line (correction F4)", () => {
  it("adds a chunk by sharing every earlier one, copying none", () => {
    const one = pendingWith(noPending, first)
    const two = pendingWith(one, second)
    const three = pendingWith(two, third)
    expect(Option.map(three, (node) => node.before)).toEqual(Option.some(two))
    expect(Option.exists(three, (node) => node.before === two)).toBe(true)
    expect(Option.exists(two, (node) => node.before === one)).toBe(true)
    expect(Option.exists(three, (node) => node.chunk === third)).toBe(true)
  })

  it("adds no empty chunk", () => {
    const one = pendingWith(noPending, first)
    expect(pendingWith(one, new Uint8Array())).toBe(one)
  })

  it("joins the chunks once, in the order they arrived", () => {
    const pending = Arr.reduce([first, second, third], noPending, pendingWith)
    expect(Array.from(pendingBytes(pending))).toEqual([
      0x61, 0x62, 0x63, 0x64, 0x65,
    ])
    expect(pendingBytes(noPending).byteLength).toBe(0)
  })
})
