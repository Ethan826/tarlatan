import { describe, expect, it } from "@effect/vitest"
import { isTemporary } from "../../src/runtime/stdout-write-errors.ts"

describe("stdout's temporary write errors (dogfood-49b1)", () => {
  it("counts a full descriptor and a signal as temporary", () => {
    expect(
      ["EAGAIN", "EWOULDBLOCK", "EINTR"].map((code) => isTemporary({ code })),
    ).toEqual([true, true, true])
  })

  it("counts any other error as permanent", () => {
    expect(
      [
        { code: "EPIPE" },
        { code: "EBADF" },
        { code: 11 },
        new Error("no code"),
        undefined,
      ].map(isTemporary),
    ).toEqual([false, false, false, false, false])
  })
})
