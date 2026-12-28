// The rulings of an overrule elsewhere in a since-last review's brief,
// through Program (dogfood-55 ruling 8, fact 11; review my6kbe5p-e48kp6
// F6). Review A and review B each record F1 and F2, and each correction is
// given F1 alone. The owner then overrules A's F2 elsewhere (R1) and B's
// F2 elsewhere (R2), and a Claude review since the last review runs. Its
// brief lists R2 among the rulings on B's findings and R1 there not at
// all, and its "Owner rulings" section lists both. Counterexamples: a
// ruling shown only in the general list; rulings matched by the short id,
// which would list R1 too; a brief that drops the new ruling.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { BriefRecorded } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { overrule } from "../../src/program/rulings.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterImplement,
  correctedFrom,
  editing,
  eventsWhere,
  findingsFileOf,
  reviewed,
} from "./handoff-steps.ts"
import { onlyF1Of, recordedDraft } from "./findings-draft-fixture.ts"
import { claudeSinceLast, reviewedWith } from "./gate-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The line before the rulings on the last review's findings. */
const onThem = "The owner's rulings on them:"

/** The line after them, the reviewer's instruction. */
const afterThem = "Check that each finding above"

/**
 * Corrects from the recorded draft with F1's section alone, the corrector
 * writing `content`.
 */
const correctedOnF1 = (harness: Harness, content: string) =>
  Effect.gen(function* () {
    const draft = yield* recordedDraft(harness)
    writeFileSync(findingsFileOf(harness), onlyF1Of(draft))
    yield* correctedFrom(
      harness,
      findingsFileOf(harness),
      editing(content, "Corrected."),
    )
  })

/** `overrule <reviewOpId>:F2 --note <note>`. */
const overruledF2 = (harness: Harness, reviewOpId: OpId, note: string) =>
  overrule(harness.context, {
    reviewOpId: Option.some(reviewOpId),
    findingId: "F2",
    note,
  })

/** The text of the brief recorded for attempt `opId`. */
const briefOf = (harness: Harness, opId: string) =>
  Effect.map(
    Effect.flatMap(eventsWhere(harness, Schema.is(BriefRecorded)), (briefs) =>
      Effect.fromOption(Arr.findFirst(briefs, (brief) => brief.opId === opId)),
    ),
    (brief) => readFileSync(brief.briefPath, "utf8"),
  )

/** The text of `brief` from `start` to `end`, both left out. */
const between = (brief: string, start: string, end: string) => {
  const from = brief.indexOf(start)
  expect(from).toBeGreaterThanOrEqual(0)
  const to = brief.indexOf(end, from + start.length)
  expect(to).toBeGreaterThan(from)
  return brief.slice(from + start.length, to)
}

const sinceBriefChecked = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* correctedOnF1(harness, "Hello, Ada.\n")
    const second = yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* correctedOnF1(harness, "Hello, Grace.\n")
    yield* overruledF2(harness, first.opId, "Answered for review A.")
    yield* overruledF2(harness, second.opId, "Answered for review B.")
    const scoped = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    const brief = yield* briefOf(harness, scoped.opId)
    const ofFirst = `R1: Finding F2 of review ${first.opId}`
    const ofSecond = `R2: Finding F2 of review ${second.opId}`
    const onLast = between(brief, onThem, afterThem)
    expect(onLast).toContain(ofSecond)
    expect(onLast).toContain("Answered for review B.")
    expect(onLast).not.toContain("R1:")
    expect(onLast).not.toContain(first.opId)
    const general = between(brief, "## Owner rulings", "\n## ")
    expect(general).toContain(ofFirst)
    expect(general).toContain(ofSecond)
  })

describe("an overrule elsewhere in a since-last review's brief", () => {
  it.effect(
    "lists its ruling on the last review's findings, by review",
    () => withHarness({ repository: true }, sinceBriefChecked),
    repositoryHarnessMillis,
  )
})
