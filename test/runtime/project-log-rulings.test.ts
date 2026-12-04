// The log raise for the owner's rulings (v0.2.0, dogfood-6b): a log at
// format 1 is raised to 2 by the first append that holds `RulingAdded`,
// and, separately, by the first that holds `FindingOverruled`, since
// v0.1.1 decodes neither; likewise `RoundsGranted` and a `SessionClosed`
// whose close kind is `unconverged` (dogfood-7) and `SnapshotKept`
// (dogfood-8), and each of the eight retry and back-up events, each
// appended alone (dogfood-8b), and each of the two review rollout events
// (dogfood-9), after which v0.1.1's
// version decision refuses the log as newer instead of misreading the
// close. A close of another kind leaves the log at 1.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import type { Scope } from "effect"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  BackUpUnverified,
  FindingOverruled,
  LedgerBound,
  LogPosition,
  type ProjectEvent,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
  RoundsGranted,
  RulingAdded,
  SessionClosed,
  SnapshotKept,
  StepRetried,
} from "../../src/domain/events.ts"
import { OpId, Revision, RulingId, ThreadId } from "../../src/domain/ids.ts"
import { KeptAtOpen } from "../../src/domain/kept-snapshots.ts"
import {
  type CloseKind,
  CloseKinds,
  SessionId,
  Sha256,
} from "../../src/domain/session.ts"
import {
  decideStoreVersion,
  StoreNewer,
} from "../../src/domain/store-version.ts"
import { openProjectLog } from "../../src/runtime/project-log.ts"
import { versionOf } from "./store-version-fixtures.ts"

const busyMillis = 50
const sessionId = SessionId.make("s-1")
const bound = new LedgerBound({ path: "/ledger/ledger.sqlite" })
const rulingAdded = new RulingAdded({
  sessionId,
  rulingId: RulingId.make("R1"),
  text: "Keep the greeting in English.",
  supersedes: Option.none(),
})
const findingOverruled = new FindingOverruled({
  sessionId,
  reviewOpId: OpId.make("op-2"),
  findingId: "F1",
  rulingId: RulingId.make("R1"),
  note: "Out of scope.",
})
const roundsGranted = new RoundsGranted({
  sessionId,
  count: 1,
  note: "One more round.",
})
const snapshotKept = new SnapshotKept({
  sessionId,
  point: new KeptAtOpen(),
  tree: Revision.make("a".repeat(40)),
  ref: "refs/tarlatan/s-1/open",
  excludeDigest: Sha256.make(
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  ),
})

/** The known log version of v0.1.1, which decodes no `unconverged` close. */
const v011Known = 1

/** A `session close` of kind `how`. */
const closedAs = (how: CloseKind) =>
  new SessionClosed({ sessionId, how, note: "closed", attests: Option.none() })

/** Runs `use` with the path of a log in a fresh temporary directory, removed afterwards. */
const withLogPath = <A, E>(
  use: (path: string) => Effect.Effect<A, E, Scope.Scope>,
) => {
  const dir = mkdtempSync(`${tmpdir()}/tarlatan-log-`)
  return Effect.ensuring(
    Effect.scoped(use(`${dir}/log.sqlite`)),
    Effect.sync(() => {
      rmSync(dir, { recursive: true, force: true })
    }),
  )
}

/** Appends `bound` and sees the log at 1, then appends `raising` alone and sees it at 2. */
const raisedBy = (raising: ProjectEvent) => (path: string) =>
  Effect.gen(function* () {
    const log = yield* openProjectLog(path, busyMillis)
    yield* log.append(LogPosition.make(0), [bound])
    expect(yield* versionOf(path)).toBe(1)
    yield* log.append(LogPosition.make(1), [raising])
    expect(yield* versionOf(path)).toBe(2)
  })

/** Raises the log at 1 with an unconverged close, then decides its version as v0.1.1 would. */
const refusedByV011AfterUnconverged = (path: string) =>
  Effect.gen(function* () {
    yield* raisedBy(closedAs(CloseKinds.Unconverged))(path)
    expect(decideStoreVersion(yield* versionOf(path), v011Known)).toEqual(
      new StoreNewer({ found: 2 }),
    )
  })

/** Appends `bound` and an abandoned close to a new log, which stays at 1. */
const keptByAbandoned = (path: string) =>
  Effect.gen(function* () {
    const log = yield* openProjectLog(path, busyMillis)
    yield* log.append(LogPosition.make(0), [
      bound,
      closedAs(CloseKinds.Abandoned),
    ])
    expect(yield* versionOf(path)).toBe(1)
  })

