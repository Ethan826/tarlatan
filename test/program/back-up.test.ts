// `back-up <target> [--keep-count] --note <reason> --attest` through the
// Program over the made-up worktree, whose restorer is scripted (v0.2.0
// design, "Back-up", "The restore"; dogfood-8c owner rulings 6 to 9). An
// incomplete or unverified restore appends its result, moves nothing in
// the session and fails with `BackUpHeld`; while held, every command but
// the matching rerun and `close --abandoned` is refused with `RestoreHeld`
// through its own Program entry point, before a busy ledger or a worktree
// check that cannot run, and `close --abandoned` closes; the rerun appends
// no request and one result; a crash after `BackUpRequested` is redone;
// a pre-check refusal appends nothing, on the first run and on a rerun.
// The state and the target are judged from the log before a worktree
// check that cannot run (owner finding F1), and `worktree create` is
// among the entry points the hold refuses (owner finding F3).
// `back-up` is refused in `Interrupted`, with a failing worktree check, to
// an attempt that is not a target and to a tree that was not kept, each
// alone; it clears a rejection and leaves an unusable position for the
// open. Status shows the targets and a held back-up.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  type BackUpTarget,
  BackUpUnverified,
  Finished,
  Intended,
  type ProjectEvent,
  ProjectLogError,
  SessionClosed,
  SessionOpened,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-snapshots.ts"
import { LedgerBusy } from "../../src/domain/ledger.ts"
import { Success } from "../../src/domain/outcomes.ts"
import {
  RestoreIncomplete,
  RestoreRefused,
  RestoreUnverified,
} from "../../src/domain/restore.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, SessionId, Sha256 } from "../../src/domain/session.ts"
import {
  AwaitingHandoff,
  Interrupted,
  OpenNoAttempt,
  Rejected,
  type SessionState,
} from "../../src/domain/session-state.ts"
import { GitCommandFailed } from "../../src/domain/worktree.ts"
import { RestoreHeld } from "../../src/features/command-rules.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { backUp } from "../../src/program/back-up.ts"
import { correct } from "../../src/program/correct.ts"
import { closeFinished, reject } from "../../src/program/handoff.ts"
import { implement } from "../../src/program/implement.ts"
import { retry } from "../../src/program/retry.ts"
import { review } from "../../src/program/review.ts"
import { grantRounds } from "../../src/program/rounds.ts"
import { addRuling, overrule } from "../../src/program/rulings.ts"
import {
  type SessionContext,
  WorktreeUnready,
} from "../../src/program/session-context.ts"
import {
  BackUpHeld,
  BackUpRefused,
  CommandRefused,
} from "../../src/program/session-errors.ts"
import {
  closeSession,
  openSession,
  stepEnded,
} from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import type { WorktreeRequest } from "../../src/program/worktree.ts"
import { createRecordedWorktree } from "../../src/program/worktree-command.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import { implemented } from "./handoff-steps.ts"
import {
  emptyDigest,
  eventsOf,
  fakeKeptTree,
  type Harness,
  logBatch,
  withHarness,
} from "./session-harness.ts"
import {
  append,
  failsWith,
  opened,
  refusedFor,
  tranche,
} from "./session-steps.ts"

/** The note of every first back-up here. */
const firstNote = "Back to a known point."

/** The owner's `back-up` to `target` over `context`, with `--attest` and, when asked, `--keep-count`. */
const backUpOver = (
  context: SessionContext,
  target: BackUpTarget,
  {
    keepCount = false,
    note = firstNote,
  }: { readonly keepCount?: boolean; readonly note?: string } = {},
) => backUp(context, { target, keepCount, note, attest: true })

/** The owner's `back-up` to `target` over the harness's own context. */
const backedUpTo = (
  harness: Harness,
  target: BackUpTarget,
  options: { readonly keepCount?: boolean; readonly note?: string } = {},
) => backUpOver(harness.context, target, options)

