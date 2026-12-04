// The `retry` rule: allowed only in Interrupted with one ended attempt, the
// owner's attestation and a kept start tree, and refused in every other state,
// check or back-up hold.
import { describe, it, expect } from "@effect/vitest"
import {
  decide,
  interrupted,
  ok,
  states,
  refusals,
  implemented,
  wrongState,
  good,
  changesAsked,
} from "./command-fixtures.ts"
import { Retry } from "../../src/domain/session-commands.ts"
import { Array as Arr, Schema } from "effect"
import {
  WrongState,
  WorktreeCheckFailed,
  NotAttested,
  NoKeptStart,
  RestoreHeld,
} from "../../src/features/command-rules.ts"
import { intended, endedByOwner, opId } from "./session-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"
import { foldSession } from "../../src/features/session.ts"
import { Interrupted } from "../../src/domain/session-state.ts"
import { backUpRequested, toAttempt } from "./line-requests.ts"
import { withKept } from "./command-restore-fixtures.ts"

describe("retry's rules", () => {
  it(
    "is allowed in Interrupted with one ended attempt, attested, the " +
      "worktree check passing and its start tree kept",
    () => {
      expect(decide(new Retry(), interrupted, withKept)).toEqual(ok)
    },
  )

  it("is refused in every other state of the matrix", () => {
    Arr.forEach(Object.entries(states), ([name, log]) => {
      if (name !== "owner-ended")
        expect(
          Arr.some(refusals(new Retry(), log, withKept), Schema.is(WrongState)),
        ).toBe(true)
    })
    expect(refusals(new Retry(), implemented, withKept)).toEqual([
      wrongState(implemented),
    ])
  })

  it("is refused with two ended attempts", () => {
    const twoEnded = [
      ...interrupted,
      intended(2, Roles.Reviewer),
      endedByOwner(2),
    ]
    expect(foldSession(twoEnded).state).toBeInstanceOf(Interrupted)
    expect(refusals(new Retry(), twoEnded, withKept)).toEqual([
      wrongState(twoEnded),
    ])
  })

  it(
    "is refused with a failing worktree check, without --attest, and " +
      "with no kept start tree, each alone",
    () => {
      expect(
        refusals(new Retry(), interrupted, {
          ...withKept,
          worktreeCheckPassed: false,
        }),
      ).toEqual([new WorktreeCheckFailed()])
      expect(
        refusals(new Retry(), interrupted, { ...withKept, attested: false }),
      ).toEqual([new NotAttested()])
      expect(refusals(new Retry(), interrupted, good)).toEqual([
        new NoKeptStart({ opId: opId(1) }),
      ])
    },
  )

  it("is refused while a back-up holds the session", () => {
    const held = [...changesAsked, backUpRequested(toAttempt(1))]
    expect(refusals(new Retry(), held, withKept)).toContainEqual(
      new RestoreHeld({ request: backUpRequested(toAttempt(1)) }),
    )
  })
})
