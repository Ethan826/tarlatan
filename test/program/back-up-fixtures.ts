// Shared steps of the back-up tests: a back-up over an implemented session, its
// note and target, a failing append and the restore steps recorded.
// Split from back-up.test.ts; its full header is in back-up-held.test.ts.
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  BackUpToAttempt,
  type BackUpTarget,
  Intended,
  ProjectLogError,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { LedgerBusy } from "../../src/domain/ledger.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { type SessionState } from "../../src/domain/session-state.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { implement } from "../../src/program/implement.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** The note of every first back-up here. */
export const firstNote = "Back to a known point."

/**
 * The owner's `back-up` to `target` over `context`, with `--attest` and, when
 * asked, `--keep-count`.
 */
export const backUpOver = (
  context: SessionContext,
  target: BackUpTarget,
  {
    keepCount = false,
    note = firstNote,
  }: { readonly keepCount?: boolean; readonly note?: string } = {},
) => backUp(context, { target, keepCount, note, attest: true })

/** The owner's `back-up` to `target` over the harness's own context. */
export const backedUpTo = (
  harness: Harness,
  target: BackUpTarget,
  options: { readonly keepCount?: boolean; readonly note?: string } = {},
) => backUpOver(harness.context, target, options)

/**
 * `implement` with the harness's own client script, which edits nothing, for
 * the made-up worktree.
 */
export const plainImplement = (harness: Harness) =>
  implement(harness.context, { waive: false })

/**
 * Opens a session and implements; returns the implementation's `Intended` and
 * forgets the trace.
 */
export const implementedSession = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* plainImplement(harness)
    harness.trace.length = 0
    return yield* firstOf(harness, Schema.is(Intended))
  })

/** The back-up target of the attempt `intent` launched. */
export const toAttemptOf = (intent: Intended) =>
  new BackUpToAttempt({ opId: intent.opId })

/** Fails the next log append that holds an event `has` accepts. */
export const failAppendOf = (
  harness: Harness,
  has: (event: ProjectEvent) => boolean,
) => {
  harness.inject.appendFails = Option.some((events) =>
    Arr.some(events, has)
      ? Option.some(new ProjectLogError({ reason: "injected" }))
      : Option.none(),
  )
}

/** The events `guard` accepts. */
export const count = (
  events: ReadonlyArray<ProjectEvent>,
  guard: (event: ProjectEvent) => boolean,
) => Arr.length(Arr.filter(events, guard))

/** The failure of `exit`, or undefined when it did not fail with one. */
export const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.getOrUndefined(Exit.findErrorOption(exit))
    : undefined

/** Each restorer call's step with the last event the log held when it ran. */
export const restoreSteps = (harness: Harness) =>
  Arr.map(harness.restorerCalls, (call) => [
    call.kind,
    Option.getOrUndefined(call.lastLogged),
  ])

/** The last event in the log now. */
export const lastEvent = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Option.getOrUndefined(Arr.last(events)),
  )

/**
 * The first event of the log `guard` accepts; the test fails when there is
 * none.
 */
export const firstOf = <A extends ProjectEvent>(
  harness: Harness,
  guard: (event: ProjectEvent) => event is A,
) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findFirst(events, guard)),
  )

/** The state the log folds to now. */
export const stateNow = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) => foldSession(events).state)

/** An incomplete restore that left `greeting.txt` different. */
export const incompleteRestore = new RestoreIncomplete({
  paths: ["greeting.txt"],
  messages: ["git clean -fd exited 1: busy"],
})

/** The refusal `exit` failed with, if it failed with `CommandRefused`. */
export const refusalOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.filter(Exit.findErrorOption(exit), Schema.is(CommandRefused))
    : Option.none()

/** The exit code git gives a fatal error. */
const gitFatal = 128

/**
 * The harness's context with every fallible observation failing: the
 * ledger always busy and the worktree check unable to run. The hold,
 * decided from the log alone, must be reported first (owner finding F1).
 */
export const failingObservations = (harness: Harness): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    ledger: { transact: () => Effect.fail(new LedgerBusy()) },
    checkWorktree: () =>
      Effect.fail(
        new GitCommandFailed({
          args: ["rev-parse", "HEAD"],
          exitCode: Option.some(gitFatal),
          stderr: "injected",
        }),
      ),
  },
})

/**
 * The open session's facts in `state` with its hold left out, for comparing
 * states across a held restore.
 */
export const unheld = (state: SessionState) =>
  Option.map(openSessionOf(state), (session) => ({
    ...session,
    heldRestore: Option.none(),
  }))

/** The line's position after `events`. */
export const positionAfter = (events: ReadonlyArray<ProjectEvent>) =>
  Option.map(lineOf(events), (line) => line.position)
