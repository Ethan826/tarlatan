// The `TaskReview` command's rules: allowed in any state and never through the
// waiver step, refused without the lock, a passing check or a pin.
import { describe, it, expect } from "@effect/vitest"
import { foldSession } from "../../src/features/session.ts"
import {
  Allowed,
  Refused,
  Refusal,
  allowed,
} from "../../src/features/command-rules.ts"
import { Schema, Array as Arr } from "effect"
import { memberName } from "../../src/domain/member-name.ts"
import { TaskReview } from "../../src/domain/session-commands.ts"
import {
  codex,
  implemented,
  implementing,
  quota,
  failure,
} from "./command-fixtures.ts"
import { Clients } from "../../src/domain/clients.ts"

describe("the TaskReview rules", () => {
  const stateOf = (log: Parameters<typeof foldSession>[0]) =>
    foldSession(log).state
  const tagsOf = (verdict: Allowed | Refused) =>
    Schema.is(Refused)(verdict)
      ? Arr.map(verdict.reasons, (reason) =>
          memberName(Refusal.members, reason),
        )
      : []

  it(
    "allows a task review in any state, never through the waiver step, " +
      "even under Codex's quota hold",
    () => {
      expect(allowed(new TaskReview(), stateOf([]), codex)).toEqual(
        new Allowed({ waiverStep: false }),
      )
      expect(allowed(new TaskReview(), stateOf(implemented), codex)).toEqual(
        new Allowed({ waiverStep: false }),
      )
      expect(
        allowed(new TaskReview(), stateOf(implementing), {
          ...codex,
          holds: [quota(Clients.Codex)],
        }),
      ).toEqual(new Allowed({ waiverStep: false }))
    },
  )

  it(
    "refuses without the lock, with the worktree check failing, a pin " +
      "mismatch or a non-quota hold",
    () => {
      expect(
        tagsOf(
          allowed(new TaskReview(), stateOf([]), { ...codex, lockHeld: false }),
        ),
      ).toEqual(["LockNotHeld"])
      expect(
        tagsOf(
          allowed(new TaskReview(), stateOf([]), {
            ...codex,
            worktreeCheckPassed: false,
          }),
        ),
      ).toEqual(["WorktreeCheckFailed"])
      expect(
        tagsOf(
          allowed(new TaskReview(), stateOf([]), {
            ...codex,
            pinMatches: false,
          }),
        ),
      ).toEqual(["PinMismatch"])
      expect(
        tagsOf(
          allowed(new TaskReview(), stateOf([]), {
            ...codex,
            holds: [failure],
          }),
        ),
      ).toEqual(["HeldBy"])
    },
  )
})
