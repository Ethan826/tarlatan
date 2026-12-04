// `retry --note <reason> --attest` through the Program (v0.2.0 design,
// "Retry", "The restore"; dogfood-8b owner rulings 5 to 7). Over the
// made-up worktree the restorer is scripted: an incomplete or unverified
// restore appends its result, holds the session and fails with
// `RetryHeld`; while held every command but the rerun and
// `close --interrupted` is refused with `RestoreHeld`; the rerun appends
// no second request; a crash after `RetryRequested` is redone by the
// rerun; a pre-check refusal appends nothing; and `retry` is refused
// outside `Interrupted`, with a failing worktree check, without
// `--attest` and with no kept start tree. Over a real repository the
// restore puts back the ended attempt's start tree exactly, keeps an
// ignored file, moves neither HEAD nor the base, and returns the session
// to the state before the attempt, whose relaunch writes new refs under a
// fresh opId; a real pre-check refusal leaves the files as they were.
import { describe, expect, it } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Exit,
  Option,
  Order,
  Schema,
  String as Str,
} from "effect"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import {
  Finished,
  Intended,
  type ProjectEvent,
  ProjectLogError,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  SnapshotKept,
  StepEndedByOwner,
  StepRetried,
} from "../../src/domain/events.ts"
import { GrantId, OpId, Revision } from "../../src/domain/ids.ts"
import { KeptAtStart } from "../../src/domain/kept-snapshots.ts"
import {
  RestoreIncomplete,
  RestoreRefused,
  RestoreUnverified,
} from "../../src/domain/restore.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { Clients } from "../../src/domain/clients.ts"
import {
  Interrupted,
  type LineReport,
  OnCurrentLine,
  OpenNoAttempt,
  Unfinished,
  Withdrawn,
} from "../../src/domain/session-state.ts"
import { RestoreHeld } from "../../src/features/command-rules.ts"
import { foldSession } from "../../src/features/session.ts"
import { correct } from "../../src/program/correct.ts"
import { closeFinished, reject } from "../../src/program/handoff.ts"
import { implement } from "../../src/program/implement.ts"
import { retry } from "../../src/program/retry.ts"
import { review } from "../../src/program/review.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import { WorktreeUnready } from "../../src/program/session-context.ts"
import {
  CommandRefused,
  RetryHeld,
  RetryRefused,
} from "../../src/program/session-errors.ts"
import {
  closeSession,
  openSession,
  stepEnded,
} from "../../src/program/session.ts"
import { LedgerBusy } from "../../src/domain/ledger.ts"
import { GitCommandFailed } from "../../src/domain/worktree.ts"
import { grantRounds } from "../../src/program/rounds.ts"
import { status } from "../../src/program/status.ts"
import type { GitInvocation } from "../../src/runtime/git.ts"
import { git } from "../runtime/git-repo.ts"
import { commandOf } from "./session-tracing.ts"
import {
  afterFindings,
  corrected,
  correctorEdit,
  implemented,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  logBatch,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import {
  append,
  failsWith,
  opened,
  refusedFor,
  tranche,
} from "./session-steps.ts"

/** The owner's `retry` with a note and `--attest`. */
const retried = (harness: Harness, attest = true) =>
  retry(harness.context, { note: "The step stalled.", attest })

/** Fails the next log append that holds an event `has` accepts. */
const failAppendOf = (
  harness: Harness,
  has: (event: ProjectEvent) => boolean,
) => {
  harness.inject.appendFails = Option.some((events) =>
    Arr.some(events, has)
      ? Option.some(new ProjectLogError({ reason: "injected" }))
      : Option.none(),
  )
}

/** `implement` with the harness's own client script, which edits nothing, for the made-up worktree. */
const plainImplement = (harness: Harness) =>
  implement(harness.context, { waive: false })

/**
 * Opens a session and runs `launch`, an `implement` whose batch F fails,
 * so the attempt stays incomplete with its start tree kept; then the
 * owner's `step-ended`. Returns the attempt's `Intended`.
 */
const endedImplement = (
  harness: Harness,
  launch: (
    harness: Harness,
  ) => Effect.Effect<unknown, unknown> = plainImplement,
) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failAppendOf(harness, Schema.is(Finished))
    expect(Exit.isFailure(yield* Effect.exit(launch(harness)))).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    expect(foldSession(yield* eventsOf(harness)).state).toBeInstanceOf(
      Interrupted,
    )
    harness.trace.length = 0
    return intent
  })

