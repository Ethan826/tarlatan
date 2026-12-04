// Writable paths at launch: a link under `~/.cache` or an unplain real path
// refuses, and every check before admission is a refusal while the launch
// files after it fail.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { existsSync, readdirSync, realpathSync, symlinkSync } from "node:fs"
import {
  NodeUnusable,
  TestLaunchFilesFailed,
  TestLaunchPathRefused,
  TestProgramMissing,
  WritablePathRefused,
} from "../../src/domain/test-commands.ts"
import { TestCommandRefused } from "../../src/format/claude-test-settings.ts"
import { ProfilePathUnsafe } from "../../src/format/claude-settings.ts"
import { isRefusal } from "../../src/program/waiver-expiry.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { intendedOf } from "./session-steps.ts"
import {
  directory,
  neverCalled,
  shCommand,
  testStateDir,
} from "./test-launch-fixtures.ts"
import { implementWith, refusedWith } from "./test-launch-refusals-fixtures.ts"

const refusesLinkedCache = (harness: Harness) =>
  Effect.gen(function* () {
    const home = directory(`${harness.dir}/home`)
    directory(`${home}/.cache`)
    directory(`${home}/.claude`)
    symlinkSync(`${home}/.claude`, `${home}/.cache/hooks`)
    const commands = [shCommand({ writablePaths: [`${home}/.cache/hooks`] })]
    const exit = yield* implementWith(harness, {
      commands,
      version: neverCalled,
    })
    const reason =
      `has the real path ${realpathSync(`${home}/.claude`)}, which does ` +
      `not lie strictly under a cache root`
    refusedWith(
      harness,
      exit,
      new WritablePathRefused({ path: `${home}/.cache/hooks`, reason }),
    )
  })

/**
 * A plain configured cache path whose real path holds a space passes the
 * cache-root check and is refused by the profile's check before
 * admission: no op is admitted, and no scratch directory, launcher or
 * launch file is made (review finding F3).
 */
const refusesUnplainRealPathBeforeAdmission = (harness: Harness) =>
  Effect.gen(function* () {
    const home = directory(`${harness.dir}/home`)
    directory(`${home}/.cache`)
    directory(`${home}/.cache/b u n`)
    symlinkSync(`${home}/.cache/b u n`, `${home}/.cache/bun-link`)
    const commands = [shCommand({ writablePaths: [`${home}/.cache/bun-link`] })]
    const exit = yield* implementWith(harness, {
      commands,
      version: neverCalled,
    })
    refusedWith(
      harness,
      exit,
      new ProfilePathUnsafe({ path: realpathSync(`${home}/.cache/b u n`) }),
    )
    expect(yield* intendedOf(harness)).toEqual([])
    const state = testStateDir(harness)
    expect(existsSync(`${state}/tl-test.sh`)).toBe(false)
    expect(existsSync(`${state}/tl-test.json`)).toBe(false)
    expect(readdirSync(`${home}/.tarlatan/scratch`)).toEqual(["removed"])
  })

describe("writablePaths at launch (ruling 2)", () => {
  it.effect("refuses a link under ~/.cache to ~/.claude", () =>
    withHarness({}, refusesLinkedCache),
  )
})

describe(
  "the profile's checks before admission " + "(ruling 3; review finding F3)",
  () => {
    it.effect(
      "refuses a writable path whose real path is unplain, admitting " +
        "nothing and making no file",
      () => withHarness({}, refusesUnplainRealPathBeforeAdmission),
    )
  },
)

describe("the new typed errors' classes (ruling 9)", () => {
  it(
    "classifies every check before admission as a refusal, and the launch " +
      "files after it as a failure",
    () => {
      expect(
        isRefusal(new TestProgramMissing({ command: "unit", program: "x" })),
      ).toBe(true)
      expect(
        isRefusal(new WritablePathRefused({ path: "/x", reason: "r" })),
      ).toBe(true)
      expect(isRefusal(new NodeUnusable({ reason: "r" }))).toBe(true)
      expect(
        isRefusal(
          new TestLaunchPathRefused({ role: "Node", path: "/x", reason: "r" }),
        ),
      ).toBe(true)
      expect(isRefusal(new TestCommandRefused({ reason: "r" }))).toBe(true)
      expect(
        isRefusal(new TestLaunchFilesFailed({ path: "/x", reason: "r" })),
      ).toBe(false)
    },
  )
})
