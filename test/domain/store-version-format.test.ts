// The log format a batch needs: `formatNeeded` is 6 for
// `FindingOverruledElsewhere` (dogfood-55) and `FindingSettled`
// (dogfood-56), 5 for `ChangeRecorded`
// (dogfood-22; a `SnapshotKept` at a change is in change-events.test.ts),
// 4 for `StepCostRecorded`
// (dogfood-20) and `LauncherRecorded` (dogfood-21), 3 for the task review's
// events, `TaskRulingAdded` and `TaskReviewChecked`, 2 for the members that
// raise a log to 2 and 1 for the rest; `batchFormat` and
// `raisedLogVersion` are in log-format-raise.test.ts since dogfood-55.
// Split from store-version.test.ts; its full header is in
// store-version.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Option, Record, Result, Schema } from "effect"
import {
  BackedUp,
  ChangeRecorded,
  ClientChosen,
  GateWaived,
  PathsDeleted,
  PolicyRecorded,
  ReviewScoped,
  BackUpIncomplete,
  BackUpRequested,
  BackUpUnverified,
  FindingOverruled,
  FindingOverruledElsewhere,
  FindingSettled,
  FindingsRecorded,
  LauncherRecorded,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
  RoundsGranted,
  RulingAdded,
  SessionClosed,
  SnapshotKept,
  StepCostRecorded,
  StepRetried,
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
  TaskReviewChecked,
  TaskRulingAdded,
} from "../../src/domain/events.ts"
import { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  CheckCommandRecorded,
  CheckCommandStarted,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { CloseKinds, SessionId } from "../../src/domain/session.ts"
import { formatNeeded } from "../../src/domain/log-format.ts"
import { type RawModule, rawTexts } from "../raw-modules.ts"

/** The fixture's text: one encoded row of every ProjectEvent member. */
const fixtureText = Option.getOrElse(
  Arr.head(
    Record.values(
      rawTexts(
        import.meta.glob<RawModule>("../fixtures/events/encoded-events.json", {
          query: "?raw",
          eager: true,
        }),
      ),
    ),
  ),
  () => "",
)

/** Every fixture row decoded as a ProjectEvent; empty when the fixture does not
 * decode. */
const fixtureEvents = Result.getOrElse(
  Schema.decodeUnknownResult(Schema.fromJsonString(Schema.Array(ProjectEvent)))(
    fixtureText,
  ),
  () => [],
)

describe("formatNeeded", () => {
  it("reads one event of every ProjectEvent member from the fixture", () => {
    expect(Arr.length(fixtureEvents)).toBe(Arr.length(ProjectEvent.members))
  })

  it(
    "is 2 for exactly FindingsRecorded, RulingAdded without fromTaskRuling, " +
      "FindingOverruled, RoundsGranted, SnapshotKept, the eight retry and " +
      "back-up events and the two review rollout events, 3 for the three " +
      "task review events, TaskRulingAdded and TaskReviewChecked, 4 for " +
      "StepCostRecorded and LauncherRecorded, 5 for ChangeRecorded, the " +
      "five check events, ClientChosen, ReviewScoped, GateWaived, " +
      "PolicyRecorded and PathsDeleted, 6 for FindingOverruledElsewhere " +
      "(dogfood-55) and FindingSettled (dogfood-56), and 1 for " +
      "the rest, over every fixture row (the fixture's SnapshotKept is at a " +
      "start, so 2)",
    () => {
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
      const isCoordinator = Schema.is(
        Schema.Union([StepCostRecorded, LauncherRecorded]),
      )
      const isFormatFive = Schema.is(
        Schema.Union([
          ChangeRecorded,
          CheckIntended,
          CheckCommandStarted,
          CheckCommandRecorded,
          CheckEnded,
          CheckWaived,
          ClientChosen,
          ReviewScoped,
          GateWaived,
          PolicyRecorded,
          PathsDeleted,
        ]),
      )
      const isFormatSix = Schema.is(
        Schema.Union([FindingOverruledElsewhere, FindingSettled]),
      )
      const expectedFormat = (event: ProjectEvent) =>
        isFormatSix(event)
          ? 6
          : isFormatFive(event)
            ? 5
            : isCoordinator(event)
              ? 4
              : isTaskReview(event)
                ? 3
                : isNewFormat(event)
                  ? 2
                  : 1
      expect(Arr.map(fixtureEvents, formatNeeded)).toEqual(
        Arr.map(fixtureEvents, expectedFormat),
      )
      expect(
        Arr.length(
          Arr.filter(fixtureEvents, (event) => formatNeeded(event) === 6),
        ),
      ).toBe(2)
      expect(
        Arr.length(
          Arr.filter(fixtureEvents, (event) => formatNeeded(event) === 5),
        ),
      ).toBe(11)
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
      expect(
        Arr.length(
          Arr.filter(fixtureEvents, (event) => formatNeeded(event) === 4),
        ),
      ).toBe(2)
    },
  )

  it(
    "is 2 for a SessionClosed exactly when its close kind is unconverged, " +
      "which v0.1.1 does not decode, and 1 otherwise",
    () => {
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
    },
  )
})

// The cases of `batchFormat` and `raisedLogVersion` moved to
// log-format-raise.test.ts (dogfood-55), unchanged.
