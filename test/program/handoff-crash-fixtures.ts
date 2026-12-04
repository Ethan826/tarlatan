// Shared steps of the `review` and `correct` crash-point tests: the two
// cases, the failing log and ledger writes and the readers of the session.
// Split from handoff-crash.test.ts; its full header is in
// handoff-crash-writes.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  Intended,
  ProjectLogError,
  StepEndedByOwner,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { Clients } from "../../src/domain/clients.ts"
import { Charged, type LedgerRow } from "../../src/domain/ledger-rows.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { review } from "../../src/program/review.ts"
import { closeSession, stepEnded } from "../../src/program/session.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { afterImplement, ownerFindings, reviewed } from "./handoff-steps.ts"
import { eventsOf, rowsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, quotaHold } from "./session-steps.ts"

/**
 * One handoff command under test: how to reach it, how to run it, and the
 * failure right after staging.
 */
export interface Case {
  readonly name: string
  /** Opens a session and runs the steps before the command. */
  readonly setup: (harness: Harness) => Effect.Effect<unknown, unknown>
  /** Runs the command once, queuing its client's script if none is queued. */
  readonly run: (
    harness: Harness,
    waive: boolean,
  ) => Effect.Effect<unknown, unknown>
  /** Injects a failure in the first step after the snapshot is staged. */
  readonly failAfterStaging: (harness: Harness) => void
  /**
   * Puts a quota hold of the command's provider in place, so the waiver step
   * runs.
   */
  readonly holdProvider: (harness: Harness) => Effect.Effect<unknown, unknown>
}

/** Queues `script` unless a script is already waiting. */
const queued = (harness: Harness, script: typeof claudeSuccess) => {
  if (harness.client.queued() === 0) harness.client.enqueue(script)
}

export const reviewCase: Case = {
  name: "review",
  setup: afterImplement,
  run: (harness, waive) =>
    Effect.suspend(() => {
      queued(harness, codexFindings.codexReviewFindings)
      return review(harness.context, { waive, attest: true })
    }),
  failAfterStaging: (harness) => {
    harness.inject.gitFails = Option.some((args) => args[0] === "diff-tree")
  },
  holdProvider: () => Effect.void,
}

export const correctCase: Case = {
  name: "correct",
  setup: (harness) =>
    Effect.andThen(
      Effect.andThen(afterImplement(harness), reviewed(harness)),
      ownerFindings(harness),
    ),
  run: (harness, waive) =>
    Effect.suspend(() => {
      queued(harness, claudeSuccess)
      return correct(harness.context, {
        findingsFile: `${harness.dir}/owner-findings.md`,
        waive,
        attest: true,
      })
    }),
  failAfterStaging: (harness) => {
    harness.inject.publishFails = Option.some((path) =>
      path.endsWith(".findings.md"),
    )
  },
  holdProvider: (harness) => append(harness, [quotaHold(Clients.Claude)]),
}

export const failLogWhen = (
  harness: Harness,
  has: (event: ProjectEvent) => boolean,
) => {
  harness.inject.appendFails = Option.some((events) =>
    events.some(has)
      ? Option.some(new ProjectLogError({ reason: "injected" }))
      : Option.none(),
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

const failed = (exit: Exit.Exit<unknown, unknown>) => {
  expect(Exit.isFailure(exit)).toBe(true)
}

/** Runs the command, and returns the events it appended. */
export const appendedBy = (
  harness: Harness,
  run: Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const before = (yield* eventsOf(harness)).length
    yield* run
    return (yield* eventsOf(harness)).slice(before)
  })

/** Runs the command expecting a failure, and returns the events it appended. */
export const failedRun = (
  harness: Harness,
  run: Effect.Effect<unknown, unknown>,
) =>
  appendedBy(
    harness,
    Effect.flatMap(Effect.exit(run), (exit) =>
      Effect.sync(() => {
        failed(exit)
      }),
    ),
  )

/**
 * A retry refused by the rules, appending nothing, staging nothing and
 * launching nothing.
 */
export const refusedRetry = (harness: Harness, testCase: Case) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const gitCalls = harness.gitCalls.length
    const exit = yield* Effect.exit(testCase.run(harness, true))
    expect(
      Exit.isFailure(exit) &&
        Option.exists(Exit.findErrorOption(exit), Schema.is(CommandRefused)),
    ).toBe(true)
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.client.launches.length).toBe(launches)
    expect(harness.gitCalls.length).toBe(gitCalls)
  })

/**
 * The owner's way out of an incomplete attempt: step-ended, then close
 * --interrupted.
 */
export const interruptedClose = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* Effect.fromOption(
      Arr.findLast(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "",
    })
    expect(count(yield* eventsOf(harness), Schema.is(StepEndedByOwner))).toBe(1)
    const charged = Arr.filter(yield* rowsOf(harness), Schema.is(Charged))
    expect(charged.map((row) => row.grantId)).toContain(intent.grantId)
  })
