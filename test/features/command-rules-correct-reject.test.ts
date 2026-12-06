// The `correct` and `reject` rules: `correct` only after a review that asked
// for changes, with every launch check and a changed snapshot, and not a third
// time; `reject` only while a usable attempt awaits its handoff.
import { describe, it, expect } from "@effect/vitest"
import {
  allowedIn,
  refusals,
  changesAsked,
  broken,
  failure,
  worktreeFailed,
  notAttested,
  snapshotRefused,
  good,
  lockNotHeld,
  decide,
  quota,
  viaWaiver,
  twiceCorrected,
  implemented,
  ok,
  drift,
  observed,
} from "./command-fixtures.ts"
import { Correct, Reject } from "../../src/domain/session.ts"
import {
  PinMismatch,
  HeldBy,
  ReportsNotIntact,
  TreeChanged,
  CorrectionsExhausted,
} from "../../src/features/command-rules.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Option } from "effect"
import { treeB, treeA } from "./session-fixtures.ts"

describe("correct", () => {
  it("is allowed only after a review that asked for changes", () => {
    expect(allowedIn(new Correct())).toEqual(["review with changes"])
  })

  it(
    "needs every launch check, intact reports, the attestation and a " +
      "snapshot",
    () => {
      expect(
        refusals(new Correct(), changesAsked, { ...broken, holds: [failure] }),
      ).toEqual([
        worktreeFailed,
        new PinMismatch({ provider: Clients.Claude }),
        new HeldBy({ hold: failure }),
        new ReportsNotIntact(),
        notAttested,
        snapshotRefused,
      ])
      expect(
        refusals(new Correct(), changesAsked, { ...good, lockHeld: false }),
      ).toEqual([lockNotHeld])
      expect(
        decide(new Correct(), changesAsked, {
          ...good,
          holds: [quota(Clients.Claude)],
        }),
      ).toEqual(viaWaiver)
    },
  )

  it(
    "refuses when the snapshot differs from the reviewed tree, and, as " +
      "the edit is unlogged, from the current tree",
    () => {
      const moved = { ...good, snapshot: observed(treeB) }
      expect(refusals(new Correct(), changesAsked, moved)).toEqual([
        new TreeChanged({ reviewed: Option.some(treeA), current: treeB }),
        drift(treeB),
      ])
    },
  )

  it(
    "refuses a snapshot equal to the reviewed tree that failed the raw " +
      "checks",
    () => {
      const failed = { ...good, snapshot: observed(treeA, false) }
      expect(refusals(new Correct(), changesAsked, failed)).toEqual([
        snapshotRefused,
      ])
    },
  )

  it("refuses a third correction", () => {
    expect(refusals(new Correct(), twiceCorrected)).toEqual([
      new CorrectionsExhausted({ corrections: 2, limit: 2 }),
    ])
  })
})

describe("reject", () => {
  it("is allowed only while a usable attempt awaits its handoff", () => {
    expect(allowedIn(new Reject())).toEqual([
      "usable implement",
      "review with changes",
      "clean review",
      "usable correct",
    ])
  })

  it("needs the lock and nothing else", () => {
    expect(
      refusals(new Reject(), implemented, { ...good, lockHeld: false }),
    ).toEqual([lockNotHeld])
    expect(decide(new Reject(), implemented, broken)).toEqual(ok)
  })
})
