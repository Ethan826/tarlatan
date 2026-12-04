// `back-up` is refused in `Interrupted`, with a failing worktree check, to
// an attempt that is not a target and to a tree that was not kept, each
// alone.
// Split from back-up.test.ts; its full header is in back-up-held.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import {
  BackUpToAttempt,
  BackUpToOpen,
  Finished,
  Intended,
  SessionClosed,
  SessionOpened,
  SnapshotKept,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { GrantId, OpId } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-points.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds, SessionId, Sha256 } from "../../src/domain/session.ts"
import { Interrupted, OpenNoAttempt } from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { type SessionContext } from "../../src/program/session-context.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import { stepEnded } from "../../src/program/session.ts"
import { status } from "../../src/program/status.ts"
import { withHarness } from "./session-harness.ts"
import { emptyDigest, fakeKeptTree } from "./session-harness-fakes.ts"
import { type Harness } from "./session-harness-types.ts"
import { append, opened, refusedFor, tranche } from "./session-steps.ts"
import {
  backUpOver,
  backedUpTo,
  plainImplement,
  implementedSession,
  toAttemptOf,
  failAppendOf,
  firstOf,
  stateNow,
} from "./back-up-fixtures.ts"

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

/**
 * An implementation appended by hand, finished with success, whose end tree was
 * never kept.
 */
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

/**
 * A session opened by hand on the harness's worktree, with no tree kept at its
 * open.
 */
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

describe("back-up over a scripted restorer", () => {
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
    "is refused with NoKeptTree alone to an attempt whose end was not " +
      "kept, which status lists",
    () => withHarness({}, refusedWithNoKeptEnd),
  )
  it.effect(
    "is refused with NoKeptTree alone to an open that only another session " +
      "kept",
    () => withHarness({}, refusedWithNoKeptOpen),
  )
})
