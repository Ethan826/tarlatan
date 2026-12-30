// `holdsOf` as a property: every event kind is a hold creation, a release or
// neutral, and events that release nothing never change the hold set.
import { describe, it, expect } from "@effect/vitest"
import {
  HoldCreated,
  Intended,
  Launched,
  Finished,
  CommitRecorded,
  PreApproved,
  WaiverExpired,
  ReviewQueued,
  Unwound,
  TrancheEnded,
  LedgerBound,
  WorktreeIntended,
  WorktreeCreated,
  Rebased,
  BaseRequested,
  UnwindRequested,
  RestoreRequested,
  SessionOpened,
  ReportRecorded,
  SnapshotTaken,
  HandoffApproved,
  HandoffRejected,
  ReviewChecked,
  StepEndedByOwner,
  SessionClosed,
  BriefRecorded,
  FindingsRecorded,
  RulingAdded,
  FindingOverruled,
  FindingOverruledElsewhere,
  FindingSettled,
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
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  TaskRulingAdded,
  TaskReviewChecked,
  Approved,
  Waived,
  Released,
  Adopted,
  Reconciled,
  RequestCompleted,
  ProtectedReleased,
  StepCostRecorded,
  LauncherRecorded,
  ChangeRecorded,
  ClientChosen,
  ReviewScoped,
  GateWaived,
  PolicyRecorded,
  PathsDeleted,
} from "../../src/domain/events.ts"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import { Schema, Array as Arr } from "effect"
import {
  held,
  create,
  approval,
  quota,
  failure,
  uncertain,
  drift,
  protectedHold,
} from "./holds-fixtures.ts"
import { OpId } from "../../src/domain/ids.ts"

// Every event kind that neither creates a hold nor releases one under
// src/features/holds.ts; the kinds below must partition ProjectEvent.
const neutralKinds = [
  Intended,
  Launched,
  Finished,
  CommitRecorded,
  PreApproved,
  WaiverExpired,
  ReviewQueued,
  Unwound,
  TrancheEnded,
  LedgerBound,
  WorktreeIntended,
  WorktreeCreated,
  Rebased,
  BaseRequested,
  UnwindRequested,
  RestoreRequested,
  SessionOpened,
  ReportRecorded,
  SnapshotTaken,
  HandoffApproved,
  HandoffRejected,
  ReviewChecked,
  StepEndedByOwner,
  SessionClosed,
  BriefRecorded,
  FindingsRecorded,
  RulingAdded,
  FindingOverruled,
  FindingOverruledElsewhere,
  FindingSettled,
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
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  TaskRulingAdded,
  TaskReviewChecked,
  StepCostRecorded,
  LauncherRecorded,
  ChangeRecorded,
  ClientChosen,
  ReviewScoped,
  GateWaived,
  PolicyRecorded,
  CheckIntended,
  CheckCommandStarted,
  CheckCommandRecorded,
  CheckEnded,
  CheckWaived,
  PathsDeleted,
] as const

const releaseKinds = [
  Approved,
  Waived,
  Released,
  Adopted,
  Reconciled,
  RequestCompleted,
  ProtectedReleased,
] as const

const NeutralEvent = Schema.Union(neutralKinds)

const Insert = Schema.Struct({
  event: NeutralEvent,
  at: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 8 })),
})

const base: ReadonlyArray<ProjectEvent> = [
  create(approval),
  create(quota()),
  create(failure),
  new Released({ opId: OpId.make("op-1") }),
  create(uncertain),
  create(drift("supervisor")),
  create(drift("review")),
  create(protectedHold),
]

const withNeutral = (inserts: ReadonlyArray<typeof Insert.Type>) =>
  Arr.reduce(inserts, base, (events, insert) => [
    ...Arr.take(events, insert.at),
    insert.event,
    ...Arr.drop(events, insert.at),
  ])

describe("holdsOf property", () => {
  it("classifies every event kind as hold creation, release or neutral", () => {
    expect(new Set([HoldCreated, ...releaseKinds, ...neutralKinds])).toEqual(
      new Set(ProjectEvent.members),
    )
    expect(neutralKinds.length + releaseKinds.length + 1).toBe(
      ProjectEvent.members.length,
    )
  })

  it.prop(
    "events of every non-release kind never change the hold set (no " +
      "clock input exists)",
    { inserts: Schema.Array(Insert).check(Schema.isMaxLength(6)) },
    ({ inserts }) =>
      JSON.stringify(held(withNeutral(inserts))) === JSON.stringify(held(base)),
    { arbitrary: { runs: 300 } },
  )
})