/** `implement` with the harness's own client script, which edits nothing, for the made-up worktree. */
const plainImplement = (harness: Harness) =>
  implement(harness.context, { waive: false })

/** Opens a session and implements; returns the implementation's `Intended` and forgets the trace. */
const implementedSession = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* plainImplement(harness)
    harness.trace.length = 0
    return yield* firstOf(harness, Schema.is(Intended))
  })

/** The back-up target of the attempt `intent` launched. */
const toAttemptOf = (intent: Intended) =>
  new BackUpToAttempt({ opId: intent.opId })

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

/** Each restorer call's step with the last event the log held when it ran. */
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

/** The state the log folds to now. */
const stateNow = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) => foldSession(events).state)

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
 * back-up is held, is refused with `RestoreHeld` naming the held request
 * among its reasons, and appends nothing: an entry point that skipped the
 * rules, or decided them without the hold, fails here.
 */
const heldAmong = (harness: Harness, effect: Effect.Effect<unknown, unknown>) =>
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
const heldObserving = (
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
const heldEverywhere = (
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

/** The exit code git gives a fatal error. */
const gitFatal = 128

/**
 * The harness's context with every fallible observation failing: the
 * ledger always busy and the worktree check unable to run. The hold,
 * decided from the log alone, must be reported first (owner finding F1).
 */
const failingObservations = (harness: Harness): SessionContext => ({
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

/** The open session's facts in `state` with its hold left out, for comparing states across a held restore. */
const unheld = (state: SessionState) =>
  Option.map(openSessionOf(state), (session) => ({
    ...session,
    heldRestore: Option.none(),
  }))

/** The line's position after `events`. */
const positionAfter = (events: ReadonlyArray<ProjectEvent>) =>
  Option.map(lineOf(events), (line) => line.position)

const incompleteHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const before = yield* eventsOf(harness)
    const lastBefore = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    const exit = yield* Effect.exit(
      backedUpTo(harness, new BackUpToOpen(), { keepCount: true }),
    )
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    expect(request).toMatchObject({
      target: new BackUpToOpen(),
      keepCount: true,
      note: firstNote,
      tree: fakeKeptTree,
      excludeDigest: emptyDigest,
    })
    expect(restoreSteps(harness)).toEqual([
      ["precheck", lastBefore],
      ["apply", request],
    ])
    const event = new BackUpIncomplete({
      sessionId: request.sessionId,
      target: new BackUpToOpen(),
      paths: incompleteRestore.paths,
      messages: incompleteRestore.messages,
    })
    failsWith(exit, Schema.is(BackUpHeld))
    expect(failureOf(exit)).toMatchObject({ _tag: "BackUpHeld", event })
    expect(harness.trace).toMatchObject([
      logBatch("BackUpRequested"),
      logBatch("BackUpIncomplete"),
    ])
    const after = yield* eventsOf(harness)
    const state = foldSession(after).state
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({ opId: implementation.opId })
    expect(unheld(state)).toEqual(unheld(foldSession(before).state))
    expect(positionAfter(after)).toEqual(positionAfter(before))
    yield* heldEverywhere(harness, implementation, true)
    const shown = yield* status(harness.status)
    expect(shown.heldRestore).toEqual(
      Option.some({ request, last: Option.some(event) }),
    )
    const closed = yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "giving up",
    })
    expect(closed).toBeInstanceOf(SessionClosed)
    expect(
      Arr.filter(
        harness.keeperCalls,
        (call) => call.kind === "removeSessionRefs",
      ),
    ).toEqual([])
  })