/** The events `guard` accepts. */
const count = (
  events: ReadonlyArray<ProjectEvent>,
  guard: (event: ProjectEvent) => boolean,
) => Arr.length(Arr.filter(events, guard))

/** The failure of `exit`, or undefined when it did not fail with one. */
const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.getOrUndefined(Exit.findErrorOption(exit))
    : undefined

/**
 * Each restorer call's step with the last event the log held when it ran:
 * the combined order of the pre-check, the committed request, the restore
 * and the result (task review finding F3).
 */
const restoreSteps = (harness: Harness) =>
  Arr.map(harness.restorerCalls, (call) => [
    call.kind,
    Option.getOrUndefined(call.lastLogged),
  ])

/** The last event in the log now. */
const lastEvent = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Option.getOrUndefined(Arr.last(events)),
  )

/** The first event of the log `guard` accepts; the test fails when there is none. */
const firstOf = <A extends ProjectEvent>(
  harness: Harness,
  guard: (event: ProjectEvent) => event is A,
) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findFirst(events, guard)),
  )

/** An incomplete restore that left `greeting.txt` different. */
const incompleteRestore = new RestoreIncomplete({
  paths: ["greeting.txt"],
  messages: ["git clean -fd exited 1: busy"],
})

/** The refusal `exit` failed with, if it failed with `CommandRefused`. */
const refusalOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit)
    ? Option.filter(Exit.findErrorOption(exit), Schema.is(CommandRefused))
    : Option.none()

/**
 * `effect`, a command run through its own Program entry point while a
 * retry is held, is refused with `RestoreHeld` naming the held request
 * among its reasons, and appends nothing (task review finding F2): an
 * entry point that skipped the rules, or decided them without the hold,
 * fails here, which the pure rules matrix cannot see.
 */
const heldAmong = (harness: Harness, effect: Effect.Effect<unknown, unknown>) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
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
 * The commands of ruling 5 that {@link heldRefusals} does not run with
 * their exact reasons, each through its Program entry point: every launch
 * and handoff, `reject`, `ruling add`, `overrule` and `close --finished`.
 */
const heldLaunchesAndHandoffs = (harness: Harness) =>
  Effect.gen(function* () {
    const { context } = harness
    yield* heldAmong(harness, plainImplement(harness))
    yield* heldAmong(harness, review(context, { waive: false, attest: true }))
    yield* heldAmong(
      harness,
      correct(context, {
        findingsFile: `${harness.dir}/findings.md`,
        waive: false,
        attest: true,
      }),
    )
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
    yield* heldAmong(
      harness,
      closeFinished(context, { note: "", attest: true }),
    )
  })

/** Every command but `status` the owner might try while a retry is held, with the reasons each is refused for. */
const heldRefusals = (harness: Harness) =>
  Effect.gen(function* () {
    yield* heldLaunchesAndHandoffs(harness)
    yield* refusedFor(harness, plainImplement(harness), [
      "RestoreHeld",
      "WrongState",
    ])
    yield* refusedFor(
      harness,
      grantRounds(harness.context, { count: 1, note: "more" }),
      ["RestoreHeld", "WrongState"],
    )
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* refusedFor(
      harness,
      stepEnded(harness.context, {
        opId: intent.opId,
        grantId: intent.grantId,
      }),
      ["RestoreHeld", "AlreadyAttested"],
    )
    yield* refusedFor(
      harness,
      closeSession(harness.context, { how: CloseKinds.Abandoned, note: "" }),
      ["RestoreHeld", "WrongState"],
    )
    yield* refusedFor(
      harness,
      closeSession(harness.context, { how: CloseKinds.Unconverged, note: "" }),
      ["RestoreHeld", "WrongState", "CorrectionsRemain"],
    )
  })