describe("project log format raise by the rulings' events", () => {
  it.effect(
    "raises a log at 1 to 2 with the append that holds RulingAdded",
    () => withLogPath(raisedBy(rulingAdded)),
  )
  it.effect(
    "raises a log at 1 to 2 with the append that holds FindingOverruled",
    () => withLogPath(raisedBy(findingOverruled)),
  )
  it.effect(
    "raises a log at 1 to 2 with the append that holds RoundsGranted",
    () => withLogPath(raisedBy(roundsGranted)),
  )
  it.effect(
    "raises a log at 1 to 2 with the append that holds SnapshotKept (dogfood-8)",
    () => withLogPath(raisedBy(snapshotKept)),
  )
  it.effect(
    "raises a log at 1 to 2 with an unconverged close, which v0.1.1's decision then refuses as newer",
    () => withLogPath(refusedByV011AfterUnconverged),
  )
  it.effect("leaves a log at 1 with an abandoned close", () =>
    withLogPath(keptByAbandoned),
  )
})

/** The tree and exclusion digest a restore request names. */
const restoreTarget = {
  tree: snapshotKept.tree,
  excludeDigest: snapshotKept.excludeDigest,
}

/** The ended attempt a retry names. */
const endedOpId = OpId.make("op-1")

/** The back-up target of attempt op-2. */
const toReview = new BackUpToAttempt({ opId: OpId.make("op-2") })

/** One of each retry and back-up event (dogfood-8b), named for the test titles. */
const restoreEvents: ReadonlyArray<ProjectEvent> = [
  new RetryRequested({
    sessionId,
    endedOpId,
    ...restoreTarget,
    note: "The step stalled.",
  }),
  new StepRetried({ sessionId, endedOpId }),
  new RetryIncomplete({
    sessionId,
    endedOpId,
    paths: ["greeting.txt"],
    messages: ["busy"],
  }),
  new RetryUnverified({ sessionId, endedOpId, reason: "no fresh snapshot" }),
  new BackUpRequested({
    sessionId,
    target: new BackUpToOpen(),
    ...restoreTarget,
    keepCount: true,
    note: "Back up.",
  }),
  new BackedUp({ sessionId, target: toReview }),
  new BackUpIncomplete({
    sessionId,
    target: toReview,
    paths: ["greeting.txt"],
    messages: [],
  }),
  new BackUpUnverified({
    sessionId,
    target: new BackUpToOpen(),
    reason: "no fresh snapshot",
  }),
]

describe("project log format raise by the retry and back-up events (dogfood-8b)", () => {
  it("has one event of each of the eight kinds", () => {
    const kinds = [
      RetryRequested,
      StepRetried,
      RetryIncomplete,
      RetryUnverified,
      BackUpRequested,
      BackedUp,
      BackUpIncomplete,
      BackUpUnverified,
    ]
    expect(
      Arr.map(kinds, (kind) =>
        Arr.length(Arr.filter(restoreEvents, Schema.is(kind))),
      ),
    ).toEqual(Arr.replicate(1, 8))
  })
  it.effect.each(restoreEvents)(
    "raises a log at 1 to 2 with the append that holds $_tag",
    (event) => withLogPath(raisedBy(event)),
  )
})

/** One of each review rollout event (dogfood-9), named for the test titles. */
const rolloutEvents: ReadonlyArray<ProjectEvent> = [
  new ReviewRolloutRecorded({
    sessionId,
    opId: OpId.make("op-2"),
    threadId: ThreadId.make("01a212e5-5268-75a3-a85b-dfc74e647ccd"),
    sourcePath:
      "/state/codex-home/codex/sessions/2026/11/29/rollout-x-01a212e5-5268-75a3-a85b-dfc74e647ccd.jsonl",
    rolloutPath: "/state/s-1.op-2.rollout.jsonl",
    rolloutSha256: snapshotKept.excludeDigest,
  }),
  new ReviewRolloutMissing({
    sessionId,
    opId: OpId.make("op-2"),
    reason: "the review's stream started no thread",
  }),
]

describe("project log format raise by the review rollout events (dogfood-9)", () => {
  it("has one event of each of the two kinds", () => {
    const kinds = [ReviewRolloutRecorded, ReviewRolloutMissing]
    expect(
      Arr.map(kinds, (kind) =>
        Arr.length(Arr.filter(rolloutEvents, Schema.is(kind))),
      ),
    ).toEqual([1, 1])
  })
  it.effect.each(rolloutEvents)(
    "raises a log at 1 to 2 with the append that holds $_tag",
    (event) => withLogPath(raisedBy(event)),
  )
})
