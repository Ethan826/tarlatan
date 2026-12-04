// Shared steps of the `implement` crash-point tests: opening the session,
// the failing log and ledger writes, the refused retry, and the owner's way
// out by step-ended and `close --interrupted`.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  Intended,
  PositionMoved,
  ProjectLogError,
  StepEndedByOwner,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { TrancheId } from "../../src/domain/ids.ts"
import { Charged, type LedgerRow } from "../../src/domain/ledger-rows.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { implement } from "../../src/program/implement.ts"
import { closeSession, stepEnded } from "../../src/program/session.ts"
import { openSession } from "../../src/program/session-open.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { eventsOf, rowsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

const tranche = TrancheId.make("t-1")

export const opened = (harness: Harness) =>
  Effect.gen(function* () {
    yield* openSession(harness.context, { tranche, taskFile: harness.taskFile })
    harness.trace.length = 0
  })

export const failLogWhen = (
  harness: Harness,
  has: (event: ProjectEvent) => boolean,
  error: PositionMoved | ProjectLogError = new ProjectLogError({
    reason: "injected",
  }),
) => {
  harness.inject.appendFails = Option.some((events) =>
    events.some(has) ? Option.some(error) : Option.none(),
  )
}

export const failLedgerWhen = (
  harness: Harness,
  has: (row: LedgerRow) => boolean,
) => {
  harness.inject.ledgerAppendFails = Option.some((rows) => rows.some(has))
}

export const count = (
  items: ReadonlyArray<unknown>,
  guard: (item: unknown) => boolean,
) => Arr.filter(items, guard).length

export const failed = (exit: Exit.Exit<unknown, unknown>) => {
  expect(Exit.isFailure(exit)).toBe(true)
}

export const refusedRetry = (harness: Harness) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(implement(harness.context, { waive: true }))
    expect(
      Exit.isFailure(exit) &&
        Option.exists(Exit.findErrorOption(exit), Schema.is(CommandRefused)),
    ).toBe(true)
    expect(yield* eventsOf(harness)).toEqual(before)
  })

/**
 * The owner's way out of an incomplete attempt: step-ended, then close
 * --interrupted.
 */
export const interruptedClose = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "",
    })
    const rows = yield* rowsOf(harness)
    expect(count(rows, Schema.is(Charged))).toBe(1)
    expect(count(yield* eventsOf(harness), Schema.is(StepEndedByOwner))).toBe(1)
  })
