// The reviewer's controlled environment (dogfood-9 owner rulings 1 to 5):
// a review launches Codex with ruling 2's argv and an environment that
// drops every CODEX_* and OPENAI_* variable and points HOME and
// CODEX_HOME into the provisioned home, while implement keeps the client
// environment as it was. Before the rules and before anything is staged,
// a configured Codex pin other than the verified one refuses the review;
// once the rules allow it and before admission, a contaminated Codex
// home and a missing or linked reviewer login each refuse it (finding
// F10). Each refusal has its own typed failure, launches nothing and
// appends nothing; implement still launches under the mismatched pin. A
// review the rules refuse never makes the Codex home.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { existsSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import {
  CodexPinUnverified,
  codexReviewArgv,
} from "../../src/domain/profiles.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import { shellWord } from "../../src/format/shell-word.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import { review } from "../../src/program/review.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  afterImplement,
  implementerEdit,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  pins,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import { failsWith, opened, refusedFor } from "./session-steps.ts"

/** A Codex version the review profile was not verified on. */
const otherPin = "codex-cli 0.171.0"

/** Tarlatan's environment in these tests, with Codex's and the OpenAI client's variables set. */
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

/** The harness's context with the configured Codex pin `pin`. */
const withCodexPin = (harness: Harness, pin: string): SessionContext => ({
  ...harness.context,
  settings: {
    ...harness.context.settings,
    pins: { ...pins, [Clients.Codex]: pin },
  },
})

/** The harness's context with tarlatan's environment `parent`. */
const withParent = (
  harness: Harness,
  parent: Readonly<Record<string, string>>,
): SessionContext => ({
  ...harness.context,
  capabilities: { ...harness.context.capabilities, parentEnvironment: parent },
})

/** The failure `effect` stopped with; the test requires that it failed. */
const failureOf = <E>(effect: Effect.Effect<unknown, E>) =>
  Effect.map(Effect.exit(effect), (exit) =>
    Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined,
  )

/**
 * Runs `review --waive --attest` over `context`, the clean review queued,
 * and expects it to append and launch nothing; returns its failure.
 */
const refusedReview = (harness: Harness, context: SessionContext) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    harness.client.enqueue(codexReviewClean)
    const failure = yield* failureOf(
      review(context, { waive: true, attest: true }),
    )
    harness.client.clearQueue()
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.client.launches.length).toBe(launches)
    return failure
  })

/** {@link refusedReview} for a refusal before the rules, which also runs no git. */
const refusedBeforeRules = (harness: Harness, context: SessionContext) =>
  Effect.tap(refusedReview(harness, context), () =>
    Effect.sync(() => {
      expect(harness.gitCalls).toEqual([])
    }),
  )

const pinRefusesReviewOnly = (harness: Harness) =>
  Effect.gen(function* () {
    const context = withCodexPin(harness, otherPin)
    yield* opened(harness)
    harness.client.enqueue(claudeSuccess)
    yield* implement(context, { waive: false })
    expect(harness.client.launches.length).toBe(1)
    const failure = yield* refusedBeforeRules(harness, context)
    expect(Schema.is(CodexPinUnverified)(failure)).toBe(true)
    expect(failure).toMatchObject({
      configured: otherPin,
      verified: "codex-cli 0.170.0",
    })
  })

/** Expects `failure` to be `CodexLoginMissing` naming the harness's login path and the exact login command. */
const expectLoginMissing = (harness: Harness, failure: unknown) => {
  const paths = codexHomePaths(harness.dir)
  expect(Schema.is(CodexLoginMissing)(failure)).toBe(true)
  expect(failure).toMatchObject({
    path: paths.login,
    command: `HOME=${shellWord(paths.home)} CODEX_HOME=${shellWord(paths.codexHome)} codex -c cli_auth_credentials_store=file login`,
  })
}

const missingLoginRefuses = (harness: Harness) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(harness.dir)
    yield* afterImplement(harness)
    rmSync(paths.login, { recursive: false, force: false })
    expectLoginMissing(harness, yield* refusedReview(harness, harness.context))
  })

const linkedLoginRefuses = (harness: Harness) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(harness.dir)
    yield* afterImplement(harness)
    const ownerLogin = `${harness.dir}/owner-auth.json`
    writeFileSync(ownerLogin, "{}\n")
    rmSync(paths.login, { recursive: false, force: false })
    symlinkSync(ownerLogin, paths.login)
    expectLoginMissing(harness, yield* refusedReview(harness, harness.context))
  })

