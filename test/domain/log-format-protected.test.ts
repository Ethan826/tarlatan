// A `Finished` whose outcome is `ProtectedPathChanged` (Codex editing
// design, D2) needs log format 5: no release decodes that outcome, so a
// release that knows only formats 1 to 4 must refuse the log as newer
// rather than misread it. Every other `Finished` stays format 1.
import { describe, expect, it } from "@effect/vitest"
import { Finished } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { formatNeeded, raisedLogVersion } from "../../src/domain/log-format.ts"
import {
  ProtectedPathChanged,
  RateLimited,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { Option } from "effect"

const finishedWith = (outcome: Finished["outcome"]) =>
  new Finished({ opId: OpId.make("op-1"), outcome, endedAt: 0 })

describe("the format a Finished needs", () => {
  it("is 5 for a ProtectedPathChanged outcome", () => {
    const finished = finishedWith(
      new ProtectedPathChanged({ paths: ["pkg/AGENTS.md"] }),
    )
    expect(formatNeeded(finished)).toBe(5)
    expect(raisedLogVersion(4, formatNeeded(finished))).toEqual(Option.some(5))
  })

  it.each([
    new Success(),
    new Unclassified(),
    new RateLimited({ windows: [] }),
  ])("is 1 for %o", (outcome) => {
    expect(formatNeeded(finishedWith(outcome))).toBe(1)
  })
})
