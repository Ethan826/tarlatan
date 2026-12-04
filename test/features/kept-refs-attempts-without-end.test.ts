// `attemptsWithoutEndTree` names finished attempts with no kept end tree, and
// those the owner attested ended; `liesUnder` tells whether a ref name sits
// below the session's prefix.
import { describe, it, expect } from "@effect/vitest"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import {
  opened,
  intended,
  finished,
  reported,
  sessionId,
  opId,
  launched,
  endedByOwner,
} from "./session-fixtures.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { kept, otherSession } from "./kept-refs-fixtures.ts"
import { KeptAtEnd, KeptAtStart } from "../../src/domain/kept-points.ts"
import { Effect } from "effect"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { attemptsWithoutEndTree } from "../../src/features/kept-refs.ts"
import { liesUnder } from "../../src/features/kept-ref-paths.ts"

describe("attemptsWithoutEndTree", () => {
  /** Two finished attempts, then `last` for attempt 3. */
  const eventsEndingIn = (last: ReadonlyArray<ProjectEvent>) => [
    opened(),
    intended(1),
    finished(1, new Success()),
    reported(1),
    intended(2),
    finished(2, new Success()),
    reported(2),
    intended(3),
    ...last,
  ]

  /**
   * A KeptAtEnd for attempt 2 of this session, one for attempt 1 of another,
   * and a start of attempt 1.
   */
  const ends = [
    kept(
      sessionId,
      new KeptAtEnd({ opId: opId(2) }),
      "refs/tarlatan/s-1/op-2/end",
    ),
    kept(
      otherSession,
      new KeptAtEnd({ opId: opId(1) }),
      "refs/tarlatan/s-2/op-1/end",
    ),
    kept(
      sessionId,
      new KeptAtStart({ opId: opId(1) }),
      "refs/tarlatan/s-1/op-1/start",
    ),
  ]

  it.effect(
    "names a finished attempt with no KeptAtEnd of that session, and " +
      "an interrupted one with no Finished",
    () =>
      Effect.gen(function* () {
        const session = yield* Effect.fromOption(
          openSessionOf(foldSession(eventsEndingIn([launched(3)])).state),
        )
        expect(attemptsWithoutEndTree(session, ends)).toEqual([
          opId(1),
          opId(3),
        ])
      }),
  )

  it.effect("names an attempt the owner attested ended", () =>
    Effect.gen(function* () {
      const session = yield* Effect.fromOption(
        openSessionOf(
          foldSession(eventsEndingIn([launched(3), endedByOwner(3)])).state,
        ),
      )
      expect(attemptsWithoutEndTree(session, ends)).toEqual([opId(1), opId(3)])
    }),
  )
})

describe("liesUnder (review F3A)", () => {
  const prefix = "refs/tarlatan/s-1/"

  it("holds for a name below the prefix, at any depth", () => {
    expect(liesUnder(prefix, "refs/tarlatan/s-1/open")).toBe(true)
    expect(liesUnder(prefix, "refs/tarlatan/s-1/op-1/end")).toBe(true)
  })

  it(
    "fails for the prefix itself, another session, and a name that " +
      "climbs out with ..",
    () => {
      expect(liesUnder(prefix, "refs/tarlatan/s-1")).toBe(false)
      expect(liesUnder(prefix, "refs/tarlatan/s-10/open")).toBe(false)
      expect(liesUnder(prefix, "refs/tarlatan/s-1/../../heads/main")).toBe(
        false,
      )
      expect(liesUnder(prefix, "refs/tarlatan/s-1/..")).toBe(false)
    },
  )

  it(
    "compares the normalized names, so " + "empty and . segments do not count",
    () => {
      expect(liesUnder(prefix, "refs/tarlatan//s-1/./open")).toBe(true)
      expect(liesUnder(prefix, "refs/tarlatan/s-2/../s-1/open")).toBe(true)
    },
  )
})
