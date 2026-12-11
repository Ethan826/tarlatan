// Dogfood-37 rulings 1, 2, 4 and 5 through Program, the Waxwing replay
// (ruling 8): a synthetic session in a new temporary repository through
// the session harness, with scripted clients. The owner logs one change
// writing `AGENTS.md` and `docs/progress.md` before review 1. Correction
// 1's brief (Claude), review 2's (Claude, `since-last`) and, under a Codex
// policy, a Codex `whole` review's and a Codex correction's each list it
// once, in the new section, both paths "has". Once the corrector edits
// `docs/progress.md`, the next review's brief says `AGENTS.md` has and
// `docs/progress.md` differs. A correction after an admissible stopped
// review lists it too. Counterexamples: a brief without the change; "has"
// after the path changed; a client or scope without the section. New
// behavior; needs no base stub (at the base each brief lacks the section,
// so the tests fail there as written).
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { defaultSourcedPolicy } from "../../src/domain/policy-sources.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Correct } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { claudeReviewFinding } from "../fixtures/clients/claude-review.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import {
  codexEdit,
  codexOnlyClients,
  withScratch,
} from "./codex-editing-fixtures.ts"
import {
  briefAt,
  earlierHeading,
  listedOnce,
  listsEarlier,
  loggedEarlier,
  progressEdit,
  reviewedAsScheduled,
  reviewWindowHeading,
  sectionOf,
} from "./earlier-changes-steps.ts"
import {
  afterImplement,
  corrected,
  correctorEdit,
  ownerFindings,
  reviewed,
} from "./handoff-steps.ts"
import { launchedAs } from "./schedule-steps.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import {
  keptPathOf,
  tracedCorrection,
  twoFindings as stoppedFindings,
} from "./stop-correction-fixtures.ts"

/** Both paths of the change, the tree having what it wrote at each. */
const bothHave = [
  ["AGENTS.md", true],
  ["docs/progress.md", true],
] as const

/**
 * `--waive` on the replay's Claude corrections: the harness's pacing holds
 * a Claude launch after the session's earlier ones (R2's `QuotaHeld`), and
 * a waiver is consulted only when a hold is in place.
 */
const heldWaived = { waive: true } as const

const claudeReplay = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const change = yield* loggedEarlier(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    const first = yield* briefAt(harness, Roles.Reviewer, 0)
    expect(sectionOf(first, reviewWindowHeading)).toContain(change.opId)
    expect(first).not.toContain(earlierHeading)
    yield* corrected(harness, correctorEdit, heldWaived)
    const correction = yield* briefAt(harness, Roles.Corrector, 0)
    expect(listsEarlier(correction, change, bothHave)).toEqual(listedOnce)
    const second = yield* reviewed(harness, claudeReviewFinding)
    expect(yield* launchedAs(harness, second.opId)).toMatchObject({
      client: Option.some(Clients.Claude),
      scope: Option.some(ReviewScopes.SinceLast),
    })
    const secondBrief = yield* briefAt(harness, Roles.Reviewer, 1)
    expect(listsEarlier(secondBrief, change, bothHave)).toEqual(listedOnce)
    yield* corrected(harness, progressEdit, heldWaived)
    yield* reviewedAsScheduled(harness)
    const third = yield* briefAt(harness, Roles.Reviewer, 2)
    expect(
      listsEarlier(third, change, [
        ["AGENTS.md", true],
        ["docs/progress.md", false],
      ]),
    ).toEqual(listedOnce)
  })

const codexReplay = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    harness.client.enqueue(codexEdit)
    yield* implement(context, { waive: true })
    const change = yield* loggedEarlier(harness)
    harness.client.enqueue(codexFindings.codexReviewFindings)
    yield* review(context, { waive: true, attest: true })
    const findingsFile = yield* ownerFindings(harness)
    harness.client.enqueue(codexEdit)
    yield* correct(context, {
      findingsFile,
      waive: true,
      attest: true,
      command: new Correct(),
    })
    const correction = yield* briefAt(harness, Roles.Corrector, 0)
    expect(listsEarlier(correction, change, bothHave)).toEqual(listedOnce)
    harness.client.enqueue(codexReviewClean)
    const whole = yield* review(context, { waive: true, attest: true })
    expect(yield* launchedAs(harness, whole.opId)).toMatchObject({
      client: Option.some(Clients.Codex),
      scope: Option.some(ReviewScopes.Whole),
    })
    const wholeBrief = yield* briefAt(harness, Roles.Reviewer, 1)
    expect(listsEarlier(wholeBrief, change, bothHave)).toEqual(listedOnce)
  })

const afterStoppedReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const change = yield* loggedEarlier(harness)
    const stopped = yield* reviewed(harness, codexReview(stoppedFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    yield* tracedCorrection(harness, kept, [])
    const correction = yield* briefAt(harness, Roles.Corrector, 0)
    expect(listsEarlier(correction, change, bothHave)).toEqual(listedOnce)
  })

describe("earlier logged changes in every later brief (dogfood-37)", () => {
  it.effect(
    "the replay: Claude's correction and reviews list it, then differ",
    () =>
      withHarness(
        { repository: true, clients: defaultSourcedPolicy },
        claudeReplay,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "a Codex correction and a Codex whole review list it",
    () =>
      withHarness({ repository: true, clients: codexOnlyClients }, codexReplay),
    repositoryHarnessMillis,
  )
  it.effect(
    "a correction after an admissible stopped review lists it",
    () => withHarness({ repository: true }, afterStoppedReview),
    repositoryHarnessMillis,
  )
})
