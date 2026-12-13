// Dogfood-39 rulings 3 and 4, through Program: a reviewer's final message
// that gives its findings and then a second json block holding `[]` is
// malformed. A Codex and a Claude session review so ended are recorded
// `Unclassified`, with no `FindingsRecorded` and no findings draft, and the
// handoff file holds the whole message; a task review so ended records no
// findings and no draft, and its handoff holds the whole message.
// Counterexamples: a draft written from either block; the task review left
// on the old decoder. New behavior, no base stub: at the base the session
// reviews are `Success` (the last block, `[]`, decodes) and the task review
// records `Some([])` with a draft, so each case fails at its outcome.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { existsSync, readFileSync } from "node:fs"
import { FindingsRecorded } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { claudeReview } from "../fixtures/clients/claude-review.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import {
  afterImplement,
  draftPathOf,
  eventsWhere,
  reviewed,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { handoffPathOf } from "./stop-correction-fixtures.ts"
import { reviewedTask, taskReviewFileNames } from "./task-review-fixtures.ts"
import { lastRecord } from "./task-review-main-fixtures.ts"

/** A reply that gives two findings, then a second json block holding `[]`. */
const doubled =
  "Two problems.\n\n" +
  "```json\n" +
  '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
  '"summary": "The greeting lacks a name."}, ' +
  '{"id": "F2", "severity": "minor", "summary": "No test covers it."}]\n' +
  "```\n\n" +
  "If you accept the change as it stands:\n\n" +
  "```json\n[]\n```\n"

/**
 * Asserts the session review just recorded, `opId`, is `Unclassified` with
 * no findings recorded and no draft, and that its handoff holds `doubled`.
 */
const recordedNothing = (
  harness: Harness,
  recorded: { readonly opId: OpId; readonly outcome: unknown },
) =>
  Effect.gen(function* () {
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(yield* eventsWhere(harness, Schema.is(FindingsRecorded))).toEqual([])
    expect(existsSync(yield* draftPathOf(harness))).toBe(false)
    const handoff = yield* handoffPathOf(harness, recorded.opId)
    expect(readFileSync(handoff, "utf8")).toBe(doubled)
  })

const codexDoubled = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewed(harness, codexReview(doubled))
    yield* recordedNothing(harness, recorded)
  })

const claudeDoubled = (script: ClientScript) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewedWith(harness, claudeWhole, script)
    yield* recordedNothing(harness, recorded)
  })

const taskReviewDoubled = (harness: Harness) =>
  Effect.gen(function* () {
    yield* reviewedTask(harness, codexReview(doubled))
    const recorded = yield* lastRecord(harness)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(recorded.findings).toEqual(Option.none())
    expect(recorded.files.draft).toEqual(Option.none())
    const drafts = Arr.filter(taskReviewFileNames(harness), (name) =>
      name.endsWith(".findings-draft.md"),
    )
    expect(drafts).toEqual([])
    expect(readFileSync(recorded.files.handoff.path, "utf8")).toBe(doubled)
  })

describe("a reply with a second json block (dogfood-39 ruling 3)", () => {
  it.effect(
    "is Unclassified for a Codex session review, with no draft",
    () => withHarness({ repository: true }, codexDoubled),
    repositoryHarnessMillis,
  )
  it.effect(
    "is Unclassified for a Claude session review, with no draft",
    () =>
      withHarness({ repository: true }, claudeDoubled(claudeReview(doubled))),
    repositoryHarnessMillis,
  )
  it.effect("records no findings and no draft for a task review", () =>
    withHarness({}, taskReviewDoubled),
  )
})
