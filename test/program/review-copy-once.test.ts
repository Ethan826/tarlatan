// A scoped review reads the correction's findings copy once (dogfood-23
// owner ruling 18; correction 2, finding F2): the observe step reads and
// verifies it before the snapshot, and the brief takes that text. A copy
// replaced while the snapshot is staged, after that read, neither stops the
// review nor reaches the brief.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { BriefRecorded, HandoffApproved } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { findingsCopyPath } from "../../src/program/findings-file.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  afterImplement,
  correctedFrom,
  eventsWhere,
  findingsFileOf,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { onlyF1Of, recordedDraft } from "./findings-draft-fixture.ts"
import { claudeSinceLast, reviewedWith } from "./gate-steps.ts"
import { lastWhere } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** What replaces the copy once the observe step has read it. */
const replacement = "- F9: A finding the owner never gave.\n"

/** The snapshot's last staging step (src/runtime/snapshot.ts). */
const writeTree = "write-tree"

/** The path of the findings copy the last correction was handed. */
const copyPathOf = (harness: Harness) =>
  Effect.gen(function* () {
    const approval = yield* lastWhere(harness, Schema.is(HandoffApproved))
    expect(approval.toRole).toBe(Roles.Corrector)
    const sha256 = yield* Effect.fromOption(approval.findingsSha256)
    return findingsCopyPath(
      harness.dir,
      yield* sessionIdOf(harness),
      approval.fromOpId,
      sha256,
    )
  })

/**
 * Replaces the file at `path` with {@link replacement} when the snapshot
 * first runs `write-tree`, which is after the observe step; fails no git
 * command.
 */
const replaceAtSnapshot = (harness: Harness, path: string) => {
  harness.inject.gitFails = Option.some((args) => {
    if (args[0] === writeTree) writeFileSync(path, replacement)
    return false
  })
}

const readOnce = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    // The findings file the owner passes on keeps the draft's shape
    // (dogfood-40a ruling 5); it held `- F1: ... Keep this one.` before.
    const onlyF1 = onlyF1Of(yield* recordedDraft(harness))
    expect(onlyF1).toContain(":F1 (minor)\n")
    expect(onlyF1).not.toContain(":F2")
    writeFileSync(findingsFileOf(harness), onlyF1)
    yield* correctedFrom(harness, findingsFileOf(harness))
    const copy = yield* copyPathOf(harness)
    replaceAtSnapshot(harness, copy)
    const scoped = yield* reviewedWith(
      harness,
      claudeSinceLast,
      claudeReviewClean,
    )
    harness.inject.gitFails = Option.none()
    expect(readFileSync(copy, "utf8")).toBe(replacement)
    const briefs = yield* eventsWhere(harness, Schema.is(BriefRecorded))
    const record = yield* Effect.fromOption(
      Arr.findFirst(briefs, (brief) => brief.opId === scoped.opId),
    )
    const brief = readFileSync(record.briefPath, "utf8")
    expect(brief).toContain(
      "The findings the last correction was given:\n\n" + onlyF1,
    )
    expect(brief).not.toContain("F9")
  })

describe("the scoped review's findings copy", () => {
  it.effect(
    "is read once, before the snapshot, and the brief takes that text",
    () => withHarness({ repository: true }, readOnce),
    repositoryHarnessMillis,
  )
})
