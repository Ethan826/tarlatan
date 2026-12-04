// A refused snapshot at open or at implement's start stops the command
// before its batch, and one at the end leaves batch F without its
// `KeptAtEnd`; an existing ref fails the review before batch I; status
// names an interrupted attempt (v0.2.0 design, "What is kept"; dogfood-8
// owner rulings 2 to 6).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import {
  Finished,
  Intended,
  ProjectLogError,
  Waived,
  WaiverExpired,
} from "../../src/domain/events.ts"
import { WaiverId } from "../../src/domain/ids.ts"
import { KeptAtStart, KeptRefFailed } from "../../src/domain/kept-snapshots.ts"
import { Grant } from "../../src/domain/ledger.ts"
import { ChangesRequested, Success } from "../../src/domain/outcomes.ts"
import { SnapshotPreflightRefused } from "../../src/domain/snapshot.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { openSession, stepEnded } from "../../src/program/session.ts"
import { KeptRefsListed, status } from "../../src/program/status.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { git } from "../runtime/git-repo.ts"
import {
  afterImplement,
  implemented,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  rowsOf,
  withHarness,
} from "./session-harness.ts"
import {
  append,
  failsWith,
  opened,
  quotaHold,
  tranche,
} from "./session-steps.ts"
import {
  keptOf,
  allKeptRefs,
  lastKinds,
  pointKey,
  withRefTaken,
} from "./kept-snapshots-fixtures.ts"
import { leavesNestedRepository } from "./kept-snapshots-fixtures.ts"

const existingRefFailsReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const before = yield* eventsOf(harness)
    harness.client.enqueue(codexFindings.codexReviewFindings)
    const exit = yield* Effect.exit(
      review(withRefTaken(harness, Schema.is(KeptAtStart)), {
        waive: true,
        attest: true,
      }),
    )
    failsWith(exit, Schema.is(KeptRefFailed))
    const after = yield* eventsOf(harness)
    expect(Arr.filter(after, Schema.is(Intended))).toEqual(
      Arr.filter(before, Schema.is(Intended)),
    )
    expect(Arr.filter(after, Schema.is(WaiverExpired))).toEqual([])
    expect(harness.client.launches).toHaveLength(1)
    expect(
      Arr.length(Arr.filter(yield* rowsOf(harness), Schema.is(Grant))),
    ).toBe(2)
    const shown = (yield* status(harness.status)).keptRefs
    expect(Schema.is(KeptRefsListed)(shown)).toBe(true)
    const orphans = Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) =>
          Arr.filter(session.refs, (ref) => ref.orphan),
        )
      : []
    expect(Arr.map(orphans, (ref) => ref.tree)).toHaveLength(1)
    expect(orphans[0]?.ref).toMatch(/\/start$/)
    expect((yield* reviewed(harness)).outcome).toEqual(new ChangesRequested())
    expect(
      Arr.filter(yield* eventsOf(harness), Schema.is(Waived)),
    ).toHaveLength(1)
  })

const refusedAtOpen = (harness: Harness) =>
  Effect.gen(function* () {
    yield* git(harness.worktree.path, "init", "--quiet", "-b", "main", "nested")
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(
      openSession(harness.context, { tranche, taskFile: harness.taskFile }),
    )
    failsWith(exit, Schema.is(SnapshotPreflightRefused))
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(yield* allKeptRefs(harness)).toEqual([])
  })

/**
 * A quota hold of Claude with an armed waiver `w-armed`, as a launch would find
 * it.
 */
const armedWaiver = (harness: Harness) =>
  append(harness, [
    quotaHold(Clients.Claude),
    new Waived({
      provider: Clients.Claude,
      waiverId: WaiverId.make("w-armed"),
    }),
  ])

const refusedAtImplementStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armedWaiver(harness)
    yield* git(harness.worktree.path, "init", "--quiet", "-b", "main", "nested")
    const exit = yield* Effect.exit(implement(harness.context, { waive: true }))
    failsWith(exit, Schema.is(SnapshotPreflightRefused))
    const events = yield* eventsOf(harness)
    expect(Arr.filter(events, Schema.is(Intended))).toEqual([])
    expect(Arr.filter(events, Schema.is(WaiverExpired))).toEqual([
      new WaiverExpired({ waiverId: WaiverId.make("w-armed") }),
    ])
    expect(
      Arr.length(Arr.filter(yield* rowsOf(harness), Schema.is(Grant))),
    ).toBe(1)
    expect(harness.client.launches).toEqual([])
    expect(
      Arr.map(yield* keptOf(harness), (event) => pointKey(event.point)),
    ).toEqual(["open"])
    const sessionId = yield* sessionIdOf(harness)
    expect(yield* allKeptRefs(harness)).toEqual([
      `refs/tarlatan/${sessionId}/open`,
    ])
  })

const refWriteFailsAtImplementStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* armedWaiver(harness)
    const exit = yield* Effect.exit(
      implement(withRefTaken(harness, Schema.is(KeptAtStart)), { waive: true }),
    )
    failsWith(exit, Schema.is(KeptRefFailed))
    const events = yield* eventsOf(harness)
    expect(Arr.filter(events, Schema.is(Intended))).toEqual([])
    expect(Arr.filter(events, Schema.is(WaiverExpired))).toEqual([])
    expect(harness.client.launches).toEqual([])
    yield* implemented(harness, undefined, true)
    const [intent] = Arr.filter(yield* eventsOf(harness), Schema.is(Intended))
    expect(intent?.waiverId).toEqual(Option.some(WaiverId.make("w-armed")))
  })

const refusedAtEnd = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const recorded = yield* implemented(harness, leavesNestedRepository)
    expect(recorded.outcome).toEqual(new Success())
    const events = yield* eventsOf(harness)
    expect(lastKinds(events, 2)).toEqual(["Finished", "ReportRecorded"])
    expect(
      Arr.map(yield* keptOf(harness), (event) => pointKey(event.point)),
    ).toEqual(["open", `start:${recorded.opId}`])
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([
      recorded.opId,
    ])
  })

const interruptedNamed = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.appendFails = Option.some((events) =>
      Arr.some(events, Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    expect(
      Exit.isFailure(
        yield* Effect.exit(implement(harness.context, { waive: false })),
      ),
    ).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    expect(Arr.filter(yield* eventsOf(harness), Schema.is(Finished))).toEqual(
      [],
    )
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([intent.opId])
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
    expect((yield* status(harness.status)).noKeptEndTree).toEqual([intent.opId])
  })

describe("snapshots kept by ref", () => {
  it.effect(
    "an existing ref fails the review before batch I, keeping its waiver, " +
      "and status marks the orphan",
    () => withHarness({ repository: true }, existingRefFailsReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "a refused snapshot fails session open with nothing appended",
    () => withHarness({ repository: true }, refusedAtOpen),
    repositoryHarnessMillis,
  )
  it.effect(
    "a refused snapshot at implement's start stops it before batch I, " +
      "orphans the grant and expires the waiver",
    () => withHarness({ repository: true }, refusedAtImplementStart),
    repositoryHarnessMillis,
  )
  it.effect(
    "a failed ref write at implement's start stops it before batch I and " +
      "keeps the waiver",
    () => withHarness({ repository: true }, refWriteFailsAtImplementStart),
    repositoryHarnessMillis,
  )
  it.effect(
    "a refused end snapshot still appends Finished and ReportRecorded, and " +
      "status names the attempt",
    () => withHarness({ repository: true }, refusedAtEnd),
    repositoryHarnessMillis,
  )
  it.effect(
    "status names an interrupted attempt, and the same attempt once the " +
      "owner attests it ended",
    () => withHarness({}, interruptedNamed),
  )
})