const unverifiedHolds = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const before = yield* eventsOf(harness)
    harness.restorerScript.results = [
      new RestoreUnverified({
        reason: "the fresh snapshot could not be taken",
      }),
    ]
    const exit = yield* Effect.exit(
      backedUpTo(harness, toAttemptOf(implementation)),
    )
    failsWith(exit, Schema.is(BackUpHeld))
    const after = yield* eventsOf(harness)
    const last = Arr.last(after)
    expect(Option.exists(last, Schema.is(BackUpUnverified))).toBe(true)
    expect(Option.getOrUndefined(last)).toMatchObject({
      target: toAttemptOf(implementation),
      reason: "the fresh snapshot could not be taken",
    })
    expect(failureOf(exit)).toMatchObject({
      _tag: "BackUpHeld",
      event: Option.getOrUndefined(last),
    })
    expect(unheld(foldSession(after).state)).toEqual(
      unheld(foldSession(before).state),
    )
    yield* heldAmong(harness, plainImplement(harness))
    yield* heldAmong(harness, backedUpTo(harness, new BackUpToOpen()))
    yield* heldAmong(
      harness,
      backedUpTo(harness, toAttemptOf(implementation), { keepCount: true }),
    )
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "giving up",
    })
  })

const holdBeforeObservations = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const failing = failingObservations(harness)
    yield* heldObserving(harness, failing, implementation, false)
    yield* refusedFor(
      harness,
      backUpOver(failing, toAttemptOf(implementation)),
      ["RestoreHeld"],
    )
    yield* refusedFor(
      harness,
      backUpOver(failing, new BackUpToOpen(), { keepCount: true }),
      ["RestoreHeld"],
    )
    const unattested = {
      target: toAttemptOf(implementation),
      keepCount: false,
      note: firstNote,
      attest: false,
    }
    yield* refusedFor(harness, backUp(failing, unattested), ["RestoreHeld"])
  })

const logRulesBeforeUnrunCheck = (harness: Harness) =>
  Effect.gen(function* () {
    const failing = failingObservations(harness)
    yield* refusedFor(harness, backUpOver(failing, new BackUpToOpen()), [
      "WrongState",
    ])
    yield* opened(harness)
    const unknown = new BackUpToAttempt({ opId: OpId.make("op-unknown") })
    yield* refusedFor(harness, backUpOver(failing, unknown), [
      "NotABackUpTarget",
    ])
    const before = yield* eventsOf(harness)
    failsWith(
      yield* Effect.exit(backUpOver(failing, new BackUpToOpen())),
      Schema.is(GitCommandFailed),
    )
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.restorerCalls).toEqual([])
  })

/**
 * `--attest` is judged after the hold, the state and the target and before
 * the worktree check (owner finding F1 of the correction): an unattested
 * back-up to a target, first run or matching rerun, is refused with
 * `NotAttested` alone, appending nothing and restoring nothing, even when
 * the worktree check cannot run; a Program that ran the check first fails
 * here with `GitCommandFailed`.
 */
const attestBeforeUnrunCheck = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    const failing = failingObservations(harness)
    const unattested = {
      target: new BackUpToOpen(),
      keepCount: false,
      note: firstNote,
      attest: false,
    }
    yield* refusedFor(harness, backUp(failing, unattested), ["NotAttested"])
    expect(harness.restorerCalls).toEqual([])
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const callsWhenHeld = Arr.length(harness.restorerCalls)
    yield* refusedFor(harness, backUp(failing, unattested), ["NotAttested"])
    expect(Arr.length(harness.restorerCalls)).toBe(callsWhenHeld)
    expect(yield* lastEvent(harness)).toBeInstanceOf(BackUpIncomplete)
  })

