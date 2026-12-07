// One assisted cycle end to end (plan "Slice A2", assisted-cycle): open,
// implement, review --attest, correct --attest, review, close --finished,
// with fake clients over a real disposable repository. The log is exactly
// the expected batches, including the quota hold and waiver every Codex
// review needs while the default policy lists no Codex window; each brief
// is built from recorded inputs only; and nothing launches without its
// command. The owner's findings file is the first review's draft, copied
// as it is; the second review, which finds nothing, drafts an empty list.

// One assisted cycle end to end (plan "Slice A2", assisted-cycle): the
// log is exactly the expected batches, including the quota hold and
// waiver every Codex review needs while the default policy lists no Codex
// window, and nothing launches without its command.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { SessionClosed } from "../../src/domain/events.ts"
import { Attestations, CloseKinds } from "../../src/domain/session.ts"
import { eventsOf, logBatch, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { cycle } from "./assisted-cycle-fixtures.ts"

/** The log's events as tags, one array per batch the cycle wrote. */
const expectedBatches = [
  ["SessionOpened", "PolicyRecorded", "SnapshotKept", "Approved"],
  ["Intended", "LauncherRecorded", "BriefRecorded", "SnapshotKept"],
  ["Launched"],
  ["Finished", "ReportRecorded", "StepCostRecorded", "SnapshotKept"],
  ["HoldCreated"],
  ["Waived"],
  [
    "SnapshotTaken",
    "HandoffApproved",
    "Intended",
    "ReviewScoped",
    "LauncherRecorded",
    "BriefRecorded",
    "SnapshotKept",
  ],
  ["Launched"],
  [
    "Finished",
    "ReportRecorded",
    "StepCostRecorded",
    "FindingsRecorded",
    "ReviewRolloutRecorded",
    "SnapshotKept",
  ],
  [
    "ReviewChecked",
    "HandoffApproved",
    "Intended",
    "LauncherRecorded",
    "BriefRecorded",
    "SnapshotKept",
  ],
  ["Launched"],
  ["Finished", "ReportRecorded", "StepCostRecorded", "SnapshotKept"],
  ["HoldCreated"],
  ["Waived"],
  [
    "SnapshotTaken",
    "HandoffApproved",
    "Intended",
    "ReviewScoped",
    "LauncherRecorded",
    "BriefRecorded",
    "SnapshotKept",
  ],
  ["Launched"],
  [
    "Finished",
    "ReportRecorded",
    "StepCostRecorded",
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

// Owner ruling (2026-11-20, R06 follow-up): each cycle test runs a whole
// cycle on a real repository, so it gets a named, provisional budget, the
// value of `endToEndMillis` (production-harness-clients.ts). The focused
// review saw the first test take 5,053 ms under Vitest's 5,000 ms default
// while docs and check ran beside the suite. Investigate if a run comes close
// to this limit. Since dogfood-6e (owner ruling of 2026-11-27) that
// budget is the repository harness's `repositoryHarnessMillis`, the same
// 60,000 ms, which every test over a real repository harness uses.
describe("the assisted cycle with fake clients over a real repository", () => {
  it.effect(
    "writes exactly the expected batches and launches once per launch command",
    () => withHarness({ repository: true }, exactLog),
    repositoryHarnessMillis,
  )
})
