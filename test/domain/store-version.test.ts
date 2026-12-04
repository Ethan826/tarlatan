// The store format version decision (dogfood-5, owner rulings P2 and
// P3; v0.2.0, dogfood-6): total over every 32-bit `user_version`, decided
// per store against its own known version (the ledger 1, the log 3 since
// dogfood-17), and no outcome lowers a version, since only a store that
// read 0 is stamped. The format each event needs is checked over every row
// of the golden encoding fixture; v0.2.x's decision (known version 2)
// refuses a log a task review raised.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Record, Result, Schema } from "effect"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  FindingOverruled,
  FindingsRecorded,
  ProjectEvent,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  Released,
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
  RoundsGranted,
  RulingAdded,
  SessionClosed,
  SnapshotKept,
  StepRetried,
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  TaskReviewChecked,
  TaskRulingAdded,
  WorktreeClean,
} from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { CloseKinds, SessionId, Sha256 } from "../../src/domain/session.ts"
import {
  batchFormat,
  decideStoreVersion,
  firstStoreVersion,
  formatNeeded,
  invalidVersionReason,
  knownLedgerVersion,
  knownLogVersion,
  raisedLogVersion,
  StoreCurrent,
  StoreNewer,
  StoreOlderReadable,
  StoreUnstamped,
  StoreVersionInvalid,
} from "../../src/domain/store-version.ts"

/** The bounds of SQLite's signed 32-bit `user_version`. */
const int32Max = 2_147_483_647
const int32Min = -2_147_483_648

/** The known version of v0.1.1, which versioned both stores with one constant. */
const v011Known = 1

/** The log's known version in v0.2.x, whose `store-version.ts` decides a log with it (dogfood-17). */
const v02Known = 2

/** A v0.2 event: a review's findings. */
const findingsRecorded = new FindingsRecorded({
  sessionId: SessionId.make("s-1"),
  reviewOpId: OpId.make("op-2"),
  findings: [],
})

/** A task review's intent, an event of format 3. */
const taskReviewIntended = new TaskReviewIntended({
  opId: OpId.make("op-9"),
  taskPath: "/owner/task.md",
  taskCopy: "/state/task-review.op-9.task.md",
  taskSha256: Sha256.make("a".repeat(64)),
  includes: [],
  headRevision: Revision.make("b".repeat(40)),
  worktree: new WorktreeClean(),
  client: Clients.Codex,
  brief: {
    path: "/state/task-review.op-9.brief.md",
    sha256: Sha256.make("c".repeat(64)),
  },
})

/** The fixture's text: one encoded row of every ProjectEvent member. */
const fixtureText = Option.getOrElse(
  Arr.head(
    Record.values(
      import.meta.glob<string>("../fixtures/events/encoded-events.json", {
        query: "?raw",
        import: "default",
        eager: true,
      }),
    ),
  ),
  () => "",
)

/** Every fixture row decoded as a ProjectEvent; empty when the fixture does not decode. */
const fixtureEvents = Result.getOrElse(
  Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Array(ProjectEvent)))(
    fixtureText,
  ),
  () => [],
)

