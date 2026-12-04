// Project log format raise by the retry and back-up events: each of the eight
// kinds raises a log at 1 to 2.
// Split from project-log-rulings.test.ts; its full header is in
// project-log-rulings.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Schema } from "effect"
import {
  BackedUp,
  BackUpIncomplete,
  BackUpRequested,
  BackUpToAttempt,
  BackUpToOpen,
  BackUpUnverified,
  RetryIncomplete,
  RetryRequested,
  RetryUnverified,
  StepRetried,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { OpId } from "../../src/domain/ids.ts"
import {
  sessionId,
  snapshotKept,
  withLogPath,
  raisedBy,
} from "./project-log-ruling-fixtures.ts"

/** The tree and exclusion digest a restore request names. */
const restoreTarget = {
  tree: snapshotKept.tree,
  excludeDigest: snapshotKept.excludeDigest,
}

/** The ended attempt a retry names. */
const endedOpId = OpId.make("op-1")

/** The back-up target of attempt op-2. */
const toReview = new BackUpToAttempt({ opId: OpId.make("op-2") })

/** One of each retry and back-up event (dogfood-8b), named for the test titles.
 * */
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

describe(
  "project log format raise by the retry and back-up events " + "(dogfood-8b)",
  () => {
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
  },
)
