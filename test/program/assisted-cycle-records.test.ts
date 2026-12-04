// In one assisted cycle (plan "Slice A2", assisted-cycle) the review
// snapshots the implementer's and the corrector's trees; each handoff records
// its role, attestation and findings hash; the owner's findings file is the
// first review's draft, and the second review drafts an empty list.
// Split from assisted-cycle.test.ts; its full header is in
// assisted-cycle-batches.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { readFileSync } from "node:fs"
import {
  HandoffApproved,
  Intended,
  SnapshotTaken,
} from "../../src/domain/events.ts"
import type { Findings } from "../../src/domain/findings.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Attestations } from "../../src/domain/session.ts"
import {
  decodeFindingsBlock,
  renderFindingsDraft,
} from "../../src/format/findings.ts"
import { sha256Of } from "../../src/runtime/state-file-publish.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import { git } from "../runtime/git-repo.ts"
import { draftPathOf, eventsWhere, findingsFileOf } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { text, cycle } from "./assisted-cycle-fixtures.ts"

const snapshotTrees = (harness: Harness) =>
  Effect.gen(function* () {
    yield* cycle(harness)
    const [firstTaken, secondTaken] = yield* eventsWhere(
      harness,
      Schema.is(SnapshotTaken),
    )
    const greetingIn = (tree: string) =>
      git(harness.worktree.path, "cat-file", "blob", `${tree}:greeting.txt`)
    expect(yield* greetingIn(firstTaken?.tree ?? "missing")).toBe(
      "Hello, world.",
    )
    expect(yield* greetingIn(secondTaken?.tree ?? "missing")).toBe(
      "Hello, Ada.",
    )
  })

const handoffRecords = (harness: Harness) =>
  Effect.gen(function* () {
    yield* cycle(harness)
    const approvals = yield* eventsWhere(harness, Schema.is(HandoffApproved))
    expect(approvals.map((approval) => approval.toRole)).toEqual([
      Roles.Reviewer,
      Roles.Corrector,
      Roles.Reviewer,
    ])
    expect(approvals.map((approval) => approval.attests)).toEqual([
      Attestations.QuiescenceAndInspection,
      Attestations.QuiescenceAndInspection,
      Attestations.QuiescenceAndInspection,
    ])
    const findingsBytes = readFileSync(findingsFileOf(harness))
    expect(approvals.map((approval) => approval.findingsSha256)).toEqual([
      Option.none(),
      Option.some(sha256Of(findingsBytes)),
      Option.none(),
    ])
    const decoded = decodeFindingsBlock(codexFindings.findingsReviewMessage)
    const reviews = Arr.filter(
      yield* eventsWhere(harness, Schema.is(Intended)),
      (intent) => intent.step.role === Roles.Reviewer,
    )
    expect(Arr.length(reviews)).toBe(2)
    const firstReview = yield* Effect.fromOption(Arr.get(reviews, 0))
    const secondReview = yield* Effect.fromOption(Arr.get(reviews, 1))
    const draftOf = (reviewOpId: OpId) => (findings: Findings) =>
      renderFindingsDraft(reviewOpId, findings)
    expect(Result.map(decoded, draftOf(firstReview.opId))).toEqual(
      Result.succeed(text(findingsFileOf(harness))),
    )
    expect(text(yield* draftPathOf(harness))).toBe(
      renderFindingsDraft(secondReview.opId, []),
    )
  })

// Owner ruling (2026-11-20, R06 follow-up): each cycle test runs a whole
// cycle on a real repository, so it gets a named, provisional budget, the
// value of `endToEndMillis` (production-harness-clients.ts). The focused
// review saw the first test take 5,053 ms under Vitest's 5,000 ms default
// while docs and check ran beside the suite. Investigate if a run comes close
// to this limit. Since dogfood-6e (owner ruling of 2026-11-27) that
// budget is the repository harness's `repositoryHarnessMillis`, the same
// 60,000 ms, which every test over a real repository harness uses.
describe("the assisted cycle with fake clients over a real repository", () => {
  it.effect(
    "reviews the snapshot trees of the implementer's and the corrector's edits",
    () => withHarness({ repository: true }, snapshotTrees),
    repositoryHarnessMillis,
  )
  it.effect(
    "records each handoff's role, attestation and findings hash, and " +
      "drafts the findings",
    () => withHarness({ repository: true }, handoffRecords),
    repositoryHarnessMillis,
  )
})
