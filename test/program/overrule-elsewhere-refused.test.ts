// The refusals of `overrule` outside a correction (dogfood-55, ruling 9;
// new behavior), through Program over a made-up log and state directory
// (overrule-ledger-run.ts): a second overrule of one finding (fact 6); a
// finding the ledger does not list, and a review whose findings cannot be
// read, each naming the review and the finding, nothing appended (7). The
// task review is one the log records, with findings, in the session's span;
// each case's whole list of refusals is asserted, so no second refusal can
// stand beside the one expected (review my6kbe5p-e48kp6 F7).
// Counterexamples are named in each test.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import {
  FindingNotListed,
  FindingsUnreadable,
} from "../../src/features/command-rules.ts"
import {
  intent as taskIntent,
  record as taskRecord,
} from "../features/task-ruling-fixtures.ts"
import { op } from "../features/account-fixtures.ts"
import { utf8 } from "./account-copy-fixtures.ts"
import { handoffName, overruled } from "./account-justify-fixtures.ts"
import { legacyReview } from "./account-ledger-fixtures.ts"
import { correction3, review2 } from "./account-ledger-sessions.ts"
import { implemented, trees } from "./account-trees.ts"
import {
  brokenBlock,
  elsewhereOf,
  leftOut,
  leftOutFiles,
  otherSessionReview,
  twoBlocks,
  unreadableReasons,
} from "./overrule-elsewhere-fixtures.ts"
import {
  type Files,
  overruleOver,
  refusalsOf,
  refusalTags,
} from "./overrule-ledger-run.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"

/** A task review of the session. */
const taskReview = OpId.make("tr-1")

/**
 * Task review tr-1, recorded in the session's span with findings F1 and
 * F2, which asked for changes: findings the log holds that the ledger
 * never lists (review my6kbe5p-e48kp6 F7).
 */
const taskReviewed: ReadonlyArray<ProjectEvent> = [
  taskIntent({ op: taskReview }),
  taskRecord(taskReview, new ChangesRequested(), Option.some(["F1", "F2"])),
]

/** `overrule <reviewOpId>:<findingId>` over `events` and `files`. */
const overruleIn =
  (harness: Harness, events: ReadonlyArray<ProjectEvent>, files: Files) =>
  (reviewOpId: OpId, findingId: string) =>
    overruleOver(harness, events, files, findingId, Option.some(reviewOpId))

const overruledTwice = (harness: Harness) =>
  Effect.gen(function* () {
    const once = yield* overruleIn(harness, leftOut, leftOutFiles)(op(2), "F2")
    const again = overruleIn(harness, once.log, leftOutFiles)
    const twice = yield* again(op(2), "F2")
    expect(refusalTags(twice.result)).toEqual(["FindingOverruledAlready"])
    expect(twice.batches).toEqual([])
    const during = [
      ...implemented,
      ...review2(),
      ...overruled(2, "F2", 1, "Overruled during the correction."),
      ...correction3(),
    ]
    const after = yield* overruleIn(harness, during, leftOutFiles)(op(2), "F2")
    expect(refusalTags(after.result)).toEqual(["FindingOverruledAlready"])
    expect(after.batches).toEqual([])
  })

/** The refusals of `op:findingId` over `events`; nothing appended. */
const refusedIn =
  (harness: Harness, events: ReadonlyArray<ProjectEvent>) =>
  (reviewOpId: OpId, findingId: string) =>
    Effect.map(
      overruleIn(harness, events, leftOutFiles)(reviewOpId, findingId),
      (run) => {
        expect(run.batches).toEqual([])
        return refusalsOf(run.result)
      },
    )

const notListed = (harness: Harness) =>
  Effect.gen(function* () {
    const refused = refusedIn(harness, leftOut)
    const listedNot = (reviewOpId: OpId, findingId: string) => [
      new FindingNotListed({ reviewOpId, findingId }),
    ]
    expect(yield* refused(op(9), "F1")).toEqual(listedNot(op(9), "F1"))
    const withTaskReview = refusedIn(harness, [...leftOut, ...taskReviewed])
    expect(yield* withTaskReview(taskReview, "F1")).toEqual(
      listedNot(taskReview, "F1"),
    )
    expect(yield* refused(op(2), "F9")).toEqual(listedNot(op(2), "F9"))
    const others = [...leftOut, ...otherSessionReview(9)]
    const withOther = refusedIn(harness, others)
    expect(yield* withOther(op(9), "F1")).toEqual(listedNot(op(9), "F1"))
    const recorded = yield* overruleIn(harness, leftOut, {})(op(2), "F2")
    expect(recorded.result).toEqual(Result.succeed(elsewhereOf(2, "F2")))
    expect(recorded.reads).toEqual([])
  })

const unreadable = (harness: Harness) =>
  Effect.gen(function* () {
    const legacy = (handoff: Uint8Array) => [
      ...implemented,
      ...legacyReview(2, trees.implemented, handoff),
    ]
    const reasonWith = (handoff: Uint8Array, files: Files) =>
      Effect.map(
        overruleIn(harness, legacy(handoff), files)(op(2), "F2"),
        (run) => {
          expect(run.batches).toEqual([])
          const reasons = unreadableReasons(run.result)
          const unreadableOnly = reasons.map(
            (reason) =>
              new FindingsUnreadable({
                reviewOpId: op(2),
                findingId: "F2",
                reason,
              }),
          )
          expect(refusalsOf(run.result)).toEqual(unreadableOnly)
          return reasons
        },
      )
    expect(yield* reasonWith(twoBlocks, {})).toEqual([
      `no regular file at /state/${handoffName(2)}`,
    ])
    const otherBytes = { [handoffName(2)]: utf8("Other bytes.\n") }
    expect(yield* reasonWith(twoBlocks, otherBytes)).toEqual([
      "its bytes do not match the recorded digest",
    ])
    const brokenFiles = { [handoffName(2)]: brokenBlock }
    expect(yield* reasonWith(brokenBlock, brokenFiles)).toEqual([
      expect.stringContaining("its findings block does not decode"),
    ])
  })

describe("overrule outside a correction, refused", () => {
  // Fact 6. Counterexample: two rulings for one finding.
  it.effect(
    "refuses a second overrule elsewhere, and one after a " +
      "FindingOverruled, appending nothing",
    () => withHarness({}, overruledTwice),
  )

  // Fact 7. Counterexamples: one refusal for all; a handoff read where the
  // record is enough.
  it.effect(
    "refuses a finding the ledger does not list, naming the review and " +
      "the finding, and reads no handoff for a recorded review",
    () => withHarness({}, notListed),
  )

  // Fact 7. Counterexample: "not recorded" for a review nobody could read.
  it.effect(
    "refuses a review whose handoff is missing, changed or does not " +
      "decode with the ledger's reason",
    () => withHarness({}, unreadable),
  )
})
