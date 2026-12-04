// Test helper: what the tests of a review's rollout record (dogfood-9
// owner ruling 8) share: a second thread id, a review's lines with other
// `thread.started` lines, batch F as the harness traced it, and the
// review's rollout event and the reason it records the rollout missing.
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
} from "../../src/domain/events.ts"
import { type ProjectEvent } from "../../src/domain/project-event.ts"
import { codexCompletedLines } from "../fixtures/clients/codex-events.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** A second thread id in Codex's shape. */
export const otherThreadId = "01a212e5-5268-75a3-a85b-000000000000"

/** The review's lines with the `thread.started` line replaced by `starts`. */
export const withStarts = (starts: ReadonlyArray<string>) =>
  Arr.appendAll(starts, Arr.drop(codexCompletedLines, 1))

/**
 * Batch F's tags as the harness traced them: the last log append of the
 * command.
 */
export const batchF = (harness: Harness) =>
  Option.getOrUndefined(
    Arr.findLast(harness.trace, (entry) => entry.kind === "log"),
  )

/** Whether `event` is a review's rollout event, recorded or missing. */
const isRolloutEvent = (event: ProjectEvent) =>
  Schema.is(ReviewRolloutRecorded)(event) ||
  Schema.is(ReviewRolloutMissing)(event)

/**
 * The rollout event of the last review, which the test requires to be there.
 */
export const rolloutEvent = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(Arr.findLast(events, isRolloutEvent)),
  )

/**
 * The reason of the last review's `ReviewRolloutMissing`, or a marker no test
 * expects when it recorded the rollout.
 */
export const missingReason = (harness: Harness) =>
  Effect.map(rolloutEvent(harness), (event) =>
    Schema.is(ReviewRolloutMissing)(event) ? event.reason : "<recorded>",
  )
