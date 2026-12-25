// A launch without test commands creates and looks up nothing new, and gives
// the same brief, profile and environment as v0.2.1.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Result, Schema } from "effect"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { SnapshotTaken } from "../../src/domain/events.ts"
import { claudeEditingArgv } from "../../src/domain/profiles.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import { claudeEditingSettings } from "../../src/format/claude-settings.ts"
import { implement } from "../../src/program/implement.ts"
import {
  afterFindings,
  correctedFrom,
  eventsWhere,
  ownerFindings,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"
import { neverCalled } from "./test-launch-fixtures.ts"
import { withIncompleteWork } from "../format/work-incomplete-brief.ts"
import { withRunFromRoot } from "../format/run-from-root-brief.ts"
import {
  v021ClientEnvironment,
  v021EditingArgvWithModel,
  v021ImplementBrief,
  v021Settings,
} from "./v021-launch-goldens.ts"

/**
 * The harness with a version read that dies if called: a launch without test
 * commands looks up no Node.
 */
const withoutNode = (harness: Harness): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    capabilities: {
      ...harness.context.capabilities,
      readNodeVersion: neverCalled,
    },
  },
})

/**
 * Requires that no launcher, launch file or test-commands home was made, and
 * that the settings file is v0.2.1's bytes.
 */
const nothingNewAndV021Settings = (harness: Harness) => {
  expect(existsSync(`${harness.dir}/tl-test.sh`)).toBe(false)
  expect(existsSync(`${harness.dir}/tl-test.json`)).toBe(false)
  expect(existsSync(`${harness.dir}/home`)).toBe(false)
  expect(
    readdirSync(harness.dir).filter((name) => name.endsWith(".tl-test.json")),
  ).toEqual([])
  const identity = {
    path: harness.worktree.path,
    gitDir: harness.worktree.gitDir,
    commonDir: harness.worktree.commonDir,
  }
  expect(readFileSync(`${harness.dir}/claude-settings.json`, "utf8")).toBe(
    v021Settings(identity),
  )
}

/**
 * `implement` without test commands against v0.2.1's settings bytes,
 * argv, brief and environment written out by hand (correction 2, F6),
 * the brief with dogfood-18's "Denials" section added (its ruling 6), in
 * dogfood-52's text (its ruling 3), and against today's renderers, which
 * must agree.
 */
const unchangedWithout = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(withoutNode(harness).context, { waive: false })
    nothingNewAndV021Settings(harness)
    const identity = {
      path: harness.worktree.path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    }
    expect(
      Result.succeed(
        readFileSync(`${harness.dir}/claude-settings.json`, "utf8"),
      ),
    ).toEqual(claudeEditingSettings(identity, []))
    const [launch] = harness.client.launches
    const settingsFile = `${harness.dir}/claude-settings.json`
    expect(launch?.argv).toEqual(
      v021EditingArgvWithModel(
        withRunFromRoot(withIncompleteWork(v021ImplementBrief)),
        settingsFile,
      ),
    )
    expect(launch?.env).toEqual(v021ClientEnvironment)
    const brief = implementBrief({
      task: "Add a greeting.\n",
      rulings: [],
      checkCommands: [],
    })
    expect(launch?.argv).toEqual(claudeEditingArgv({ brief, settingsFile }))
    expect(launch?.env).toEqual(
      clientEnvironment(harness.context.capabilities.parentEnvironment),
    )
    expect(harness.warned).toEqual([])
  })

/**
 * `correct` without test commands (correction 2, F6): the whole cycle
 * with a version read that dies if called; the corrector's launch has
 * v0.2.1's argv, with 0.3.8's model, around the corrector's brief,
 * which brief.test.ts pins byte for byte, v0.2.1's environment, with an
 * inherited
 * `BASH_MAX_TIMEOUT_MS` kept and no `BASH_DEFAULT_TIMEOUT_MS` added, and
 * the settings file is v0.2.1's bytes.
 */
const unchangedCorrectWithout = (plain: Harness) =>
  Effect.gen(function* () {
    const inherited = {
      PATH: "/usr/bin",
      HOME: "/home/owner",
      BASH_MAX_TIMEOUT_MS: "1000",
    }
    const base = withoutNode(plain)
    const harness = {
      ...base,
      context: {
        ...base.context,
        capabilities: {
          ...base.context.capabilities,
          parentEnvironment: inherited,
        },
      },
    }
    yield* afterFindings(harness)
    const findingsFile = yield* ownerFindings(harness)
    yield* correctedFrom(harness, findingsFile)
    nothingNewAndV021Settings(harness)
    const [firstTaken] = yield* eventsWhere(harness, Schema.is(SnapshotTaken))
    const { tree } = yield* Effect.fromOption(Option.fromNullishOr(firstTaken))
    const findings = readFileSync(findingsFile, "utf8")
    const brief = correctBrief({
      task: "Add a greeting.\n",
      rulings: [],
      findingsFile: findings,
      priorHandoff: "Wrote the greeting.",
      tree,
      checkCommands: [],
    })
    const corrector = harness.client.launches[2]
    expect(corrector?.argv).toEqual(
      v021EditingArgvWithModel(brief, `${harness.dir}/claude-settings.json`),
    )
    expect(corrector?.env).toEqual(inherited)
    expect(harness.warned).toEqual([])
  })

describe("without test commands (C10)", () => {
  it.effect(
    "creates and looks up nothing new, and gives v0.2.1's settings " +
      "bytes and environment, and its argv with 0.3.8's model",
    () => withHarness({}, unchangedWithout),
  )
  it.effect(
    "gives correct v0.2.1's settings bytes and environment, its argv " +
      "with 0.3.8's model, looking up nothing new (correction 2, F6)",
    () => withHarness({ repository: true }, unchangedCorrectWithout),
    repositoryHarnessMillis,
  )
})