const contaminatedHomeRefuses = (harness: Harness) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(harness.dir)
    yield* afterImplement(harness)
    writeFileSync(`${paths.codexHome}/AGENTS.md`, "Global instructions.\n")
    const failure = yield* refusedReview(harness, harness.context)
    expect(Schema.is(CodexHomeRefused)(failure)).toBe(true)
    expect(failure).toMatchObject({
      path: paths.root,
      reasons: ["holds codex/AGENTS.md, which the reviewer would load"],
    })
  })

const rulesRefusalMakesNoHome = (harness: Harness) =>
  Effect.gen(function* () {
    const paths = codexHomePaths(harness.dir)
    yield* afterImplement(harness)
    rmSync(paths.root, { recursive: true, force: false })
    yield* refusedFor(
      harness,
      review(harness.context, { waive: true, attest: false }),
      ["NotAttested"],
    )
    expect(existsSync(paths.root)).toBe(false)
    expect(harness.client.launches).toHaveLength(1)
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
    expect(implementLaunch?.env).toEqual(clientEnvironment(ownerEnvironment))
    expect(implementLaunch?.env).toMatchObject({
      HOME: "/home/owner",
      CODEX_HOME: "/home/owner/.codex",
    })
    expect(reviewLaunch?.env).toEqual({
      PATH: "/usr/bin",
      LANG: "en_US.UTF-8",
      HOME: `${harness.dir}/codex-home/home`,
      CODEX_HOME: `${harness.dir}/codex-home/codex`,
    })
    expect(reviewLaunch?.env).toEqual({
      PATH: "/usr/bin",
      LANG: "en_US.UTF-8",
      HOME: paths.home,
      CODEX_HOME: paths.codexHome,
    })
    const sessionId = yield* sessionIdOf(harness)
    const brief = Option.getOrElse(
      Option.flatMap(Option.fromNullishOr(reviewLaunch), (launch) =>
        Arr.last(launch.argv),
      ),
      () => "",
    )
    const lastMessageFile = `${harness.dir}/${sessionId}.${recorded.opId}.last-message.txt`
    expect(reviewLaunch?.argv).toEqual(
      codexReviewArgv({ brief, lastMessageFile }),
    )
    expect(Arr.takeRight(reviewLaunch?.argv ?? [], 2)).toEqual(["--", brief])
  })

const defaultParentReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, codexReviewClean)
    const reviewLaunch = harness.client.launches[1]
    expect(reviewLaunch?.env).toEqual({
      PATH: "/usr/bin",
      HOME: `${harness.dir}/codex-home/home`,
      CODEX_HOME: `${harness.dir}/codex-home/codex`,
    })
  })

describe("the reviewer's controlled environment", () => {
  it.effect(
    "refuses review, and only review, when the configured Codex pin is not the verified one",
    () => withHarness({}, pinRefusesReviewOnly),
  )
  it.effect(
    "refuses review with the login command when the reviewer's login is missing",
    () => withHarness({ repository: true }, missingLoginRefuses),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses review when the reviewer's login is a link to the owner's",
    () => withHarness({ repository: true }, linkedLoginRefuses),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses review when the Codex home holds a global AGENTS.md",
    () => withHarness({ repository: true }, contaminatedHomeRefuses),
    repositoryHarnessMillis,
  )
  it.effect(
    "makes no Codex home for a review the rules refuse",
    () => withHarness({ repository: true }, rulesRefusalMakesNoHome),
    repositoryHarnessMillis,
  )
  it.effect(
    "launches the reviewer with ruling 2's argv and its own environment, and implement with the client environment",
    () => withHarness({ repository: true }, launchesControlled),
    repositoryHarnessMillis,
  )
  it.effect(
    "sets HOME and CODEX_HOME for the reviewer from a parent without CODEX_HOME",
    () => withHarness({ repository: true }, defaultParentReview),
    repositoryHarnessMillis,
  )
})

const failsWithLoginMissing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
    harness.client.enqueue(codexReviewClean)
    failsWith(
      yield* Effect.exit(
        review(harness.context, { waive: true, attest: true }),
      ),
      Schema.is(CodexLoginMissing),
    )
  })

/** A refusal is checked with `failsWith` too, the guard the other refusal tests use. */
describe("failsWith over a reviewer refusal", () => {
  it.effect(
    "sees CodexLoginMissing as the failure",
    () => withHarness({ repository: true }, failsWithLoginMissing),
    repositoryHarnessMillis,
  )
})
