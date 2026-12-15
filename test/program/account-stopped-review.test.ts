// After a review its reviewer stopped (dogfood-40b2 ruling 2; new
// behavior), the findings a correction could answer are those its handoff
// reported at the recorded digest: each one the copy answers is
// attributed to the correction, with its path, and the one it leaves out
// is shown left out; an id added to the editable copy is not answered,
// for such a copy breaks the contract and is printed whole. The session
// is account-stopped-cases.ts's. Base stub: `account` without
// justification. Counterexamples: the editable copy as its own authority;
// a renderer that attributes nothing.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import {
  ContractCopy,
  CorrectionJustified,
  FreeFormCopy,
} from "../../src/domain/account-justification.ts"
import { op } from "../features/account-fixtures.ts"
import { contractText, section, utf8 } from "./account-copy-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { inState } from "./account-state-files.ts"
import {
  copy,
  copyNameOf,
  f1,
  f2,
  f9,
  handoff,
  printedOf,
  sessionWith,
  shown,
  stateWith,
} from "./account-stopped-cases.ts"
import { repository } from "./account-trees.ts"

describe("tl account after a stopped review", () => {
  it.effect("attributes each reported finding the copy answers", () =>
    Effect.gen(function* () {
      const { built } = yield* justifiedOver(
        sessionWith(handoff, copy),
        repository,
        stateWith(handoff, copy),
      )
      expect(built.justifications[2]).toEqual(
        new CorrectionJustified({
          round: 1,
          reviewOpId: Option.some(op(2)),
          copy: new ContractCopy({
            path: inState(copyNameOf(copy)),
            answered: [shown(f1, "review.txt", true)],
            leftOut: [shown(f2, "a.txt", false)],
            notes: Option.none(),
          }),
          paths: [{ path: "review.txt", findings: ["op-2:F1"] }],
        }),
      )
      expect(built.complete).toBe(true)
      const printed = yield* printedOf(built)
      expect(printed.status).toBe(0)
      expect(printed.text).toContain(
        "- row 3, correction 1: finding op-2:F1 (major), path " +
          "`review.txt`: answered by correction 1; not overruled; no " +
          "settlement recorded",
      )
    }),
  )

  it.effect("answers no id the editable copy added", () =>
    Effect.gen(function* () {
      const text = contractText([section(op(2), f1), section(op(2), f9)])
      const extended = utf8(text)
      const { built } = yield* justifiedOver(
        sessionWith(handoff, extended),
        repository,
        stateWith(handoff, extended),
      )
      expect(built.justifications[2]).toMatchObject({
        copy: new FreeFormCopy({ path: inState(copyNameOf(extended)), text }),
        paths: [],
      })
      const printed = yield* printedOf(built)
      expect(printed.text).not.toContain("finding op-2:F9")
      expect(printed.text).not.toContain("answered by correction 1")
    }),
  )
})