const rerunAppendsOneResult = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    const before = yield* lastEvent(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    const incomplete = yield* firstOf(harness, Schema.is(BackUpIncomplete))
    harness.trace.length = 0
    const result = yield* backedUpTo(harness, new BackUpToOpen(), {
      note: "Another reason.",
    })
    expect(result).toEqual(
      new BackedUp({
        sessionId: request.sessionId,
        target: new BackUpToOpen(),
      }),
    )
    expect(harness.trace).toMatchObject([logBatch("BackedUp")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(BackUpRequested))).toBe(1)
    expect(count(events, Schema.is(BackedUp))).toBe(1)
    expect(yield* firstOf(harness, Schema.is(BackUpRequested))).toMatchObject({
      note: firstNote,
    })
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", incomplete],
      ["apply", incomplete],
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

/**
 * A rerun called in memory with a blank note, which the CLI refuses and
 * no request may hold, still runs: the held request is restored and the
 * rerun's note is never built into one (owner finding F1).
 */
const rerunIgnoresBlankNote = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    const result = yield* backedUpTo(harness, new BackUpToOpen(), { note: " " })
    expect(result).toEqual(
      new BackedUp({
        sessionId: request.sessionId,
        target: new BackUpToOpen(),
      }),
    )
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(BackUpRequested))).toBe(1)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
      "apply",
      "precheck",
      "apply",
    ])
    expect(foldSession(events).state).toBeInstanceOf(OpenNoAttempt)
  })

const crashRedone = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const before = yield* lastEvent(harness)
    failAppendOf(harness, Schema.is(BackedUp))
    failsWith(
      yield* Effect.exit(backedUpTo(harness, toAttemptOf(implementation))),
      Schema.is(ProjectLogError),
    )
    harness.inject.appendFails = Option.none()
    expect(
      Option.exists(
        Arr.last(yield* eventsOf(harness)),
        Schema.is(BackUpRequested),
      ),
    ).toBe(true)
    const request = yield* firstOf(harness, Schema.is(BackUpRequested))
    yield* refusedFor(harness, plainImplement(harness), [
      "RestoreHeld",
      "WrongState",
    ])
    harness.trace.length = 0
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(harness.trace).toMatchObject([logBatch("BackedUp")])
    const events = yield* eventsOf(harness)
    expect(count(events, Schema.is(BackUpRequested))).toBe(1)
    expect(count(events, Schema.is(BackedUp))).toBe(1)
    expect(restoreSteps(harness)).toEqual([
      ["precheck", before],
      ["apply", request],
      ["precheck", request],
      ["apply", request],
    ])
    expect(foldSession(events).state).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: implementation.opId,
    })
  })

/** A pre-check refusal naming an ignored file in the way. */
const collision = new RestoreRefused({
  paths: ["build.log"],
  why: "an ignored file collides with the target",
})

const precheckRefusesFirstRun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.precheck = Option.some(collision)
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    failsWith(exit, Schema.is(BackUpRefused))
    expect(failureOf(exit)).toMatchObject({
      _tag: "BackUpRefused",
      refusal: collision,
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
    ])
    expect((yield* status(harness.status)).heldRestore).toEqual(Option.none())
  })

const precheckRefusesRerun = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    failsWith(
      yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      Schema.is(BackUpHeld),
    )
    harness.restorerScript.precheck = Option.some(collision)
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(backedUpTo(harness, new BackUpToOpen()))
    failsWith(exit, Schema.is(BackUpRefused))
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.map(harness.restorerCalls, (call) => call.kind)).toEqual([
      "precheck",
      "apply",
      "precheck",
    ])
    const held = (yield* status(harness.status)).heldRestore
    expect(Option.map(held, (restore) => restore.request)).toEqual(
      Option.some(yield* firstOf(harness, Schema.is(BackUpRequested))),
    )
  })

const refusedInInterrupted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    failAppendOf(harness, Schema.is(Finished))
    expect(Exit.isFailure(yield* Effect.exit(plainImplement(harness)))).toBe(
      true,
    )
    harness.inject.appendFails = Option.none()
    const intent = yield* firstOf(harness, Schema.is(Intended))
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    expect(yield* stateNow(harness)).toBeInstanceOf(Interrupted)
    yield* refusedFor(harness, backedUpTo(harness, new BackUpToOpen()), [
      "WrongState",
    ])
    expect(harness.restorerCalls).toEqual([])
  })

const refusedWithFailingCheck = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const failing: SessionContext = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        checkWorktree: () =>
          Effect.fail(new WorktreeUnready({ reason: "not locked" })),
      },
    }
    yield* refusedFor(
      harness,
      backUpOver(failing, toAttemptOf(implementation)),
      ["WorktreeCheckFailed"],
    )
    expect(harness.restorerCalls).toEqual([])
  })

