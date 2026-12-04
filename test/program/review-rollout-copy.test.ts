// A review publishes the rollout of its thread and takes no rollout of a thread
// that exists only in the owner's home.
// Split from review-rollout.test.ts; its full header is in
// review-rollout-record.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { chmodSync, lstatSync, mkdirSync, readFileSync } from "node:fs"
import { ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { codexThreadId } from "../fixtures/clients/codex-events.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import * as findings from "../fixtures/clients/codex-review-findings.ts"
import {
  type ClientScript,
  rolloutText,
  writeRollout,
} from "../fixtures/clients/fake-client.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { missingReason, rolloutEvent } from "./review-rollout-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The permission bits of a file's mode. */
const permissionBits = 0o777

/**
 * A state directory any local user may list and enter, which production
 * accepts.
 */
const openStateDirectory = 0o755

/** Read and write for the owner only. */
const ownerOnly = 0o600

/**
 * Review D9-REVIEW-11: with the state directory at 0755, the rollout's
 * copy is still 0600, so it shows no other local user the transcript
 * that the 0700 home protects.
 */
const rolloutCopyPrivate = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    chmodSync(harness.dir, openStateDirectory)
    const recorded = yield* reviewed(harness, findings.codexReviewFindings)
    const event = yield* rolloutEvent(harness)
    expect(Schema.is(ReviewRolloutRecorded)(event)).toBe(true)
    const sessionId = yield* sessionIdOf(harness)
    const rolloutPath =
      `${harness.dir}/` + `${sessionId}.${recorded.opId}.rollout.jsonl`
    expect(lstatSync(rolloutPath).mode & permissionBits).toBe(ownerOnly)
  })

/** A clean review that writes no rollout of its own. */
const noOwnRollout: ClientScript = { ...codexReviewClean, rollouts: [] }

/**
 * The harness's context with tarlatan's environment naming the owner's
 * home `ownerHome` as `HOME` and its `.codex` as `CODEX_HOME`, as the
 * owner's shell would.
 */
const withOwnerHome = (
  harness: Harness,
  ownerHome: string,
): SessionContext => ({
  ...harness.context,
  capabilities: {
    ...harness.context.capabilities,
    parentEnvironment: {
      PATH: "/usr/bin",
      HOME: ownerHome,
      CODEX_HOME: `${ownerHome}/.codex`,
    },
  },
})

const ownerRolloutIgnored = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const ownerHome = `${harness.dir}/owner-home`
    mkdirSync(ownerHome)
    mkdirSync(`${ownerHome}/.codex`)
    const ownerRollout = writeRollout(`${ownerHome}/.codex`, codexThreadId)
    harness.client.enqueue(noOwnRollout)
    const recorded = yield* review(withOwnerHome(harness, ownerHome), {
      waive: true,
      attest: true,
    })
    expect(recorded.outcome).toEqual(new Success())
    expect(yield* missingReason(harness)).toBe(
      `no rollout-*-${codexThreadId}.jsonl is under the reviewer's ` +
        `sessions directory`,
    )
    expect(harness.walkedRoots()).toEqual([
      codexHomePaths(harness.dir).sessions,
    ])
    expect(readFileSync(ownerRollout, "utf8")).toBe(rolloutText(codexThreadId))
  })

describe("a review's rollout record", () => {
  it.effect(
    "publishes the rollout's copy at 0600 in a state directory at 0755",
    () => withHarness({ repository: true }, rolloutCopyPrivate),
    repositoryHarnessMillis,
  )
  it.effect(
    "does not take a rollout of the thread that is only in the owner's ~/" +
      ".codex",
    () => withHarness({ repository: true }, ownerRolloutIgnored),
    repositoryHarnessMillis,
  )
})