/**
 * The harness's context with every fallible observation failing: the
 * ledger always busy and the worktree check unable to run (owner finding
 * F1). The hold, decided from the log alone, must be reported first.
 */
const failingObservations = (harness: Harness) => ({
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

/** The exit code git gives a fatal error. */
const gitFatal = 128

/**
 * While a retry is held, a busy ledger or a worktree check that cannot
 * run does not hide the hold (owner finding F1): every launch, `session
 * open` and each close the hold refuses is refused with `RestoreHeld`
 * before it settles or checks the worktree. A command that settled or
 * checked first fails here with `LedgerBusy` or `GitCommandFailed`.
 */
const holdBeforeObservations = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(RetryHeld))
    const failing = failingObservations(harness)
    yield* heldAmong(harness, implement(failing, { waive: false }))
    yield* heldAmong(harness, review(failing, { waive: false, attest: true }))
    yield* heldAmong(
      harness,
      correct(failing, {
        findingsFile: `${harness.dir}/findings.md`,
        waive: false,
        attest: true,
      }),
    )
    yield* heldAmong(
      harness,
      openSession(failing, { tranche, taskFile: harness.taskFile }),
    )
    yield* heldAmong(
      harness,
      closeFinished(failing, { note: "", attest: true }),
    )
    yield* heldAmong(
      harness,
      closeSession(failing, { how: CloseKinds.Abandoned, note: "" }),
    )
    yield* heldAmong(
      harness,
      closeSession(failing, { how: CloseKinds.Unconverged, note: "" }),
    )
  })

const incompleteHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    const before = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    const exit = yield* Effect.exit(retried(harness))
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
    ])
    const event = new RetryIncomplete({
      sessionId: request.sessionId,
      endedOpId: intent.opId,
      paths: incompleteRestore.paths,
      messages: incompleteRestore.messages,
    })
    failsWith(exit, Schema.is(RetryHeld))
    expect(failureOf(exit)).toMatchObject({ _tag: "RetryHeld", event })
    expect(harness.trace).toMatchObject([
      logBatch("RetryRequested"),
      logBatch("RetryIncomplete"),
    ])
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
      "apply",
    ])
    const events = yield* eventsOf(harness)
    expect(foldSession(events).state).toBeInstanceOf(Interrupted)
    yield* heldRefusals(harness)
    const shown = yield* status(harness.status)
    expect(Option.map(shown.heldRestore, (held) => held.last)).toEqual(
      Option.some(Option.some(event)),
    )
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "giving up",
    })
  })

const unverifiedHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    harness.restorerScript.results = [
      new RestoreUnverified({
        reason: "the fresh snapshot could not be taken",
      }),
    ]
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(RetryHeld))
    const last = Arr.last(yield* eventsOf(harness))
    expect(Option.exists(last, Schema.is(RetryUnverified))).toBe(true)
    expect(Option.getOrUndefined(last)).toMatchObject({
      endedOpId: intent.opId,
      reason: "the fresh snapshot could not be taken",
    })
    expect(failureOf(exit)).toMatchObject({
      _tag: "RetryHeld",
      event: Option.getOrUndefined(last),
    })
    yield* heldRefusals(harness)
    yield* closeSession(harness.context, {
      how: CloseKinds.Interrupted,
      note: "giving up",
    })
  })

