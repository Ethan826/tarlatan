// A check left running by an earlier session in status (dogfood-26 ruling
// 8; correction F3 of review mxe0psfa-jmvtk3): admission refuses
// `CheckStillRunning` for a live check of any session (correction F5), so
// status shows that check in progress, with the tree it checks, in the
// session open now; it never becomes that session's latest or satisfying
// check, and once nothing of it is listed it is not in progress.
// Counterexample: `inProgress` built from the open session's checks only,
// so the refusal has no status entry.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CheckIntended } from "../../src/domain/check-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { SessionId } from "../../src/domain/session.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { stateWithChecks } from "../../src/program/status-check-state.ts"
import { opened } from "../features/session-fixtures.ts"
import { launcherOf, launcherPid, listingOf, row } from "./await-fixtures.ts"
import { oneCommand } from "./check-harness.ts"

/** The tree the earlier session's check checks. */
const checkedTree = Revision.make("1".repeat(40))

/** A check of an earlier session, with no end. */
const earlier = new CheckIntended({
  sessionId: SessionId.make("s-earlier"),
  opId: OpId.make("ck-earlier"),
  tree: checkedTree,
  setup: Option.none(),
  commands: oneCommand().commands,
  again: false,
})

/** The log: the earlier check and its launcher, then session `s-1` open. */
const events: ReadonlyArray<ProjectEvent> = [
  earlier,
  launcherOf(earlier.opId),
  opened(),
]

/** The open session's checks as status shows them over `listing`. */
const checksShown = (listing: string) =>
  Effect.map(
    stateWithChecks(
      () => Effect.succeed(listing),
      events,
      foldSession(events).state,
    ),
    (state) =>
      Option.flatMap(openSessionOf(state), (session) =>
        Option.fromNullishOr(session.checks),
      ),
  )

describe("a check running from an earlier session in status (F3)", () => {
  it.effect("is in progress while its launcher is listed", () =>
    Effect.map(checksShown(listingOf(row(launcherPid))), (shown) => {
      expect(shown).toEqual(
        Option.some({
          inProgress: Option.some({
            opId: earlier.opId,
            tree: checkedTree,
            holderPid: Option.none(),
            command: Option.none(),
          }),
          latest: Option.none(),
          satisfied: Option.none(),
          listingFailed: Option.none(),
        }),
      )
    }),
  )

  it.effect("is not in progress once nothing of it is listed", () =>
    Effect.map(checksShown(listingOf(row(1))), (shown) => {
      expect(shown).toEqual(
        Option.some({
          inProgress: Option.none(),
          latest: Option.none(),
          satisfied: Option.none(),
          listingFailed: Option.none(),
        }),
      )
    }),
  )
})