describe("decideStoreVersion", () => {
  it("knows ledger format version 1 and log format version 2, and stamps 1", () => {
    expect(knownLedgerVersion).toBe(1)
    expect(decideStoreVersion(2, v02Known)).toEqual(new StoreCurrent())
    expect(firstStoreVersion).toBe(1)
  })

  it("knows log format version 3 since the first task review (dogfood-17)", () => {
    expect(knownLogVersion).toBe(3)
  })

  it("decides 0 as unstamped, the one outcome a writer stamps", () => {
    expect(decideStoreVersion(0, knownLedgerVersion)).toEqual(
      new StoreUnstamped(),
    )
  })

  it("decides 1 as current for the ledger and older readable for the log", () => {
    expect(decideStoreVersion(1, knownLedgerVersion)).toEqual(
      new StoreCurrent(),
    )
    expect(decideStoreVersion(1, knownLogVersion)).toEqual(
      new StoreOlderReadable({ found: 1 }),
    )
  })

  it("decides 2 as newer for the ledger and current for the log", () => {
    expect(decideStoreVersion(2, knownLedgerVersion)).toEqual(
      new StoreNewer({ found: 2 }),
    )
    expect(decideStoreVersion(2, v02Known)).toEqual(new StoreCurrent())
  })

  it("decides 2 as older readable and 3 as current for the log since dogfood-17", () => {
    expect(decideStoreVersion(2, knownLogVersion)).toEqual(
      new StoreOlderReadable({ found: 2 }),
    )
    expect(decideStoreVersion(3, knownLogVersion)).toEqual(new StoreCurrent())
  })

  it("decides 0 as unstamped and -1 as invalid for both stores", () => {
    expect(decideStoreVersion(0, knownLogVersion)).toEqual(new StoreUnstamped())
    expect(decideStoreVersion(-1, knownLedgerVersion)).toEqual(
      new StoreVersionInvalid({ found: -1 }),
    )
    expect(decideStoreVersion(-1, knownLogVersion)).toEqual(
      new StoreVersionInvalid({ found: -1 }),
    )
  })

  it("decides 3 as newer for the log", () => {
    expect(decideStoreVersion(3, v02Known)).toEqual(
      new StoreNewer({ found: 3 }),
    )
  })

  it("decides 4 as newer for the log since dogfood-17", () => {
    expect(decideStoreVersion(4, knownLogVersion)).toEqual(
      new StoreNewer({ found: 4 }),
    )
  })

  it("refuses a raised log under v0.1.1's decision", () => {
    expect(decideStoreVersion(2, v011Known)).toEqual(
      new StoreNewer({ found: 2 }),
    )
  })

  it("refuses a log a task review raised under v0.2.x's decision, and reads a log at 2 there", () => {
    expect(
      decideStoreVersion(formatNeeded(taskReviewIntended), v02Known),
    ).toEqual(new StoreNewer({ found: 3 }))
    expect(
      decideStoreVersion(formatNeeded(findingsRecorded), v02Known),
    ).toEqual(new StoreCurrent())
  })

  it("decides 2 and the 32-bit maximum as newer, with the version found", () => {
    expect(decideStoreVersion(2, knownLedgerVersion)).toEqual(
      new StoreNewer({ found: 2 }),
    )
    expect(decideStoreVersion(int32Max, knownLedgerVersion)).toEqual(
      new StoreNewer({ found: int32Max }),
    )
  })

  it("decides -1 and the 32-bit minimum as invalid, not newer, with the version found", () => {
    expect(decideStoreVersion(-1, knownLedgerVersion)).toEqual(
      new StoreVersionInvalid({ found: -1 }),
    )
    expect(decideStoreVersion(int32Min, knownLedgerVersion)).toEqual(
      new StoreVersionInvalid({ found: int32Min }),
    )
  })

  it("stamps only a store that read 0, so no decision lowers a version", () => {
    const versions = [int32Min, -1, 0, 1, 2, int32Max]
    const stamped = Arr.filter(versions, (version) =>
      Schema.is(StoreUnstamped)(
        decideStoreVersion(version, knownLedgerVersion),
      ),
    )
    expect(stamped).toEqual([0])
    const stampedLog = Arr.filter(versions, (version) =>
      Schema.is(StoreUnstamped)(decideStoreVersion(version, knownLogVersion)),
    )
    expect(stampedLog).toEqual([0])
  })

  it("gives ruling P2's reason for a negative version", () => {
    expect(invalidVersionReason(-1)).toBe(
      "store format version -1 is not one tarlatan writes",
    )
  })
})

