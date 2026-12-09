// `review` and `correct` with test commands: the review brief, a configuration
// that lost its commands after the attempt, and one that gained them.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { reviewerEnvironment } from "../../src/features/client-environment.ts"
import { testClaimsUnverified } from "../../src/format/test-brief.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import type { ClientLaunch } from "../../src/runtime/client-launch.ts"
import {
  afterImplement,
  correctedFrom,
  implementerEdit,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { testStateDir, withTestCommands } from "./test-launch-fixtures.ts"
import { scratchVariables, tmpDirOf } from "./review-tmpdir-fixtures.ts"

/** Whether a launch was the reviewer's. */
const isReview = (launch: ClientLaunch) => launch.argv[0] === Clients.Codex

/**
 * Copies the session's findings draft in the test-commands state directory to
 * an owner's findings file.
 */
const ownerFindingsIn = (harness: Harness) =>
  Effect.gen(function* () {
    const sessionId = yield* sessionIdOf(harness)
    const path = `${harness.dir}/owner-findings.md`
    writeFileSync(
      path,
      readFileSync(
        `${testStateDir(harness)}/${sessionId}.findings-draft.md`,
        "utf8",
      ),
    )
    return path
  })

const reviewAndCorrect = (harness: Harness) =>
  Effect.gen(function* () {
    const tested = withTestCommands(harness, {
      environment: { BASH_MAX_TIMEOUT_MS: "5000" },
    })
    yield* opened(tested)
    tested.client.enqueue(implementerEdit)
    yield* implement(tested.context, { waive: false })
    yield* reviewed(tested)
    const reviewLaunch = Option.getOrUndefined(
      Arr.findLast(harness.client.launches, isReview),
    )
    expect(reviewLaunch?.argv.at(-1)).toContain(testClaimsUnverified)
    const homes = codexHomePaths(testStateDir(harness))
    const tmp = tmpDirOf(reviewLaunch)
    expect(reviewLaunch?.env).toEqual({
      ...reviewerEnvironment(
        tested.context.capabilities.parentEnvironment,
        homes,
      ),
      ...scratchVariables(tmp),
      HOME: `${tmp}/home`,
    })
    expect(reviewLaunch?.env.BASH_DEFAULT_TIMEOUT_MS).toBeUndefined()
    const findings = yield* ownerFindingsIn(tested)
    yield* correctedFrom(tested, findings)
    const correctLaunch = Option.getOrUndefined(
      Arr.last(harness.client.launches),
    )
    expect(correctLaunch?.argv[0]).toBe(Clients.Claude)
    expect(correctLaunch?.env.BASH_DEFAULT_TIMEOUT_MS).toBe("600000")
    expect(Object.keys(correctLaunch?.env ?? {})).not.toContain(
      "BASH_MAX_TIMEOUT_MS",
    )
  })

/**
 * The owner removes `testCommands` after an attempt that had them: the
 * review brief still carries the sentence, since it follows the reviewed
 * attempt's kept launch file, not the current configuration (ruling 10;
 * review finding F9).
 */
const sentenceAfterRemoval = (harness: Harness) =>
  Effect.gen(function* () {
    const tested = withTestCommands(harness)
    yield* opened(tested)
    tested.client.enqueue(implementerEdit)
    yield* implement(tested.context, { waive: false })
    const removed = withTestCommands(harness, { commands: [] })
    expect(removed.context.settings.testCommands).toEqual([])
    yield* reviewed(removed)
    const reviewLaunch = Option.getOrUndefined(
      Arr.findLast(harness.client.launches, isReview),
    )
    expect(reviewLaunch?.argv.at(-1)).toContain(testClaimsUnverified)
  })

const noSentenceAfterward = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(withTestCommands(harness, { stateDir: harness.dir }))
    const reviewLaunch = Option.getOrUndefined(
      Arr.findLast(harness.client.launches, isReview),
    )
    expect(reviewLaunch?.argv.at(-1)).toContain(
      "## Handoff from the previous step",
    )
    expect(reviewLaunch?.argv.at(-1)).not.toContain(testClaimsUnverified)
  })

describe(
  "review and correct with test commands " +
    "(rulings 6 and 10; owner's check)",
  () => {
    it.effect(
      "the review brief's sentence follows the reviewed attempt's kept " +
        "launch file, the review's environment is unchanged, and correct " +
        "raises the Bash timeout",
      () => withHarness({ repository: true }, reviewAndCorrect),
      repositoryHarnessMillis,
    )
    it.effect(
      "a configuration that lost its test commands after the attempt still " +
        "gives the sentence",
      () => withHarness({ repository: true }, sentenceAfterRemoval),
      repositoryHarnessMillis,
    )
    it.effect(
      "a configuration that gained test commands after the attempt gives " +
        "no sentence",
      () => withHarness({ repository: true }, noSentenceAfterward),
      repositoryHarnessMillis,
    )
  },
)
