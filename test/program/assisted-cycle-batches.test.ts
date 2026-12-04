// One assisted cycle end to end (plan "Slice A2", assisted-cycle): the
// log is exactly the expected batches, including the quota hold and
// waiver every Codex review needs while the default policy lists no Codex
// window, and nothing launches without its command.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { SessionClosed } from "../../src/domain/events.ts"
import { Attestations, CloseKinds } from "../../src/domain/session.ts"
import {
  eventsOf,
  type Harness,
  logBatch,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import { cycle } from "./assisted-cycle-fixtures.ts"

/** The log's events as tags, one array per batch the cycle wrote. */
const expectedBatches = [
  ["SessionOpened", "SnapshotKept", "Approved"],
  ["Intended", "BriefRecorded", "SnapshotKept"],
  ["Launched"],
  ["Finished", "ReportRecorded", "SnapshotKept"],
  ["HoldCreated"],
  ["Waived"],
  [
    "SnapshotTaken",
    "HandoffApproved",
    "Intended",
    "BriefRecorded",
    "SnapshotKept",
  ],
  ["Launched"],
  [
    "Finished",
    "ReportRecorded",
    "FindingsRecorded",
    "ReviewRolloutRecorded",
    "SnapshotKept",
  ],
  [
    "ReviewChecked",
    "HandoffApproved",
    "Intended",
    "BriefRecorded",
    "SnapshotKept",
  ],
  ["Launched"],
  ["Finished", "ReportRecorded", "SnapshotKept"],
  ["HoldCreated"],
  ["Waived"],
  [
    "SnapshotTaken",
    "HandoffApproved",
    "Intended",
    "BriefRecorded",
    "SnapshotKept",
  ],
  ["Launched"],
  [
    "Finished",
    "ReportRecorded",
    "FindingsRecorded",
    "ReviewRolloutRecorded",
    "SnapshotKept",
  ],
  ["ReviewChecked", "SessionClosed"],
]

const exactLog = (harness: Harness) =>
  Effect.gen(function* () {
    const { launched, closed } = yield* cycle(harness)
    expect(launched).toEqual([0, 1, 2, 3, 4, 4])
    expect(closed).toMatchObject({
      how: CloseKinds.Finished,
      attests: Option.some(Attestations.QuiescenceAndInspection),
    })
    const events = yield* eventsOf(harness)
    expect(events).toMatchObject([
      { _tag: "WorktreeCreated" },
      ...expectedBatches.flat().map((tag) => ({ _tag: tag })),
    ])
    const logged = harness.trace.filter((entry) => entry.kind === "log")
    expect(logged).toMatchObject(
      expectedBatches.slice(1).map((tags) => logBatch(...tags)),
    )
    expect(Arr.filter(events, Schema.is(SessionClosed))).toHaveLength(1)
  })

describe("the assisted cycle with fake clients over a real repository", () => {
  it.effect(
    "writes exactly the expected batches and launches once per launch command",
    () => withHarness({ repository: true }, exactLog),
    repositoryHarnessMillis,
  )
})
