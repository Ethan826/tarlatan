// The reviewer's launch environment: `HOME` and `CODEX_HOME` set for the
// reviewer from a parent without them, and the ruling-2 launch. Since
// owner ruling R2, `HOME` is the launch's `<tmp>/home`.
// Split from review-environment.test.ts; its full header is in
// review-environment-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import {
  codexReviewArgv,
  verifiedReviewProfile,
} from "../../src/domain/profiles.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterImplement,
  implementerEdit,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import {
  permissionsIn,
  scratchVariables,
  tmpDirOf,
} from "./review-tmpdir-fixtures.ts"

/**
 * Tarlatan's environment in these tests, with Codex's and the OpenAI client's
 * variables set.
 */
const ownerEnvironment = {
  PATH: "/usr/bin",
  HOME: "/home/owner",
  GIT_DIR: "/elsewhere",
  CODEX_HOME: "/home/owner/.codex",
  CODEX_API_KEY: "codex-key",
  OPENAI_API_KEY: "openai-key",
  OPENAI_BASE_URL: "https://example.invalid",
  LANG: "en_US.UTF-8",
}

/** The harness's context with tarlatan's environment `parent`. */
const withParent = (
  harness: Harness,
  parent: Readonly<Record<string, string>>,
): SessionContext => ({
  ...harness.context,
  capabilities: { ...harness.context.capabilities, parentEnvironment: parent },
})

const launchesControlled = (harness: Harness) =>
  Effect.gen(function* () {
    const context = withParent(harness, ownerEnvironment)
    const paths = codexHomePaths(harness.dir)
    yield* opened(harness)
    harness.client.enqueue(implementerEdit)
    yield* implement(context, { waive: false })
    harness.client.enqueue(codexReviewClean)
    const recorded = yield* review(context, { waive: true, attest: true })
    const [implementLaunch, reviewLaunch] = harness.client.launches
    const tmp = tmpDirOf(reviewLaunch)
    expect(implementLaunch?.env).toEqual(clientEnvironment(ownerEnvironment))
    expect(implementLaunch?.env).toMatchObject({
      HOME: "/home/owner",
      CODEX_HOME: "/home/owner/.codex",
    })
    expect(reviewLaunch?.env).toEqual({
      PATH: "/usr/bin",
      LANG: "en_US.UTF-8",
      HOME: `${tmp}/home`,
      CODEX_HOME: `${harness.dir}/codex-home/codex`,
      ...scratchVariables(tmp),
    })
    expect(reviewLaunch?.env).toEqual({
      PATH: "/usr/bin",
      LANG: "en_US.UTF-8",
      HOME: `${tmp}/home`,
      CODEX_HOME: paths.codexHome,
      ...scratchVariables(tmp),
    })
    const sessionId = yield* sessionIdOf(harness)
    const brief = Option.getOrElse(
      Option.flatMap(Option.fromNullishOr(reviewLaunch), (launch) =>
        Arr.last(launch.argv),
      ),
      () => "",
    )
    const lastMessageFile =
      `${harness.dir}/` + `${sessionId}.${recorded.opId}.last-message.txt`
    expect(reviewLaunch?.argv).toEqual(
      codexReviewArgv({
        brief,
        lastMessageFile,
        model: verifiedReviewProfile.model,
        permissions: permissionsIn(reviewLaunch),
      }),
    )
    expect(Arr.takeRight(reviewLaunch?.argv ?? [], 2)).toEqual(["--", brief])
  })

const defaultParentReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, codexReviewClean)
    const reviewLaunch = harness.client.launches[1]
    const tmp = tmpDirOf(reviewLaunch)
    expect(reviewLaunch?.env).toEqual({
      PATH: "/usr/bin",
      HOME: `${tmp}/home`,
      CODEX_HOME: `${harness.dir}/codex-home/codex`,
      ...scratchVariables(tmp),
    })
  })

describe("the reviewer's controlled environment", () => {
  it.effect(
    "launches the reviewer with ruling 2's argv and its own environment, " +
      "and implement with the client environment",
    () => withHarness({ repository: true }, launchesControlled),
    repositoryHarnessMillis,
  )
  it.effect(
    "sets HOME and CODEX_HOME for the reviewer from a parent without " +
      "CODEX_HOME",
    () => withHarness({ repository: true }, defaultParentReview),
    repositoryHarnessMillis,
  )
})