const refusedNotATarget = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    const unknown = new BackUpToAttempt({ opId: OpId.make("op-unknown") })
    yield* refusedFor(harness, backedUpTo(harness, unknown), [
      "NotABackUpTarget",
    ])
    expect(harness.restorerCalls).toEqual([])
  })

/** An implementation appended by hand, finished with success, whose end tree was never kept. */
const unkeptImplementation = (harness: Harness) =>
  Effect.gen(function* () {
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
      new Finished({ opId, outcome: new Success(), endedAt: 1 }),
    ])
    return opId
  })

const refusedWithNoKeptEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = yield* unkeptImplementation(harness)
    const target = new BackUpToAttempt({ opId })
    const shown = yield* status(harness.status)
    expect(
      Option.map(
        openSessionOf(shown.state),
        (session) => session.backUpTargets,
      ),
    ).toEqual(Option.some([new BackUpToOpen(), target]))
    expect(shown.noKeptEndTree).toEqual([opId])
    expect(shown.noKeptBackUpTree).toEqual([target])
    yield* refusedFor(harness, backedUpTo(harness, target), ["NoKeptTree"])
  })

/** The hex digits of a SHA-256 digest. */
const sha256HexDigits = 64

/** A session opened by hand on the harness's worktree, with no tree kept at its open. */
const sessionOpenedBy = (harness: Harness, sessionId: SessionId) =>
  new SessionOpened({
    sessionId,
    tranche,
    taskPath: harness.taskFile,
    taskSha256: Sha256.make(Arr.join(Arr.replicate("a", sha256HexDigits), "")),
    baseRevision: harness.base,
    worktree: {
      path: harness.worktree.path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    },
  })

const refusedWithNoKeptOpen = (harness: Harness) =>
  Effect.gen(function* () {
    const earlier = SessionId.make("s-earlier")
    yield* append(harness, [
      sessionOpenedBy(harness, earlier),
      new SnapshotKept({
        sessionId: earlier,
        point: new KeptAtOpen(),
        tree: fakeKeptTree,
        ref: "refs/tarlatan/s-earlier/open",
        excludeDigest: emptyDigest,
      }),
      new SessionClosed({
        sessionId: earlier,
        how: CloseKinds.Abandoned,
        note: "",
        attests: Option.none(),
      }),
      sessionOpenedBy(harness, SessionId.make("s-later")),
    ])
    expect(yield* stateNow(harness)).toBeInstanceOf(OpenNoAttempt)
    const shown = yield* status(harness.status)
    expect(shown.noKeptEndTree).toEqual([])
    expect(shown.noKeptBackUpTree).toEqual([new BackUpToOpen()])
    yield* refusedFor(harness, backedUpTo(harness, new BackUpToOpen()), [
      "NoKeptTree",
    ])
  })

const clearsRejection = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    yield* reject(harness.context, { note: "not this" })
    expect(yield* stateNow(harness)).toBeInstanceOf(Rejected)
    yield* backedUpTo(harness, toAttemptOf(implementation))
    const state = yield* stateNow(harness)
    expect(state).toBeInstanceOf(AwaitingHandoff)
    expect(state).toMatchObject({ opId: implementation.opId, usable: true })
    yield* reject(harness.context, { note: "still not this" })
    expect(yield* stateNow(harness)).toBeInstanceOf(Rejected)
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(yield* stateNow(harness)).toBeInstanceOf(OpenNoAttempt)
  })

