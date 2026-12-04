// Project log format raise by the review rollout events: each of the two kinds
// raises a log at 1 to 2.
// Split from project-log-rulings.test.ts; its full header is in
// project-log-rulings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Schema } from "effect"
import {
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { OpId, ThreadId } from "../../src/domain/ids.ts"
import {
  sessionId,
  snapshotKept,
  withLogPath,
  raisedBy,
} from "./project-log-ruling-fixtures.ts"

/** One of each review rollout event (dogfood-9), named for the test titles. */
const rolloutEvents: ReadonlyArray<ProjectEvent> = [
  new ReviewRolloutRecorded({
    sessionId,
    opId: OpId.make("op-2"),
    threadId: ThreadId.make("01a212e5-5268-75a3-a85b-dfc74e647ccd"),
    sourcePath:
      "/state/codex-home/codex/sessions/2026/11/29/" +
      "rollout-x-01a212e5-5268-75a3-a85b-dfc74e647ccd.jsonl",
    rolloutPath: "/state/s-1.op-2.rollout.jsonl",
    rolloutSha256: snapshotKept.excludeDigest,
  }),
  new ReviewRolloutMissing({
    sessionId,
    opId: OpId.make("op-2"),
    reason: "the review's stream started no thread",
  }),
]

describe(
  "project log format raise by the review rollout events " + "(dogfood-9)",
  () => {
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
  },
)
