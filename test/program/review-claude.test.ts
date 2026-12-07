// The Claude reviewer through Program (dogfood-23 owner rulings 8, 10 and
// 16), with the fake client the implement tests use: a findings block
// gives `ChangesRequested`, `FindingsRecorded` and the draft; an empty list
// gives `Success`; no block, a malformed block and a stream with no result
// give `Unclassified` and no `FindingsRecorded`. The launch takes Claude's
// review argv naming `<stateDir>/claude-review-settings.json`, which holds
// the review settings, and the editing roles' environment; the Codex home is
// never prepared; the cost comes from the stream; no rollout is recorded;
// the intent and its grant are Claude's.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Result, Schema } from "effect"
import { readFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  ClaudeCost,
  FindingsRecorded,
  HoldCreated,
  Intended,
  Waived,
  ReviewRolloutMissing,
  ReviewRolloutRecorded,
  SessionOpened,
  StepCostRecorded,
} from "../../src/domain/events.ts"
import {
  ChangesRequested,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"
import { claudeReviewArgv } from "../../src/domain/profiles.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import * as reviewSettings from "../../src/format/claude-review-settings.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import type { ReadClientVersion } from "../../src/runtime/client-version.ts"
import {
  claudeReviewClean,
  claudeReviewFinding,
  claudeReviewMalformed,
  claudeReviewNoBlock,
  claudeReviewNoResult,
} from "../fixtures/clients/claude-review.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { afterImplement, draftPathOf, eventsWhere } from "./handoff-steps.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { refusedFor } from "./session-steps.ts"

/** The harness's context with the Codex home's preparation counted. */
const countingHome = (harness: Harness, calls: Array<number>) => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    prepareCodexHome: Effect.sync(() => {
      calls.push(1)
    }),
  },
})

/** A Claude review over `context`, `script` playing the reviewer. */
const claudeReviewed = (
  harness: Harness,
  context: SessionContext,
  script: ClientScript,
) =>
  Effect.suspend(() => {
    harness.client.enqueue(script)
    return review(context, { waive: true, attest: true, command: claudeWhole })
  })

const asksForChanges = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const homeCalls: Array<number> = []
    const context = countingHome(harness, homeCalls)
    const script = claudeReviewFinding
    const recorded = yield* claudeReviewed(harness, context, script)
    expect(recorded.outcome).toEqual(new ChangesRequested())
    const findings = yield* eventsWhere(harness, Schema.is(FindingsRecorded))
    expect(Arr.map(findings, (found) => found.reviewOpId)).toEqual([
      recorded.opId,
    ])
    expect(readFileSync(yield* draftPathOf(harness), "utf8")).toContain("F1")
    const costs = yield* eventsWhere(harness, Schema.is(StepCostRecorded))
    const cost = Arr.findFirst(costs, (c) => c.opId === recorded.opId)
    expect(Option.map(cost, (c) => c.client)).toEqual(
      Option.some(Clients.Claude),
    )
    expect(Option.exists(cost, (c) => Schema.is(ClaudeCost)(c.reported))).toBe(
      true,
    )
    const rollouts = yield* eventsWhere(
      harness,
      Schema.is(Schema.Union([ReviewRolloutRecorded, ReviewRolloutMissing])),
    )
    expect(rollouts).toEqual([])
    expect(homeCalls).toEqual([])
  })

const launchesClaude = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const script = claudeReviewClean
    const recorded = yield* reviewedWith(harness, claudeWhole, script)
    expect(recorded.outcome).toEqual(new Success())
    const launch = harness.client.launches[1]
    const brief = Option.getOrElse(Arr.get(launch?.argv ?? [], 2), () => "")
    const settingsFile = `${harness.dir}/claude-review-settings.json`
    expect(launch?.argv).toEqual(claudeReviewArgv({ brief, settingsFile }))
    expect(launch?.env).toEqual(
      clientEnvironment(harness.context.capabilities.parentEnvironment),
    )
    const opened = yield* eventsWhere(harness, Schema.is(SessionOpened))
    const identity = yield* Effect.fromOption(
      Option.map(Arr.head(opened), (session) => session.worktree),
    )
    const rendered = reviewSettings.claudeReviewSettings(identity)
    expect(readFileSync(settingsFile, "utf8")).toBe(
      Result.getOrElse(rendered, () => ""),
    )
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.client)).toEqual([
      Clients.Claude,
      Clients.Claude,
    ])
    const holdsAndWaivers = yield* eventsWhere(
      harness,
      Schema.is(Schema.Union([HoldCreated, Waived])),
    )
    expect(holdsAndWaivers).toEqual([])
    expect(brief).toContain("## Searching")
  })

/** The harness's context with Claude's installed version off its pin. */
const claudeOffPin = (harness: Harness): SessionContext => {
  const { readClientVersion } = harness.context.capabilities
  const offPin: ReadClientVersion = (client) =>
    client === Clients.Claude
      ? Effect.succeed({
          exitCode: 0,
          stdout: "0.0.0 (Claude Code)\n",
          stderr: "",
        })
      : readClientVersion(client)
  return {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      readClientVersion: offPin,
    },
  }
}

const claudePinMismatch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const context = claudeOffPin(harness)
    const claudeReview = review(context, {
      waive: true,
      attest: true,
      command: claudeWhole,
    })
    yield* refusedFor(harness, claudeReview, ["PinMismatch"])
    expect(harness.client.launches).toHaveLength(1)
  })

/** `steps` over a harness on a real repository. */
const withRepository = (
  steps: (harness: Harness) => Effect.Effect<void, unknown>,
) => withHarness({ repository: true }, steps)

/** A Claude review ending with `script` is unclassified and records none. */
const unclassifiedWith = (script: ClientScript) => (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const recorded = yield* reviewedWith(harness, claudeWhole, script)
    expect(recorded.outcome).toEqual(new Unclassified())
    expect(yield* eventsWhere(harness, Schema.is(FindingsRecorded))).toEqual([])
  })

describe("the Claude reviewer through Program", () => {
  it.effect(
    "records a findings block as ChangesRequested with its findings, its " +
      "draft and its stream cost, no rollout and no Codex home",
    () => withHarness({ repository: true }, asksForChanges),
    repositoryHarnessMillis,
  )
  it.effect(
    "launches Claude's review argv with the published review settings and " +
      "the editing environment, an empty list a Success",
    () => withHarness({ repository: true }, launchesClaude),
    repositoryHarnessMillis,
  )
  it.effect(
    "reads a final message with no findings block as Unclassified",
    () => withRepository(unclassifiedWith(claudeReviewNoBlock)),
    repositoryHarnessMillis,
  )
  it.effect(
    "reads a malformed findings block as Unclassified",
    () => withRepository(unclassifiedWith(claudeReviewMalformed)),
    repositoryHarnessMillis,
  )
  it.effect(
    "reads a stream that exits 0 with no result as Unclassified",
    () => withRepository(unclassifiedWith(claudeReviewNoResult)),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses a Claude review with PinMismatch when Claude is off its pin",
    () => withRepository(claudePinMismatch),
    repositoryHarnessMillis,
  )
})
