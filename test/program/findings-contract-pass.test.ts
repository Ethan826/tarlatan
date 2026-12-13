// Dogfood-40a rulings 1 and 3, through Program over a real repository:
// after a review with two findings (F2 major, with a file; F1 minor),
// `correct` launches from the unedited draft, from the draft with a
// finding deleted, with edited bodies, and with `## Owner's notes` first
// and last, each in its own session. The corrector's brief shows the file
// as given, its notes under their heading, and `HandoffApproved` records
// the SHA-256 of the submitted bytes.
// Counterexamples: a contract that requires every recorded finding,
// rejects edited bodies or takes notes in one position only; notes dropped
// from the brief; a digest of a rewritten file.
//
// Regression guard: each case passes at the base, where any file was taken;
// the mutations "notes dropped from the brief" and "a duplicate or second
// notes section accepted" are killed here and in the refusal tests.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { recordedDraft, withNotes } from "./findings-draft-fixture.ts"
import {
  afterImplement,
  correctedFrom,
  findingsFileOf,
  reviewed,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { correctionBriefs } from "./stop-correction-fixtures.ts"

/** A review with two findings: F2 (major, with a file), then F1 (minor). */
const twoFindingsReview = twoFindings.codexReviewTwoFindings

/** The owner's notes these tests give. */
const notes = "## Owner's notes\n\nDo not edit docs/progress.md.\n"

/** The draft with its F1 section, the last, deleted. */
const withoutF1 = (draft: string) =>
  draft.slice(0, draft.indexOf("\n## ", draft.indexOf(":F2 (major)")) + 1)

/** The draft with both bodies edited, the `File:` line included. */
const editedBodies = (draft: string) =>
  draft
    .replace("File: `greeting.txt`", "File: `greeting.txt` only")
    .replace("The greeting lacks a name.", "Name Ada.\n# Not a heading")
    .replace("period at the end.", "period. Keep the test as it is.")

/** The draft with the owner's notes as its first section. */
const notesFirst = (draft: string) =>
  draft.replace("# Findings\n\n", `# Findings\n\n${notes}\n`)

/** The draft with the owner's notes as its last section. */
const notesLast = (draft: string) =>
  withNotes(draft, "Do not edit docs/progress.md.\n")

/**
 * Reviews with two findings, writes the draft as `edit` changes it, runs
 * `correct` and asserts it launched with the file's bytes in the brief and
 * their SHA-256 in `HandoffApproved`; gives the file's text.
 */
const launchedFrom = (edit: (draft: string) => string) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const review = yield* reviewed(harness, twoFindingsReview)
    const text = edit(yield* recordedDraft(harness))
    writeFileSync(findingsFileOf(harness), text)
    yield* correctedFrom(harness, findingsFileOf(harness))
    expect(harness.client.launches).toHaveLength(3)
    const bytes = readFileSync(findingsFileOf(harness))
    const briefs = correctionBriefs(harness, review.opId, bytes)
    expect(briefs).toHaveLength(1)
    const [brief = ""] = briefs
    expect(brief).toContain(text.trimEnd())
    return text
  })

const unedited = (harness: Harness) =>
  Effect.gen(function* () {
    const text = yield* launchedFrom((draft) => draft)(harness)
    expect(text).toContain(":F2 (major)\n")
    expect(text).toContain(":F1 (minor)\n")
  })

const oneDeleted = (harness: Harness) =>
  Effect.gen(function* () {
    const text = yield* launchedFrom(withoutF1)(harness)
    expect(text).toContain(":F2 (major)\n")
    expect(text).not.toContain(":F1")
  })

const bodiesEdited = (harness: Harness) =>
  Effect.gen(function* () {
    const text = yield* launchedFrom(editedBodies)(harness)
    expect(text).toContain("File: `greeting.txt` only\n")
    expect(text).toContain("\n# Not a heading\n")
    expect(text).toContain("Keep the test as it is.")
  })

const notesAt =
  (edit: (draft: string) => string, first: boolean) => (harness: Harness) =>
    Effect.gen(function* () {
      const text = yield* launchedFrom(edit)(harness)
      const lines = text.split("\n")
      const headings = lines.filter((line) => line.startsWith("## "))
      expect(headings).toHaveLength(3)
      expect(headings.indexOf("## Owner's notes")).toBe(first ? 0 : 2)
      expect(text).toContain("## Owner's notes\n\nDo not edit docs")
    })

describe("correct takes a findings file in the draft's shape", () => {
  it.effect(
    "the unedited draft",
    () => withHarness({ repository: true }, unedited),
    repositoryHarnessMillis,
  )
  it.effect(
    "the draft with a finding deleted",
    () => withHarness({ repository: true }, oneDeleted),
    repositoryHarnessMillis,
  )
  it.effect(
    "the draft with edited bodies",
    () => withHarness({ repository: true }, bodiesEdited),
    repositoryHarnessMillis,
  )
  it.effect(
    "the draft with the owner's notes first, shown in the brief",
    () => withHarness({ repository: true }, notesAt(notesFirst, true)),
    repositoryHarnessMillis,
  )
  it.effect(
    "the draft with the owner's notes last, shown in the brief",
    () => withHarness({ repository: true }, notesAt(notesLast, false)),
    repositoryHarnessMillis,
  )
})