describe("formatNeeded", () => {
  it("reads one event of every ProjectEvent member from the fixture", () => {
    expect(Arr.length(fixtureEvents)).toBe(Arr.length(ProjectEvent.members))
  })

  it("is 2 for exactly FindingsRecorded, RulingAdded without fromTaskRuling, FindingOverruled, RoundsGranted, SnapshotKept, the eight retry and back-up events and the two review rollout events, 3 for the three task review events, TaskRulingAdded and TaskReviewChecked, and 1 for the rest, over every fixture row", () => {
    const isTaskReview = Schema.is(
      Schema.Union([
        TaskReviewIntended,
        TaskReviewLaunched,
        TaskReviewRecorded,
        TaskRulingAdded,
        TaskReviewChecked,
      ]),
    )
    const isNewFormat = Schema.is(
      Schema.Union([
        FindingsRecorded,
        RulingAdded,
        FindingOverruled,
        RoundsGranted,
        SnapshotKept,
        RetryRequested,
        StepRetried,
        RetryIncomplete,
        RetryUnverified,
        BackUpRequested,
        BackedUp,
        BackUpIncomplete,
        BackUpUnverified,
        ReviewRolloutRecorded,
        ReviewRolloutMissing,
      ]),
    )
    const expectedFormat = (event: ProjectEvent) =>
      isTaskReview(event) ? 3 : isNewFormat(event) ? 2 : 1
    expect(Arr.map(fixtureEvents, formatNeeded)).toEqual(
      Arr.map(fixtureEvents, expectedFormat),
    )
    expect(
      Arr.length(
        Arr.filter(fixtureEvents, (event) => formatNeeded(event) === 2),
      ),
    ).toBe(15)
    expect(
      Arr.length(
        Arr.filter(fixtureEvents, (event) => formatNeeded(event) === 3),
      ),
    ).toBe(5)
  })

  it("is 2 for a SessionClosed exactly when its close kind is unconverged, which v0.1.1 does not decode, and 1 otherwise", () => {
    const formatOf = (how: (typeof CloseKinds)[keyof typeof CloseKinds]) =>
      formatNeeded(
        new SessionClosed({
          sessionId: SessionId.make("s-1"),
          how,
          note: "closed",
          attests: Option.none(),
        }),
      )
    const raisingKinds = Arr.filter(
      Record.values(CloseKinds),
      (how) => formatOf(how) === 2,
    )
    expect(raisingKinds).toEqual([CloseKinds.Unconverged])
    expect(
      Arr.filter(Record.values(CloseKinds), (how) => formatOf(how) === 1),
    ).toHaveLength(3)
  })
})

describe("batchFormat and raisedLogVersion", () => {
  const released = new Released({ opId: OpId.make("op-1") })

  it("is the highest format in the batch, and 1 for a batch of v0.1 events or none", () => {
    expect(batchFormat([])).toBe(1)
    expect(batchFormat([released])).toBe(1)
    expect(batchFormat([released, findingsRecorded])).toBe(2)
    expect(batchFormat([findingsRecorded, taskReviewIntended, released])).toBe(
      3,
    )
  })

  it("raises to the batch's format only when it is at least 2 and above the log's version", () => {
    expect(raisedLogVersion(0, 1)).toEqual(Option.none())
    expect(raisedLogVersion(1, 1)).toEqual(Option.none())
    expect(raisedLogVersion(0, 2)).toEqual(Option.some(2))
    expect(raisedLogVersion(1, 2)).toEqual(Option.some(2))
    expect(raisedLogVersion(2, 2)).toEqual(Option.none())
    expect(raisedLogVersion(1, 3)).toEqual(Option.some(3))
    expect(raisedLogVersion(2, 3)).toEqual(Option.some(3))
  })

  it("never lowers a version: a log at 3 stays at 3 for every format", () => {
    expect(raisedLogVersion(3, 1)).toEqual(Option.none())
    expect(raisedLogVersion(3, 2)).toEqual(Option.none())
    expect(raisedLogVersion(3, 3)).toEqual(Option.none())
  })
})