const rerunAppendsOneResult = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    const before = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(RetryHeld))
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    const incomplete = yield* firstOf(harness, Schema.is(RetryIncomplete))
    harness.trace.length = 0
    const result = yield* retried(harness)
    expect(result).toMatchObject({
      _tag: "StepRetried",
      endedOpId: intent.opId,
    })
    expect(harness.trace).toMatchObject([logBatch("StepRetried")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(RetryRequested))).toBe(1)
    expect(count(events, Schema.is(StepRetried))).toBe(1)
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", incomplete],
      ["apply", incomplete],
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

const crashRedone = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const before = yield* lastEvent(harness)
    failAppendOf(harness, Schema.is(StepRetried))
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(ProjectLogError))
    const crashed = yield* eventsOf(harness)
    expect(Option.exists(Arr.last(crashed), Schema.is(RetryRequested))).toBe(
      true,
    )
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    yield* refusedFor(harness, plainImplement(harness), [
      "RestoreHeld",
      "WrongState",
    ])
    harness.trace.length = 0
    yield* retried(harness)
    expect(harness.trace).toMatchObject([logBatch("StepRetried")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(RetryRequested))).toBe(1)
    expect(count(events, Schema.is(StepRetried))).toBe(1)
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", request],
      ["apply", request],
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

/**
 * A request that cannot be appended stops the command before the restore
 * (task review finding F3): the pre-check ran, the restore never did, the
 * log holds no request and the session is not held; a later retry then
 * runs whole, the restore after its committed request.
 */
const requestAppendFails = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const before = yield* eventsOf(harness)
    const lastBefore = yield* lastEvent(harness)
    failAppendOf(harness, Schema.is(RetryRequested))
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(ProjectLogError))
    expect(restoreSteps(harness)).toEqual([["precheck", lastBefore]])
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(foldSession(before).state).toBeInstanceOf(Interrupted)
    expect((yield* status(harness.status)).heldRestore).toEqual(Option.none())
    yield* retried(harness)
    const request = yield* firstOf(harness, Schema.is(RetryRequested))
    expect(restoreSteps(harness)).toEqual([
      ["precheck", lastBefore],
      ["precheck", lastBefore],
      ["apply", request],
    ])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(RetryRequested))).toBe(1)
    expect(count(events, Schema.is(StepRetried))).toBe(1)
  })

const precheckRefusesScripted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const refusal = new RestoreRefused({
      paths: ["build.log"],
      why: "an ignored file collides with the target",
    })
    harness.restorerScript.precheck = Option.some(refusal)
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(RetryRefused))
    expect(failureOf(exit)).toMatchObject({ _tag: "RetryRefused", refusal })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
    ])
  })

const refusedOutsideInterrupted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* refusedFor(harness, retried(harness), ["WrongState"])
    expect(harness.restorerCalls).toEqual([])
  })

const refusedWithoutAttest = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    yield* refusedFor(harness, retried(harness, false), ["NotAttested"])
  })

const refusedWithFailingCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const failing = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        checkWorktree: () =>
          Effect.fail(new WorktreeUnready({ reason: "not locked" })),
      },
    }
    yield* refusedFor(
      harness,
      retry(failing, { note: "again", attest: true }),
      ["WorktreeCheckFailed"],
    )
    expect(harness.restorerCalls).toEqual([])
  })

const refusedWithNoKeptStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = OpId.make("op-old")
    const grantId = GrantId.make("g-old")
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role: Roles.Implementer, round: 0 },
        baseRevision: harness.base,
        grantId,
        client: Clients.Claude,
        waiverId: Option.none(),
      }),
      new StepEndedByOwner({ opId, grantId, endedAt: 1 }),
    ])
    yield* refusedFor(harness, retried(harness), ["NoKeptStart"])
  })

