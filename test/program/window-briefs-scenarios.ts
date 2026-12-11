// The sessions of dogfood-37's 0.3.6 baseline (ruling 9): each logs its
// changes only inside the brief's window, so no brief has an earlier
// change. A first review after a logged change, by Claude and by Codex;
// and a correction after a change logged since the review, on a snapshot
// other than the reviewed tree, by Claude and by Codex. Each returns the
// brief the client received and the session's id; `replayLogged` is the
// replay whose log the golden stores. Only harness and source APIs v0.3.6
// already had are used (every import here is a file v0.3.6 has, unchanged
// since), so the scenarios run in a checkout of v0.3.6 through its own
// Program and Format (correction F3).
import { Effect, Option } from "effect"
import { writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  defaultSourcedPolicy,
  noPolicySettings,
  PolicySources,
  plainSettings,
  resolvedPolicy,
} from "../../src/domain/policy-sources.ts"
import { type Role, Roles } from "../../src/domain/roles.ts"
import { Correct } from "../../src/domain/session.ts"
import { correct } from "../../src/program/correct.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import { claudeReviewFinding } from "../fixtures/clients/claude-review.ts"
import * as codexFindings from "../fixtures/clients/codex-review-findings.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import { written } from "./change-real-fixtures.ts"
import { changed } from "./change-steps.ts"
import {
  codexEdit,
  codexOnlyClients,
  withScratch,
} from "./codex-editing-fixtures.ts"
import {
  afterImplement,
  corrected,
  ownerFindings,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import type { Harness, HarnessOptions } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"

/** Claude reviews every round, as configured. */
const claudeReviewing = resolvedPolicy(
  defaultSourcedPolicy,
  { ...noPolicySettings, ...plainSettings(Clients.Claude, Option.none()) },
  PolicySources.Configuration,
)

/** A brief a scenario captured, and its session. */
export interface Captured {
  readonly brief: string
  readonly sessionId: string
}

/** One scenario: its golden key, harness options and steps. */
export interface WindowScenario {
  readonly key: string
  readonly options: Partial<HarnessOptions>
  readonly run: (harness: Harness) => Effect.Effect<Captured, unknown>
}

/** Writes a new file into the worktree and logs it with `tl change`. */
const logWindowChange = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(`${harness.worktree.path}/window.md`, "Logged.\n")
    return changed(harness)
  })

/** The brief of the first attempt in `role` and the session's id. */
const capturedFirst = (harness: Harness, role: Role) =>
  Effect.gen(function* () {
    const intent = yield* launchedAt(harness, role, 0)
    return {
      brief: yield* briefOf(harness, intent),
      sessionId: yield* sessionIdOf(harness),
    }
  })

/** A first review after a change logged since the open. */
const firstReview =
  (script: Parameters<typeof reviewed>[1]) => (harness: Harness) =>
    Effect.gen(function* () {
      yield* afterImplement(harness)
      yield* logWindowChange(harness)
      yield* reviewed(harness, script)
      return yield* capturedFirst(harness, Roles.Reviewer)
    })

/** Claude's correction after a change logged since the review. */
const claudeCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness)
    yield* logWindowChange(harness)
    yield* corrected(harness)
    return yield* capturedFirst(harness, Roles.Corrector)
  })

/** Codex's correction after a change logged since the review. */
const codexCorrection = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    harness.client.enqueue(codexEdit)
    yield* implement(context, { waive: true })
    harness.client.enqueue(codexFindings.codexReviewFindings)
    yield* review(context, { waive: true, attest: true })
    yield* logWindowChange(harness)
    const findingsFile = yield* ownerFindings(harness)
    harness.client.enqueue(codexEdit)
    yield* correct(context, {
      findingsFile,
      waive: true,
      attest: true,
      command: new Correct(),
    })
    return yield* capturedFirst(harness, Roles.Corrector)
  })

/**
 * The replay of the "Unchanged" row (correction F4): the owner logs a
 * change writing `AGENTS.md` and `docs/progress.md` before review 1, the
 * review finds two findings, a change logged since it writes `window.md`
 * on a snapshot other than the reviewed tree, and Claude corrects. Returns
 * the session's id.
 */
export const replayLogged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    written(harness, "AGENTS.md", "# Agents\n\nThe rule paragraph.\n")
    written(
      harness,
      "docs/progress.md",
      "# Progress\n\n- [x] 1. The greeting\n",
    )
    yield* changed(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    written(harness, "window.md", "window.md\n")
    yield* changed(harness)
    yield* corrected(harness)
    return yield* sessionIdOf(harness)
  })

/** The four scenarios of the baseline, by golden key. */
export const windowScenarios: ReadonlyArray<WindowScenario> = [
  {
    key: "claude-reviewBrief",
    options: { repository: true, clients: claudeReviewing },
    run: firstReview(claudeReviewFinding),
  },
  {
    key: "codex-reviewBrief",
    options: { repository: true },
    run: firstReview(codexFindings.codexReviewFindings),
  },
  {
    key: "claude-correctBrief",
    options: { repository: true },
    run: claudeCorrection,
  },
  {
    key: "codex-correctBrief",
    options: { repository: true, clients: codexOnlyClients },
    run: codexCorrection,
  },
]
