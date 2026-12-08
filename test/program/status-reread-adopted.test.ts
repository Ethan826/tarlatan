// C2 of dogfood-27 (third gate F1 of dogfood-26): status's liveness reread
// adopts the later read whole. The first read of the log shows a check of
// tree A with its holder 700 running; the listing shows neither its
// launcher nor group 700, and the log read after it shows that check ended,
// a review that asked for changes, a change to a new tree logged, and a
// `Passed` check of that tree. Status, through the production reads, folds
// that later read: the current tree is the change's, its check evidence is
// the later check, the events are the later read's, the line is the later
// one (it holds the review, which the first does not) and the awaited
// review is that review, which the first read has none of (finding F2 of
// review mxey853a-cf34g0); and `next`'s `check` line, which depends on both
// the tree and the check, is `AlreadyChecked` for the later check.
// Counterexamples: a reread of checks alone; the events, the line or the
// awaited review taken from the first read.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { Passed } from "../../src/domain/check-endings.ts"
import {
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
} from "../../src/domain/check-events.ts"
import { LogPosition } from "../../src/domain/events.ts"
import { NextRefused, JudgedCommand } from "../../src/domain/next.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { RunCheck } from "../../src/domain/session-commands.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { statusObserved } from "../../src/program/status.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { changesAsked, implemented } from "../features/command-fixtures.ts"
import { changeTree, loggedChange } from "../features/line-changes.ts"
import { opId, sessionId, treeA } from "../features/session-fixtures.ts"
import { launcherOf, listingOf, row, startSeconds } from "./await-fixtures.ts"
import { gateChecks } from "./check-gate-steps.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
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
const firstRead: ReadonlyArray<ProjectEvent> = [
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
const laterRead: ReadonlyArray<ProjectEvent> = [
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
 * `firstRead` and every later one `laterRead`, and a listing that shows
 * neither the launcher nor group 700.
 */
const staleStatus = (harness: Harness): StatusContext => {
  let reads = 0
  return {
    capabilities: {
      ...harness.status.capabilities,
      log: {
        readFrom: () =>
          Effect.sync(() => {
            reads += 1
            return loggedOf(reads === 1 ? firstRead : laterRead)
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

const adoptsLaterRead = (harness: Harness) =>
  Effect.gen(function* () {
    const observed = yield* statusObserved(staleStatus(harness))
    const session = yield* Effect.fromOption(
      openSessionOf(observed.report.state),
    )
    expect(session.currentTree).toEqual(Option.some(changeTree(1)))
    const checks = Option.fromNullishOr(session.checks)
    const satisfied = Option.flatMap(checks, (shown) => shown.satisfied)
    expect(Option.map(satisfied, (item) => item.opId)).toEqual(
      Option.some(OpId.make("ck-2")),
    )
    expect(observed.events).toEqual(laterRead)
    expect(lineOf(laterRead)).not.toEqual(lineOf(firstRead))
    expect(observed.line).toEqual(lineOf(laterRead))
    expect(
      Option.map(observed.awaitedReview, (awaited) => awaited.opId),
    ).toEqual(Option.some(opId(2)))
    const summary = yield* summaryOver(harness, staleStatus(harness))
    const judged = summary.lines.filter(Schema.is(JudgedCommand))
    const check = judged.find((line) => Schema.is(RunCheck)(line.command))
    expect(check?.verdict).toEqual(
      new NextRefused({ refusals: ["AlreadyChecked"] }),
    )
  })

describe("status adopts the later read whole (C2 of dogfood-27)", () => {
  it.effect("reports the later tree, check, line and next's verdict", () =>
    withHarness({}, adoptsLaterRead),
  )
})