const statusShowsTheLine = (harness: Harness) =>
  Effect.gen(function* () {
    const intent = yield* endedImplement(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(RetryHeld))
    const held = yield* status(harness.status)
    expect(held.line).toEqual(
      Option.some({
        position: Option.none(),
        attempts: [
          {
            opId: intent.opId,
            parent: Option.none(),
            standing: new Unfinished(),
          },
        ],
        corrections: 0,
        limit: 2,
      }),
    )
    expect(
      Option.getOrUndefined(
        Option.flatMap(held.heldRestore, (restore) => restore.last),
      ),
    ).toMatchObject({
      _tag: "RetryIncomplete",
      paths: ["greeting.txt"],
      messages: incompleteRestore.messages,
    })
    yield* retried(harness)
    const after = yield* status(harness.status)
    expect(attemptsShown(after.line)).toEqual([
      { opId: intent.opId, parent: Option.none(), standing: new Withdrawn() },
    ])
    expect(after.heldRestore).toEqual(Option.none())
    const relaunch = yield* plainImplement(harness)
    const relaunched = yield* status(harness.status)
    expect(attemptsShown(relaunched.line)).toEqual([
      { opId: intent.opId, parent: Option.none(), standing: new Withdrawn() },
      {
        opId: relaunch.opId,
        parent: Option.none(),
        standing: new OnCurrentLine(),
      },
    ])
    expect(Option.map(relaunched.line, (line) => line.position)).toEqual(
      Option.some(Option.some(relaunch.opId)),
    )
  })

/** The correction limit after one round granted: the default two plus one. */
const grantedLimit = 3

/** The `index`th `Intended` of the log, from 0; the test fails when there is none. */
const intentAt = (events: ReadonlyArray<ProjectEvent>, index: number) =>
  Effect.fromOption(Arr.get(Arr.filter(events, Schema.is(Intended)), index))

/**
 * Status over a held retry of a correction after a grant (task review
 * finding F4): the correction's parent is the review, the review's the
 * implementation, the position is the review, one correction is counted
 * and the limit is the default raised by the grant. A report that showed
 * root attempts, no corrections or the default limit fails here.
 */
const statusShowsAHeldCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* grantRounds(harness.context, { count: 1, note: "One more round." })
    failAppendOf(harness, Schema.is(Finished))
    expect(
      Exit.isFailure(
        yield* Effect.exit(corrected(harness, correctorEdit, { waive: true })),
      ),
    ).toBe(true)
    harness.inject.appendFails = Option.none()
    const launched = yield* eventsOf(harness)
    const implementation = yield* intentAt(launched, 0)
    const reviewIntent = yield* intentAt(launched, 1)
    const correction = yield* intentAt(launched, 2)
    expect(correction.step.role).toBe(Roles.Corrector)
    yield* stepEnded(harness.context, {
      opId: correction.opId,
      grantId: correction.grantId,
    })
    failAppendOf(harness, Schema.is(StepRetried))
    failsWith(yield* Effect.exit(retried(harness)), Schema.is(ProjectLogError))
    harness.inject.appendFails = Option.none()
    const shown = yield* status(harness.status)
    expect(shown.line).toEqual(
      Option.some({
        position: Option.some(reviewIntent.opId),
        attempts: [
          {
            opId: implementation.opId,
            parent: Option.none(),
            standing: new OnCurrentLine(),
          },
          {
            opId: reviewIntent.opId,
            parent: Option.some(implementation.opId),
            standing: new OnCurrentLine(),
          },
          {
            opId: correction.opId,
            parent: Option.some(reviewIntent.opId),
            standing: new Unfinished(),
          },
        ],
        corrections: 1,
        limit: grantedLimit,
      }),
    )
    expect(
      Option.getOrUndefined(
        Option.map(shown.heldRestore, (held) => held.request),
      ),
    ).toMatchObject({
      _tag: "RetryRequested",
      endedOpId: correction.opId,
    })
    expect(Option.flatMap(shown.heldRestore, (held) => held.last)).toEqual(
      Option.none(),
    )
  })

/** The attempts a status line shows; empty with no line. */
const attemptsShown = (line: Option.Option<LineReport>) =>
  Option.getOrElse(
    Option.map(line, (shown) => shown.attempts),
    () => [],
  )

