// `status` on a check whose next holder is recorded between its read of
// the log and its listing (correction F2 of review mxene088-rc78xu): the
// first read names holder 700, the listing shows neither the launcher nor
// group 700 but only group 800, and the log read after the listing names
// holder 800. Status judges the listing again over that read, as `tl
// await` does (correction F1 of review mxe4ebka-qkut4m), and shows the
// check in progress with holder 800. Counterexample: the stale read judged
// against the new listing, so the check reads as `NotRun(Interrupted)`
// while its group lives. Guards: with no holder recorded since, or with
// the new holder's group gone too, the check is not in progress.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { CheckCommandStarted } from "../../src/domain/check-events.ts"
import { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { stateWithRereadChecks } from "../../src/program/status-check-state.ts"
import { intendedOn, treeA } from "../features/check-record-fixtures.ts"
import { opened } from "../features/session-fixtures.ts"
import {
  launcherOf,
  listingOf,
  row,
  startSeconds,
  startText,
} from "./await-fixtures.ts"

/** The check status reads. */
const awaited = intendedOn("ck-1", treeA)

/** The holder of entry `index` of the check, pid `pid`. */
const holderAt = (index: number, pid: number) =>
  new CheckCommandStarted({
    opId: OpId.make("ck-1"),
    index,
    holderPid: pid,
    holderStart: Option.some(startSeconds),
  })

/** The log status read first: the setup's holder, 700, last started. */
const setupRunning: ReadonlyArray<ProjectEvent> = [
  opened(),
  awaited,
  launcherOf("ck-1"),
  holderAt(0, 700),
]

/** The log after the listing: the command's holder, 800, recorded. */
const commandRunning: ReadonlyArray<ProjectEvent> = [
  ...setupRunning,
  holderAt(1, 800),
]

/** A listed member of group 800, not its leader, started with the holder. */
const newGroupMember = `  801   800 S    ${startText}     sleep\n`

/** The check in progress status shows, over `listing` and the reread. */
const inProgressShown = (
  listing: string,
  reread: ReadonlyArray<ProjectEvent>,
) =>
  Effect.map(
    stateWithRereadChecks(
      () => Effect.succeed(listing),
      Effect.succeed(reread),
      setupRunning,
      foldSession(setupRunning).state,
    ),
    (state) =>
      Option.flatMap(
        Option.flatMap(openSessionOf(state), (session) =>
          Option.fromNullishOr(session.checks),
        ),
        (checks) => checks.inProgress,
      ),
  )

describe("status on a check whose holder changed (correction F2)", () => {
  it.effect("shows the check in progress with the new holder", () =>
    Effect.map(
      inProgressShown(listingOf(newGroupMember), commandRunning),
      (shown) => {
        expect(shown).toEqual(
          Option.some({
            opId: OpId.make("ck-1"),
            tree: treeA,
            holderPid: Option.some(800),
            command: Option.some("test"),
          }),
        )
      },
    ),
  )

  it.effect("reads as interrupted with no holder recorded since", () =>
    Effect.map(
      inProgressShown(listingOf(newGroupMember), setupRunning),
      (shown) => {
        expect(shown).toEqual(Option.none())
      },
    ),
  )

  it.effect("reads as interrupted once the new holder's group is gone", () =>
    Effect.map(inProgressShown(listingOf(row(1)), commandRunning), (shown) => {
      expect(shown).toEqual(Option.none())
    }),
  )
})
