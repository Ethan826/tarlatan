// `session open`'s task-review check through the CLI's `main` (dogfood-18
// owner rulings 4, 5 and 7): stdout is `SessionOpened` alone, byte for
// byte, and stderr names the review and both HEADs when they differ, the
// one HEAD once when they agree, `no usable review` when there is none,
// and each unsettled qualified id; with no check appended stderr is
// empty. A configuration with `taskReview.required` reaches the command:
// after startup finished, the refusal leaves the log, the state files and
// the refs as they were, and changing only `taskReview` is no target
// mismatch. `status` shows the open session's own recorded check,
// unchanged by a later review or ruling, and none for a later session
// that recorded none.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { emptyCommit } from "../runtime/git-repo.ts"
import { endToEndMillis } from "./production-harness-clients.ts"
import { succeeded } from "./production-harness-run.ts"
import { withLayout } from "./production-harness-layout.ts"
import {
  twoFindings,
  prepared,
  reviewed,
  headOf,
  openedWith,
} from "./production-open-check-fixtures.ts"

const headsDifferWithUnsettled = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const review = yield* reviewed(layout, twoFindings)
      const reviewedHead = yield* headOf(layout)
      yield* succeeded(layout, [
        "task",
        "ruling",
        "add",
        "--task",
        layout.taskFile,
        "--text",
        "F1 is out of scope.",
        "--settles",
        `${review.opId}:F1`,
      ])
      yield* emptyCommit(layout.supervisor, "moved")
      const headNow = yield* headOf(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([
        `task review: ${review.opId} codex ChangesRequested ` +
          `at HEAD ${reviewedHead}`,
        `HEAD now: ${headNow}`,
        `unsettled: ${review.opId}:F2`,
      ])
    }),
  )

/**
 * Dogfood-18 follow-up (review 5, F2): with neither finding settled,
 * stderr names both unsettled ids, in the review's order. Printing only
 * the first fails here.
 */
const bothUnsettled = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const review = yield* reviewed(layout, twoFindings)
      const head = yield* headOf(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([
        `task review: ${review.opId} codex ChangesRequested at HEAD ${head}`,
        `unsettled: ${review.opId}:F1`,
        `unsettled: ${review.opId}:F2`,
      ])
    }),
  )

const headsAgree = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const review = yield* reviewed(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([
        `task review: ${review.opId} codex Success ` +
          `at HEAD ${yield* headOf(layout)}`,
      ])
    }),
  )

const noUsableReview = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      yield* succeeded(layout, [
        "task",
        "ruling",
        "add",
        "--task",
        layout.taskFile,
        "--text",
        "A ruling.",
      ])
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual(["task review: no usable review"])
    }),
  )

const cleanFixtureSilent = () =>
  withLayout((layout) =>
    Effect.gen(function* () {
      yield* prepared(layout)
      const { run } = yield* openedWith(layout)
      expect(run.err).toEqual([])
    }),
  )

describe("session open's check through the CLI", () => {
  it.effect(
    "prints SessionOpened alone on stdout, and the review, both HEADs " +
      "and the unsettled id on stderr",
    headsDifferWithUnsettled,
    endToEndMillis,
  )
  it.effect(
    "names both unsettled ids when neither finding is settled",
    bothUnsettled,
    endToEndMillis,
  )
  it.effect(
    "names one HEAD once when the HEADs agree",
    headsAgree,
    endToEndMillis,
  )
  it.effect(
    "says no usable review when the path has a ruling and no review",
    noUsableReview,
    endToEndMillis,
  )
  it.effect(
    "prints nothing on stderr with no check appended",
    cleanFixtureSilent,
    endToEndMillis,
  )
})