describe("retry over a scripted restorer", () => {
  it.effect(
    "an incomplete restore holds the session; every command but the rerun and close --interrupted names RestoreHeld",
    () => withHarness({}, incompleteHolds),
  )
  it.effect("an unverified restore holds the session the same way", () =>
    withHarness({}, unverifiedHolds),
  )
  it.effect(
    "the hold is reported before a busy ledger or a worktree check that cannot run",
    () => withHarness({}, holdBeforeObservations),
  )
  it.effect("the rerun appends no request and one result", () =>
    withHarness({}, rerunAppendsOneResult),
  )
  it.effect(
    "a crash after RetryRequested is redone by the rerun, with one request and one StepRetried",
    () => withHarness({}, crashRedone),
  )
  it.effect(
    "a request that cannot be appended runs no restore and holds nothing",
    () => withHarness({}, requestAppendFails),
  )
  it.effect("a pre-check refusal appends nothing and runs no restore", () =>
    withHarness({}, precheckRefusesScripted),
  )
  it.effect("is refused outside Interrupted", () =>
    withHarness({}, refusedOutsideInterrupted),
  )
  it.effect("is refused without --attest", () =>
    withHarness({}, refusedWithoutAttest),
  )
  it.effect("is refused when the worktree check fails", () =>
    withHarness({}, refusedWithFailingCheck),
  )
  it.effect(
    "is refused with NoKeptStart for an attempt whose start tree was not kept",
    () => withHarness({}, refusedWithNoKeptStart),
  )
  it.effect(
    "status shows the line, the corrections with the limit, and a held retry's paths",
    () => withHarness({}, statusShowsTheLine),
  )
})

/** The ignore rules the real repository's worktree holds, untracked, before the session opens. */
const ignoreRules = "*.log\n"

/** The kept start tree of attempt `opId`, from the log. */
const keptStartOf = (events: ReadonlyArray<ProjectEvent>, opId: OpId) =>
  Effect.fromOption(
    Arr.findFirst(
      Arr.filter(events, Schema.is(SnapshotKept)),
      (kept) => Schema.is(KeptAtStart)(kept.point) && kept.point.opId === opId,
    ),
  )

const restoresExactly = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    writeFileSync(`${path}/.gitignore`, ignoreRules)
    const intent = yield* endedImplement(harness, implemented)
    expect(readFileSync(`${path}/greeting.txt`, "utf8")).toBe("Hello, world.\n")
    writeFileSync(`${path}/kept.log`, "ignored output\n")
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const kept = yield* keptStartOf(yield* eventsOf(harness), intent.opId)
    const result = yield* retried(harness)
    expect(result).toMatchObject({
      _tag: "StepRetried",
      endedOpId: intent.opId,
    })
    const identity = {
      path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    }
    expect(
      yield* harness.context.capabilities
        .handoffGit(identity)
        .snapshot(harness.base),
    ).toBe(kept.tree)
    expect(readFileSync(`${path}/greeting.txt`, "utf8")).toBe("Hello.\n")
    expect(readFileSync(`${path}/.gitignore`, "utf8")).toBe(ignoreRules)
    expect(existsSync(`${path}/stray.txt`)).toBe(false)
    expect(readFileSync(`${path}/kept.log`, "utf8")).toBe("ignored output\n")
    expect(Revision.make(yield* git(path, "rev-parse", "HEAD"))).toBe(
      harness.base,
    )
    const events = yield* eventsOf(harness)
    expect(
      Option.getOrUndefined(Arr.findLast(events, Schema.is(RetryRequested))),
    ).toMatchObject({
      tree: kept.tree,
      excludeDigest: kept.excludeDigest,
    })
    const state = foldSession(events).state
    expect(state).toBeInstanceOf(OpenNoAttempt)
    expect(state).toMatchObject({
      session: { opened: { baseRevision: harness.base }, corrections: 0 },
    })
    yield* implemented(harness)
    const after = yield* eventsOf(harness)
    const intents = Arr.filter(after, Schema.is(Intended))
    expect(Arr.length(intents)).toBe(2)
    expect(Arr.map(intents, (it) => it.opId)).toEqual(
      Arr.dedupe(Arr.map(intents, (it) => it.opId)),
    )
    const refs = Arr.map(
      Arr.filter(after, Schema.is(SnapshotKept)),
      (it) => it.ref,
    )
    expect(refs).toEqual(Arr.dedupe(refs))
    const listing = yield* git(
      path,
      "for-each-ref",
      "--format=%(refname)",
      "refs/tarlatan/",
    )
    const listed = Arr.filter(Str.split("\n")(listing), Str.isNonEmpty)
    expect(listed).toEqual(Arr.dedupe(listed))
    const relaunched = yield* Effect.fromOption(Arr.get(intents, 1))
    expect(
      Arr.filter(listed, Str.includes(`/${relaunched.opId}/`)),
    ).toHaveLength(2)
    const written = refsWritten(harness.refGitCalls)
    expect(written).toEqual(Arr.dedupe(written))
    expect(Arr.sort(written, Order.String)).toEqual(
      Arr.sort(listed, Order.String),
    )
    expect(Arr.filter(written, Str.includes(`/${intent.opId}/`))).toHaveLength(
      2,
    )
  })

