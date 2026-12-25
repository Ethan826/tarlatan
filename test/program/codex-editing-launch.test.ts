// A Codex implement through Program (Codex editing design, "The editing
// launch", "Delivering the profile", "Environment and `HOME`"; slice 2):
// under a policy with Codex implementing, `implement` launches Codex's
// editing argv in the worktree with the reviewer's `HOME` and
// `CODEX_HOME` and the launch's temporary directory as `TMPDIR`, `TMP` and
// `TEMP`, with `TMPPREFIX` as `<directory>/zsh` (dogfood-52); the named
// profile is written to the Codex home's `config.toml`, naming that
// directory and the start tree's nested protected paths; the brief is
// Codex's; the handoff is the last-message file; the rollout is
// recorded; the directory is removed once the step settles. A Codex pin
// other than the verified editing version refuses before anything is
// staged. Counterexamples: Claude's argv under a Codex policy; a profile
// written before admission; a temporary directory left behind.
import { WritablePathsNeedClaude } from "../../src/domain/test-commands.ts"
import {
  codexEdit,
  codexOnlyClients,
  withChecksOnly,
  withScratch,
} from "./codex-editing-fixtures.ts"
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { Finished, Intended } from "../../src/domain/events.ts"
import { Success } from "../../src/domain/outcomes.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { ReviewRolloutRecorded } from "../../src/domain/events.ts"
import { TestArgumentForms } from "../../src/domain/test-runs.ts"
import { denialsWithoutTests } from "../format/codex-denials-goldens.ts"
import { implement } from "../../src/program/implement.ts"
import { status } from "../../src/program/status.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { briefOf } from "./back-up-repository-fixtures.ts"
import { eventsWhere } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import type { Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

const launchesCodex = (harness: Harness) =>
  Effect.gen(function* () {
    mkdirSync(`${harness.worktree.path}/pkg`)
    writeFileSync(`${harness.worktree.path}/pkg/AGENTS.md`, "rules\n")
    yield* opened(harness)
    const context = withChecksOnly(harness)
    harness.client.enqueue(codexEdit)
    const result = yield* implement(context, { waive: true })
    expect(result.outcome).toEqual(new Success())
    const launch = Arr.getUnsafe(harness.client.launches, 0)
    expect(Arr.take(launch.argv, 2)).toEqual([Clients.Codex, "exec"])
    expect(launch.argv).not.toContain("--sandbox")
    expect(launch.argv).toContain(harness.worktree.path)
    const homes = codexHomePaths(harness.dir)
    expect(launch.env.HOME).toBe(homes.home)
    expect(launch.env.CODEX_HOME).toBe(homes.codexHome)
    const tmpDir = launch.env.TMPDIR ?? "none"
    expect([launch.env.TMP, launch.env.TEMP]).toEqual([tmpDir, tmpDir])
    expect(launch.env.TMPPREFIX).toBe(`${tmpDir}/zsh`)
    expect(tmpDir.startsWith(`${realpathSync(harness.dir)}/scratch/`)).toBe(
      true,
    )
    expect(existsSync(tmpDir)).toBe(false)
    const config = readFileSync(homes.config, "utf8")
    expect(config).toContain(`TMPDIR = "${tmpDir}"`)
    expect(config).toContain('"pkg/AGENTS.md" = "read"')
    expect(Option.getOrElse(Arr.last(launch.argv), () => "")).toEqual(
      expect.stringContaining(denialsWithoutTests),
    )
    const intents = yield* eventsWhere(harness, Schema.is(Intended))
    expect(Arr.map(intents, (intent) => intent.client)).toEqual([Clients.Codex])
    const brief = yield* briefOf(harness, Arr.getUnsafe(intents, 0))
    expect(brief.split("\n\n## Denials\n\n")[1]).toBe(
      `${denialsWithoutTests}\n`,
    )
    expect(brief).toContain("`bun run docs`, `bun run check`")
    expect(brief).not.toContain("tl-test")
    const rollouts = yield* eventsWhere(
      harness,
      Schema.is(ReviewRolloutRecorded),
    )
    expect(Arr.map(rollouts, (rollout) => rollout.opId)).toEqual(
      Arr.map(intents, (intent) => intent.opId),
    )
    const shownRollouts = (yield* status(harness.status)).rollouts
    expect(Arr.map(shownRollouts, (shown) => shown.opId)).toEqual(
      Arr.map(intents, (intent) => intent.opId),
    )
    const finished = yield* eventsWhere(harness, Schema.is(Finished))
    expect(Arr.map(finished, (event) => event.outcome)).toEqual([new Success()])
  })

const refusesUnverifiedPin = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    const unverified = {
      ...context,
      settings: {
        ...context.settings,
        pins: {
          ...context.settings.pins,
          [Clients.Codex]: "codex-cli 0.171.0",
        },
      },
    }
    const failure = yield* Effect.flip(implement(unverified, { waive: true }))
    expect(Schema.is(CodexPinUnverified)(failure)).toBe(true)
    expect(harness.client.launches).toEqual([])
    expect(existsSync(codexHomePaths(harness.dir).config)).toBe(false)
  })

const refusesWritablePaths = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = withScratch(harness)
    const cached = {
      ...context,
      settings: {
        ...context.settings,
        testCommands: [
          {
            name: "unit",
            command: ["bun", "test"] as const,
            files: ["test/**/*.test.ts"],
            env: {},
            timeLimitSeconds: 300,
            maxFiles: 4,
            passAs: TestArgumentForms.Files,
            writablePaths: ["/home/owner/.cache/x"],
          },
        ],
      },
    }
    const failure = yield* Effect.flip(implement(cached, { waive: true }))
    expect(failure).toEqual(
      new WritablePathsNeedClaude({ paths: ["/home/owner/.cache/x"] }),
    )
    expect(harness.client.launches).toEqual([])
  })

describe("a Codex implement", () => {
  it.effect(
    "refuses test commands with writablePaths (D5)",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        refusesWritablePaths,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "launches Codex with its profile, home and temporary directory",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        launchesCodex,
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses an unverified Codex pin before anything is staged",
    () =>
      withHarness(
        { repository: true, clients: codexOnlyClients },
        refusesUnverifiedPin,
      ),
    repositoryHarnessMillis,
  )
})
