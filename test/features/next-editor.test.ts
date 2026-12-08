// `next`'s Codex editor checks (Codex editing design, "The pin"): the
// tags in the order the command meets them, and how they join a verdict:
// an allowed verdict becomes refused with them, a refused one keeps its
// own tags first, and no tag leaves the verdict as it is.
import { describe, expect, it } from "@effect/vitest"
import { NextAllowed, NextRefused } from "../../src/domain/next.ts"
import {
  codexEditorRefusals,
  withRefusals,
} from "../../src/features/next-editor.ts"

const ready = {
  pinVerified: true,
  writablePaths: false,
  homeUsable: true,
  loginPresent: true,
}

describe("a Codex editor's checks in next", () => {
  it("names each failed check, the home before the login", () => {
    expect(codexEditorRefusals(ready)).toEqual([])
    expect(codexEditorRefusals({ ...ready, pinVerified: false })).toEqual([
      "CodexPinUnverified",
    ])
    expect(
      codexEditorRefusals({
        pinVerified: false,
        writablePaths: false,
        homeUsable: false,
        loginPresent: false,
      }),
    ).toEqual(["CodexPinUnverified", "CodexHomeRefused"])
    expect(codexEditorRefusals({ ...ready, writablePaths: true })).toEqual([
      "WritablePathsNeedClaude",
    ])
    expect(
      codexEditorRefusals({
        pinVerified: false,
        writablePaths: true,
        homeUsable: false,
        loginPresent: true,
      }),
    ).toEqual([
      "CodexPinUnverified",
      "WritablePathsNeedClaude",
      "CodexHomeRefused",
    ])
    expect(codexEditorRefusals({ ...ready, loginPresent: false })).toEqual([
      "CodexLoginMissing",
    ])
  })

  it("joins the tags to a verdict", () => {
    expect(withRefusals(new NextAllowed(), [])).toEqual(new NextAllowed())
    expect(withRefusals(new NextAllowed(), ["CodexLoginMissing"])).toEqual(
      new NextRefused({ refusals: ["CodexLoginMissing"] }),
    )
    expect(
      withRefusals(new NextRefused({ refusals: ["PinMismatch"] }), [
        "CodexPinUnverified",
      ]),
    ).toEqual(
      new NextRefused({ refusals: ["PinMismatch", "CodexPinUnverified"] }),
    )
  })
})