/**
 * The refs the real keeper's `update-ref` calls wrote, in order, from the
 * harness's trace of its git calls; deletions (`-d`) are left out. A ref
 * written twice appears twice, which a ref listing never shows (task
 * review finding F4).
 */
const refsWritten = (
  calls: ReadonlyArray<GitInvocation>,
): ReadonlyArray<string> =>
  Arr.getSomes(Arr.map(calls, (call) => refWrittenBy(commandOf(call))))

/** The ref an `update-ref --no-deref <ref> ...` writes; none for any other command or a deletion. */
const refWrittenBy = (args: ReadonlyArray<string>): Option.Option<string> =>
  Arr.contains(args, "update-ref") && !Arr.contains(args, "-d")
    ? Option.flatMap(
        Arr.findFirstIndex(args, (arg) => arg === "--no-deref"),
        (index) => Arr.get(args, index + 1),
      )
    : Option.none()

const realRefusalTouchesNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const path = harness.worktree.path
    yield* endedImplement(harness, implemented)
    writeFileSync(`${path}/stray.txt`, "partial\n")
    const info = `${harness.worktree.commonDir}/info`
    if (!existsSync(info)) mkdirSync(info)
    const exclude = `${info}/exclude`
    writeFileSync(
      exclude,
      `${existsSync(exclude) ? readFileSync(exclude, "utf8") : ""}*.tmp\n`,
    )
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(retried(harness))
    failsWith(exit, Schema.is(RetryRefused))
    expect(failureOf(exit)).toMatchObject({
      _tag: "RetryRefused",
      refusal: { paths: [".git/info/exclude"] },
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(readFileSync(`${path}/greeting.txt`, "utf8")).toBe("Hello, world.\n")
    expect(readFileSync(`${path}/stray.txt`, "utf8")).toBe("partial\n")
  })

describe("retry over a real repository", () => {
  it.effect(
    "restores the ended attempt's start tree exactly, keeps ignored files, moves no HEAD, and the relaunch writes new refs",
    () => withHarness({ repository: true }, restoresExactly),
    repositoryHarnessMillis,
  )
  it.effect(
    "a pre-check refusal appends nothing and leaves the files as they were",
    () => withHarness({ repository: true }, realRefusalTouchesNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "status shows a held retry of a correction after a grant: its parent, one correction counted and the raised limit",
    () => withHarness({ repository: true }, statusShowsAHeldCorrection),
    repositoryHarnessMillis,
  )
})
