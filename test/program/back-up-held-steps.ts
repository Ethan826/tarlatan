// The hold steps of the `back-up` tests: every entry point a held
// back-up refuses, with the observations it must not reach.
// Split from back-up.test.ts; its full header is in back-up-held.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  BackUpRequested,
  BackUpToOpen,
  Intended,
} from "../../src/domain/events.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { RestoreHeld } from "../../src/features/command-rules.ts"
import { correct } from "../../src/program/correct.ts"
import { closeFinished, reject } from "../../src/program/handoff.ts"
import { implement } from "../../src/program/implement.ts"
import { retry } from "../../src/program/retry.ts"
import { review } from "../../src/program/review.ts"
import { grantRounds } from "../../src/program/rounds.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { closeSession, stepEnded } from "../../src/program/session.ts"
import { openSession } from "../../src/program/session-open.ts"
import type { WorktreeRequest } from "../../src/program/worktree.ts"
import { createRecordedWorktree } from "../../src/program/worktree-command.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, tranche } from "./session-steps.ts"
import {
  backUpOver,
  toAttemptOf,
  firstOf,
  refusalOf,
} from "./back-up-fixtures.ts"

/**
 * `effect`, a command run through its own Program entry point while a
 * back-up is held, is refused with `RestoreHeld` naming the held request
 * among its reasons, and appends nothing: an entry point that skipped the
 * rules, or decided them without the hold, fails here.
 */
export const heldAmong = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    const exit = yield* Effect.exit(effect)
    failsWith(exit, Schema.is(CommandRefused))
    const reasons = Option.getOrElse(
      Option.map(refusalOf(exit), (refused) => refused.reasons),
      () => [],
    )
    expect(Arr.filter(reasons, Schema.is(RestoreHeld))).toEqual([
      new RestoreHeld({ request }),
    ])
    expect(yield* eventsOf(harness)).toEqual(before)
  })

/**
 * The commands that observe something fallible (the ledger, the worktree
 * check), each through its Program entry point over `context`, refused
 * with `RestoreHeld` among their reasons while a back-up to the open with
 * `keepCount` is held: every launch, `session open`, `close --finished`,
 * `--unconverged` and `--interrupted`, `retry`, and `back-up` to another
 * target or with the other keep-count.
 */
export const heldObserving = (
  harness: Harness,
  context: SessionContext,
  implementation: Intended,
  keepCount: boolean,
) =>
  Effect.gen(function* () {
    yield* heldAmong(harness, implement(context, { waive: false }))
    yield* heldAmong(harness, review(context, { waive: false, attest: true }))
    yield* heldAmong(
      harness,
      correct(context, {
        findingsFile: `${harness.dir}/findings.md`,
        waive: false,
        attest: true,
      }),
    )
    yield* heldAmong(
      harness,
      openSession(context, { tranche, taskFile: harness.taskFile }),
    )
    yield* heldAmong(
      harness,
      closeFinished(context, { note: "", attest: true }),
    )
    yield* heldAmong(
      harness,
      closeSession(context, { how: CloseKinds.Unconverged, note: "" }),
    )
    yield* heldAmong(
      harness,
      closeSession(context, { how: CloseKinds.Interrupted, note: "" }),
    )
    yield* heldAmong(harness, retry(context, { note: "again", attest: true }))
    yield* heldAmong(
      harness,
      backUpOver(context, toAttemptOf(implementation), { keepCount }),
    )
    yield* heldAmong(
      harness,
      backUpOver(context, new BackUpToOpen(), { keepCount: !keepCount }),
    )
  })

/**
 * Every command but the matching rerun and `close --abandoned`, each
 * through its Program entry point, is refused with `RestoreHeld` among its
 * reasons while the back-up to the open of {@link implementedSession},
 * with `keepCount`, is held; `close --interrupted` too.
 */
export const heldEverywhere = (
  harness: Harness,
  implementation: Intended,
  keepCount: boolean,
) =>
  Effect.gen(function* () {
    const { context } = harness
    yield* heldObserving(harness, context, implementation, keepCount)
    yield* heldAmong(harness, reject(context, { note: "no" }))
    yield* heldAmong(
      harness,
      addRuling(context, { text: "A ruling.", supersedes: Option.none() }),
    )
    yield* heldAmong(
      harness,
      overrule(context, {
        findingId: "F1",
        note: "Not a defect.",
        reviewOpId: Option.none(),
      }),
    )
    yield* heldAmong(harness, grantRounds(context, { count: 1, note: "more" }))
    yield* heldAmong(
      harness,
      stepEnded(context, {
        opId: implementation.opId,
        grantId: implementation.grantId,
      }),
    )
    yield* heldWorktreeCreate(harness)
  })

/**
 * `worktree create`, through its own Program entry point while a back-up
 * holds the session, is refused with `RestoreHeld` and appends and creates
 * nothing; an entry point that reported `WorktreeAlreadyRecorded` first
 * fails here (owner finding F3).
 */
const heldWorktreeCreate = (harness: Harness) =>
  Effect.gen(function* () {
    let requests: ReadonlyArray<WorktreeRequest> = []
    const create = (given: WorktreeRequest) =>
      Effect.sync(() => {
        requests = Arr.append(requests, given)
        return harness.worktree
      })
    const { log, lock } = harness.context.capabilities
    const request: WorktreeRequest = {
      ownerCheckout: harness.dir,
      path: harness.worktree.path,
      name: "t",
      start: Option.none(),
    }
    yield* heldAmong(
      harness,
      createRecordedWorktree({ log, lock, create }, request),
    )
    expect(requests).toEqual([])
  })
