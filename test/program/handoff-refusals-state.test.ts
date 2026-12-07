// The handoff commands' refusals (plan "Slice A2", handoff-refusals;
// "Commands and their prerequisites"): each refusal appends nothing.
// Here: a second review, a review after a clean one, a correction before
// a review or a third one, the states after a reject and an unusable
// implementation or review, and a leader that exits while its child
// writes.
// Split from handoff-refusals.test.ts; its full header is in
// handoff-refusals-attest.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CloseKinds } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { keptOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import { closeSession } from "../../src/program/session.ts"
import { claudeCrash } from "../fixtures/clients/claude-crash.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  claudeLingeringChild,
  lingeringFile,
} from "../fixtures/clients/claude-lingering-child.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as malformed from "../fixtures/clients/codex-review-malformed.ts"
import { git } from "../runtime/git-repo.ts"
import {
  attestedClose,
  attestedCorrect,
  attestedReview,
  unattestedReview,
} from "./handoff-commands.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  corrected,
  implemented,
  rejected,
  reviewed,
  stagesNothing,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened, refusedFor } from "./session-steps.ts"

const reviewTwice = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* refusedFor(harness, attestedReview(harness), ["WrongState"])
  })

const reviewAfterClean = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterClean(harness)
    yield* refusedFor(harness, attestedReview(harness), ["NoReviewOwed"])
  })

const correctBeforeReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    writeFileSync(`${harness.dir}/owner-findings.md`, "# Findings\n")
    const early = correct(harness.context, {
      findingsFile: `${harness.dir}/owner-findings.md`,
      waive: false,
      attest: true,
    })
    yield* stagesNothing(harness, early)
    // The snapshot is awaited until taken, so no snapshot rule refuses
    // before it (dogfood-22 owner ruling 6).
    yield* refusedFor(harness, early, ["WrongState"])
  })

const thirdCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* corrected(harness)
    yield* reviewed(harness)
    yield* refusedFor(harness, attestedCorrect(harness), [
      "CorrectionsExhausted",
    ])
    expect(harness.client.launches).toHaveLength(6)
  })

const afterReject = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness, claudeSuccess)
    yield* rejected(harness)
    yield* refusedFor(harness, attestedReview(harness), ["WrongState"])
    yield* refusedFor(harness, rejected(harness), ["WrongState"])
    // The snapshot is awaited until taken, so no snapshot rule refuses
    // before it (dogfood-22 owner ruling 6).
    yield* refusedFor(harness, attestedClose(harness), ["WrongState"])
    yield* refusedFor(
      harness,
      closeSession(harness.context, { how: CloseKinds.Interrupted, note: "" }),
      ["WrongState"],
    )
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(harness.client.launches).toHaveLength(1)
    expect(harness.gitCalls).toEqual([])
  })

const unusableImplement = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implemented(harness, claudeCrash)
    yield* refusedFor(harness, attestedReview(harness), ["WrongState"])
    yield* refusedFor(harness, rejected(harness), ["WrongState"])
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(harness.gitCalls).toEqual([])
  })

const unusableReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, malformed.codexReviewMalformed)
    writeFileSync(`${harness.dir}/owner-findings.md`, "# Findings\n")
    const correction = correct(harness.context, {
      findingsFile: `${harness.dir}/owner-findings.md`,
      waive: false,
      attest: true,
    })
    yield* refusedFor(harness, correction, ["WrongState"])
    yield* refusedFor(harness, attestedClose(harness), ["WrongState"])
    yield* refusedFor(harness, attestedReview(harness), ["WrongState"])
    yield* refusedFor(harness, rejected(harness), ["WrongState"])
    yield* closeSession(harness.context, {
      how: CloseKinds.Abandoned,
      note: "",
    })
    expect(harness.client.launches).toHaveLength(2)
  })

const lingeringChild = (harness: Harness) =>
  Effect.gen(function* () {
    // The child writes only once the gate exists, after the implementation's
    // end is kept (dogfood-22 correction finding 8), so its writes are
    // always an edit after that end and never stop the end being kept.
    const gate = `${harness.dir}/lingering-gate`
    const lingering = claudeLingeringChild(gate)
    yield* opened(harness)
    yield* implemented(harness, lingering.script)
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    const end = yield* keptOf(harness, "end", Option.some(implementation.opId))
    writeFileSync(gate, "")
    yield* stagesNothing(harness, unattestedReview(harness))
    yield* refusedFor(harness, unattestedReview(harness), ["NotAttested"])
    yield* lingering.ended
    expect(
      yield* git(harness.worktree.path, "status", "--porcelain"),
    ).toContain(lingeringFile)
    // What the child wrote after the end was kept is an edit nobody logged:
    // `Drift` from the kept end until the owner logs it (dogfood-22).
    yield* refusedFor(harness, attestedReview(harness), ["Drift"])
    const logged = yield* changed(harness)
    expect(logged.from).toBe(end.tree)
    expect(logged.paths).toEqual([
      { path: lingeringFile, status: PathChangeStatuses.Added },
    ])
    harness.client.enqueue(codexReviewClean)
    yield* attestedReview(harness)
    expect(harness.client.launches).toHaveLength(2)
  })

describe("handoff refusals", () => {
  it.effect(
    "review twice is refused",
    () => withHarness({ repository: true }, reviewTwice),
    repositoryHarnessMillis,
  )
  it.effect(
    "review after a clean review is refused",
    () => withHarness({ repository: true }, reviewAfterClean),
    repositoryHarnessMillis,
  )
  it.effect(
    "correct before a review is refused before any git command",
    () => withHarness({ repository: true }, correctBeforeReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "a third correction is refused",
    () => withHarness({ repository: true }, thirdCorrection),
    repositoryHarnessMillis,
  )
  it.effect("after reject only close --abandoned remains", () =>
    withHarness({}, afterReject),
  )
  it.effect("an unusable implementation allows only close", () =>
    withHarness({}, unusableImplement),
  )
  it.effect(
    "an unusable review allows only close",
    () => withHarness({ repository: true }, unusableReview),
    repositoryHarnessMillis,
  )
  it.effect(
    "a leader that exits while its child writes does not enable review " +
      "without --attest",
    () => withHarness({ repository: true }, lingeringChild),
    repositoryHarnessMillis,
  )
})
