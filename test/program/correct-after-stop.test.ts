// Dogfood-34 rulings 1, 2, 5, 6 and 8 (task review F1, F2, F5), through
// Program over a real repository: after a review its reviewer stopped with
// two findings, `correct --findings <kept file> --waive --attest` runs.
// Batch I is the usual one; its `ReviewChecked` and `HandoffApproved` name
// the stopped review's op and the approval holds the file's SHA-256; the
// captured brief holds the stopped-review paragraph. A correction from an
// edited copy, with the kept file removed, publishes the copy's bytes under
// their hash. The stopped review's tree, which differs from the earlier
// usable review's, is the one admitted. The stopped review's handoff is
// read once, through `readIfPresent`, for its integrity and its fact alike
// (F1 of review mxgu14uj-is0agc). After a review that asked for changes
// the review's handoff is read once, through `read`, for its integrity
// alone, never through `readIfPresent` for the fact (F2 of review
// mxgw1knp-etwsmu: the method is asserted, since a fact read that replaced
// the integrity read would keep the count), and the brief has no
// paragraph.
// Counterexamples: admission keyed on the kept file's presence; batch I
// naming another review; the kept file passed on by itself; the fact read
// for every state; the handoff read twice; the paragraph after a usable
// review.
//
// New behavior: at the base (v0.3.3) each stopped case is refused with
// `WrongState`; the changes-requested case is a regression guard that
// passes there.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { MaxTurns, Unclassified } from "../../src/domain/outcomes.ts"
import { stoppedReviewParagraph } from "../../src/format/brief-stopped.ts"
import { findingsCopyPath } from "../../src/program/findings-file.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import {
  afterFindings,
  corrected,
  ownerFindings,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  claudeAtMaxTurns,
  claudeStopped,
  correctionBriefs,
  handoffPathOf,
  keptPathOf,
  stopReason,
  tracedCorrection,
  twoFindings,
} from "./stop-correction-fixtures.ts"

/** The entries of `reads`, each `<method> <path>`, that read `handoff`. */
const handoffReads = (reads: ReadonlyArray<string>, handoff: string) =>
  reads.filter((read) => read.endsWith(` ${handoff}`))

/** The kept file with its second finding deleted, as the owner edits it. */
const editedFrom = (kept: string) => kept.slice(0, kept.indexOf("\n## ", 12))

const claudeMaxTurnsAdmitted = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* claudeStopped(harness, claudeAtMaxTurns(twoFindings))
    expect(stopped.outcome).toEqual(new MaxTurns())
    const kept = yield* keptPathOf(harness, stopped.opId)
    const reads: Array<string> = []
    yield* tracedCorrection(harness, kept, reads)
    const handoff = yield* handoffPathOf(harness, stopped.opId)
    expect(handoffReads(reads, handoff)).toEqual([`readIfPresent ${handoff}`])
    const briefs = correctionBriefs(harness, stopped.opId, readFileSync(kept))
    expect(briefs).toHaveLength(1)
    const [brief = ""] = briefs
    expect(brief.split(stoppedReviewParagraph(stopReason))).toHaveLength(2)
  })

const editedCopyAdmitted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness, undefined, { waive: true })
    const stopped = yield* reviewed(harness, codexReview(twoFindings))
    expect(stopped.outcome).toEqual(new Unclassified())
    const kept = yield* keptPathOf(harness, stopped.opId)
    const edited = editedFrom(readFileSync(kept, "utf8"))
    expect(edited).toContain(":F1 (major)")
    expect(edited).not.toContain(":F2")
    const copy = `${harness.dir}/edited findings.md`
    writeFileSync(copy, edited)
    unlinkSync(kept)
    yield* tracedCorrection(harness, copy, [])
    const bytes = readFileSync(copy)
    correctionBriefs(harness, stopped.opId, bytes)
    const published = findingsCopyPath(
      harness.context.settings.stateDir,
      yield* sessionIdOf(harness),
      stopped.opId,
      sha256Of(bytes),
    )
    expect(readFileSync(published, "utf8")).toBe(edited)
  })

const changesRequestedUnread = (harness: Harness) =>
  Effect.gen(function* () {
    const review = yield* afterFindings(harness)
    const file = yield* ownerFindings(harness)
    const reads: Array<string> = []
    yield* tracedCorrection(harness, file, reads)
    const handoff = yield* handoffPathOf(harness, review.opId)
    expect(handoffReads(reads, handoff)).toEqual([`read ${handoff}`])
    const briefs = correctionBriefs(harness, review.opId, readFileSync(file))
    expect(briefs.join("\n")).not.toContain(
      "The review stopped before it finished verifying.",
    )
  })

describe("correct after a stopped review (dogfood-34)", () => {
  it.effect(
    "is admitted after a Claude review at max turns, with the paragraph",
    () => withHarness({ repository: true }, claudeMaxTurnsAdmitted),
    repositoryHarnessMillis,
  )
  it.effect(
    "takes an edited copy, the kept file removed, on the stopped tree",
    () => withHarness({ repository: true }, editedCopyAdmitted),
    repositoryHarnessMillis,
  )
  it.effect(
    "reads no review handoff for the fact after a request for changes",
    () => withHarness({ repository: true }, changesRequestedUnread),
    repositoryHarnessMillis,
  )
})