const fromUnusablePosition = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* Effect.exit(implemented(harness, claudeCrash))
    const crashed = yield* firstOf(harness, Schema.is(Intended))
    expect(yield* stateNow(harness)).toMatchObject({
      _tag: "AwaitingHandoff",
      opId: crashed.opId,
      usable: false,
    })
    yield* refusedFor(harness, backedUpTo(harness, toAttemptOf(crashed)), [
      "NotABackUpTarget",
    ])
    const openKept = yield* firstOf(harness, Schema.is(SnapshotKept))
    expect(openKept.point).toEqual(new KeptAtOpen())
    yield* backedUpTo(harness, new BackUpToOpen())
    expect(Arr.map(harness.restorerCalls, (call) => call.target)).toEqual([
      { tree: openKept.tree, excludeDigest: openKept.excludeDigest },
      { tree: openKept.tree, excludeDigest: openKept.excludeDigest },
    ])
    expect(yield* stateNow(harness)).toBeInstanceOf(OpenNoAttempt)
  })

const statusShowsTargets = (harness: Harness) =>
  Effect.gen(function* () {
    const implementation = yield* implementedSession(harness)
    const shown = yield* status(harness.status)
    expect(
      Option.map(
        openSessionOf(shown.state),
        (session) => session.backUpTargets,
      ),
    ).toEqual(Option.some([new BackUpToOpen(), toAttemptOf(implementation)]))
    expect(shown.noKeptBackUpTree).toEqual([])
    yield* backedUpTo(harness, new BackUpToOpen())
    const after = yield* status(harness.status)
    expect(
      Option.map(
        openSessionOf(after.state),
        (session) => session.backUpTargets,
      ),
    ).toEqual(Option.some([new BackUpToOpen()]))
  })

describe("back-up over a scripted restorer", () => {
  it.effect(
    "an incomplete restore moves nothing and holds the session; every command but the rerun and close --abandoned names RestoreHeld",
    () => withHarness({}, incompleteHolds),
  )
  it.effect("an unverified restore holds the session the same way", () =>
    withHarness({}, unverifiedHolds),
  )
  it.effect(
    "the hold is reported before a busy ledger or a worktree check that cannot run",
    () => withHarness({}, holdBeforeObservations),
  )
  it.effect(
    "the state and the target are judged from the log before a worktree check that cannot run",
    () => withHarness({}, logRulesBeforeUnrunCheck),
  )
  it.effect(
    "an unattested back-up or matching rerun is refused with NotAttested before a worktree check that cannot run",
    () => withHarness({}, attestBeforeUnrunCheck),
  )
  it.effect("the rerun appends no request and one result", () =>
    withHarness({}, rerunAppendsOneResult),
  )
  it.effect("a rerun with a blank note restores the held request", () =>
    withHarness({}, rerunIgnoresBlankNote),
  )
  it.effect(
    "a crash after BackUpRequested is redone by the rerun, with one request and one BackedUp",
    () => withHarness({}, crashRedone),
  )
  it.effect("a pre-check refusal appends nothing and runs no restore", () =>
    withHarness({}, precheckRefusesFirstRun),
  )
  it.effect(
    "a rerun whose pre-check refuses appends nothing and stays held",
    () => withHarness({}, precheckRefusesRerun),
  )
  it.effect("is refused in Interrupted with WrongState alone", () =>
    withHarness({}, refusedInInterrupted),
  )
  it.effect("is refused with a failing worktree check alone", () =>
    withHarness({}, refusedWithFailingCheck),
  )
  it.effect(
    "is refused to an attempt that is not a target with NotABackUpTarget alone",
    () => withHarness({}, refusedNotATarget),
  )
  it.effect(
    "is refused with NoKeptTree alone to an attempt whose end was not kept, which status lists",
    () => withHarness({}, refusedWithNoKeptEnd),
  )
  it.effect(
    "is refused with NoKeptTree alone to an open that only another session kept",
    () => withHarness({}, refusedWithNoKeptOpen),
  )
  it.effect(
    "clears a rejection, back to the rejected attempt and to the open",
    () => withHarness({}, clearsRejection),
  )
  it.effect(
    "returns an unusable position to the open, whose kept tree it restores",
    () => withHarness({}, fromUnusablePosition),
  )
  it.effect("status shows the open session's back-up targets", () =>
    withHarness({}, statusShowsTargets),
  )
})
