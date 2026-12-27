// The two log reads of status's liveness reread (C2 of dogfood-27; third
// gate F1 of dogfood-26), shared by the tests that check status adopts the
// later read whole (status-reread-adopted.test.ts) and builds the finding
// ledger from it (dogfood-54, status-ledger-locked.test.ts). The first read
// shows a check of tree A with its holder 700 running; the listing shows
// neither its launcher nor group 700, and the later read shows that check
// ended, a review that asked for changes, a change to a new tree logged,
// and a `Passed` check of that tree.
import { Array as Arr, Effect, Option } from "effect"
import { Passed } from "../../src/domain/check-endings.ts"
import {
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { LogPosition } from "../../src/domain/events.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { changesAsked, implemented } from "../features/command-fixtures.ts"
import { changeTree, loggedChange } from "../features/line-changes.ts"
import { sessionId, treeA } from "../features/session-fixtures.ts"
import { launcherOf, listingOf, row, startSeconds } from "./await-fixtures.ts"
import { gateChecks } from "./check-gate-steps.ts"
import { type Harness } from "./session-harness-types.ts"

/** A check `op` of `tree` by the fixtures' session. */
const intent = (op: string, tree: Revision) =>
  new CheckIntended({
    sessionId,
    opId: OpId.make(op),
    tree,
    setup: Option.none(),
    commands: [
      { name: "test", argv: ["true"], timeoutSeconds: 5, stopOnFailure: false },
    ],
    again: false,
  })

/** The first read: a check of tree A, its holder 700 running. */
export const firstRead: ReadonlyArray<ProjectEvent> = [
  ...implemented,
  intent("ck-1", treeA),
  launcherOf("ck-1"),
  new CheckCommandStarted({
    opId: OpId.make("ck-1"),
    index: 0,
    holderPid: 700,
    holderStart: Option.some(startSeconds),
  }),
]

/**
 * The later read: that check ended, a review of attempt 1 that asked for
 * changes (op-2), a change, a check of the new tree.
 */
export const laterRead: ReadonlyArray<ProjectEvent> = [
  ...firstRead,
  new CheckEnded({ opId: OpId.make("ck-1"), outcome: new Passed() }),
  ...Arr.drop(changesAsked, implemented.length),
  ...loggedChange(firstRead.length, treeA, changeTree(1)),
  intent("ck-2", changeTree(1)),
  new CheckEnded({ opId: OpId.make("ck-2"), outcome: new Passed() }),
]

/** `events` as the log gives them, positions from 1. */
const loggedOf = (events: ReadonlyArray<ProjectEvent>) =>
  events.map((event, at) => ({ position: LogPosition.make(at + 1), event }))

/**
 * Status over `harness` with checks configured, a log whose first read is
 * `first` and every later one `later`, and a listing that shows neither
 * the launcher nor group 700.
 */
export const staleStatus = (
  harness: Harness,
  first: ReadonlyArray<ProjectEvent> = firstRead,
  later: ReadonlyArray<ProjectEvent> = laterRead,
): StatusContext => {
  let reads = 0
  return {
    capabilities: {
      ...harness.status.capabilities,
      log: {
        readFrom: () =>
          Effect.sync(() => {
            reads += 1
            return loggedOf(reads === 1 ? first : later)
          }),
      },
      readProcesses: () => Effect.succeed(listingOf(row(1))),
    },
    settings: {
      ...harness.status.settings,
      checks: Option.some(gateChecks),
    },
  }
}
