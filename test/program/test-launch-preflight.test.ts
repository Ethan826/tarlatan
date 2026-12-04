// What a launch with test commands refuses before admission (dogfood-11
// rulings 2, 4, 7 and 9; design "Preflight"), each with its typed error,
// classified as a refusal, with nothing launched; and a launch without
// test commands, which creates and looks up nothing new and gives the
// client v0.2.1's settings bytes, argv and environment.

// What a launch with test commands refuses before admission (dogfood-11
// rulings 2, 4, 7 and 9; design "Preflight"): a program that is missing, not
// executable, a directory or found only from tarlatan's own directory is
// refused by `implement` and `correct` with `TestProgramMissing`, starting
// nothing, while a program that is there, or a bare one found through a
// relative PATH entry from the worktree, passes and reaches Node's check.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option } from "effect"
import { existsSync, realpathSync, writeFileSync } from "node:fs"
import {
  NodeUnusable,
  TestProgramMissing,
} from "../../src/domain/test-commands.ts"
import { isRefusal } from "../../src/program/waiver-expiry.ts"
import { afterFindings, correctedFrom, ownerFindings } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import {
  directory,
  executable,
  neverCalled,
  shCommand,
  type TestLayout,
  versionAnswering,
  withTestCommands,
} from "./test-launch-fixtures.ts"
import {
  implementWith,
  failureOf,
  refusedWith,
} from "./test-launch-refusals-fixtures.ts"

/**
 * A program that names no file, a file that is not executable, a directory, and
 * a path found only from tarlatan's own directory.
 */
const missingPrograms: ReadonlyArray<
  readonly [string, (dir: string) => string]
> = [
  ["a program on no PATH directory", () => "no-such-program-tarlatan"],
  [
    "a file that is not executable",
    (dir) => {
      writeFileSync(`${dir}/plain-file`, "#!/bin/sh\n")
      return `${dir}/plain-file`
    },
  ],
  ["a directory", (dir) => directory(`${dir}/a-directory`)],
  [
    "a relative program found only from tarlatan's own directory",
    () => "node_modules/.bin/tsc",
  ],
]

/**
 * `implement` with one command whose program `programOf` gives is refused
 * before any process starts.
 */
const refusesProgram =
  (programOf: (dir: string) => string) => (harness: Harness) =>
    Effect.gen(function* () {
      const program = programOf(harness.dir)
      const exit = yield* implementWith(harness, {
        commands: [shCommand({ command: [program] })],
        version: neverCalled,
      })
      refusedWith(
        harness,
        exit,
        new TestProgramMissing({ command: "unit", program }),
      )
    })

const passesPresentPrograms = (harness: Harness) =>
  Effect.gen(function* () {
    directory(harness.worktree.path)
    directory(`${harness.worktree.path}/bin`)
    executable(`${harness.worktree.path}/bin/run`)
    const commands = [
      shCommand(),
      shCommand({ name: "local", command: ["bin/run"] }),
      shCommand({ name: "named", command: ["sh"] }),
    ]
    const exit = yield* implementWith(harness, {
      commands,
      version: versionAnswering("v25.9.0\n"),
    })
    const node = realpathSync(`${harness.dir}/bin/node`)
    refusedWith(
      harness,
      exit,
      new NodeUnusable({
        reason: `${node} --version printed v25.9.0, not Node 26 or later`,
      }),
    )
  })

/**
 * A PATH whose first entry is relative, `node_modules/.bin`, before the
 * stand-in `node`'s directory.
 */
const relativeFirstPath = (layout: TestLayout) =>
  `node_modules/.bin:${layout.bin}:/usr/bin:/bin`

/**
 * A bare program found through a relative PATH entry resolved from the
 * worktree passes preflight and reaches Node's check (correction 2,
 * finding F3).
 */
const passesRelativePathEntry = (harness: Harness) =>
  Effect.gen(function* () {
    const binDirectory = directory(
      `${directory(`${directory(harness.worktree.path)}/node_modules`)}/.bin`,
    )
    executable(`${binDirectory}/vitest`)
    const commands = [shCommand({ command: ["vitest"] })]
    const exit = yield* implementWith(harness, {
      commands,
      path: relativeFirstPath,
      version: versionAnswering("v25.9.0\n"),
    })
    const node = realpathSync(`${harness.dir}/bin/node`)
    refusedWith(
      harness,
      exit,
      new NodeUnusable({
        reason: `${node} --version printed v25.9.0, not Node 26 or later`,
      }),
    )
  })

/**
 * The same PATH entry, `node_modules/.bin`, holds `tsc` only under
 * tarlatan's own working directory, the repository root, never the
 * worktree: preflight refuses it, starting nothing (correction 2, F3).
 */
const refusesRelativePathEntryFromTarlatan = (harness: Harness) =>
  Effect.gen(function* () {
    expect(existsSync("node_modules/.bin/tsc")).toBe(true)
    const commands = [shCommand({ command: ["tsc"] })]
    const exit = yield* implementWith(harness, {
      commands,
      path: relativeFirstPath,
      version: neverCalled,
    })
    refusedWith(
      harness,
      exit,
      new TestProgramMissing({ command: "unit", program: "tsc" }),
    )
  })

/**
 * `correct` with one command whose program `programOf` gives is refused before
 * any process starts (review finding F9).
 */
const refusesCorrect =
  (programOf: (dir: string) => string) => (harness: Harness) =>
    Effect.gen(function* () {
      yield* afterFindings(harness)
      const findings = yield* ownerFindings(harness)
      const launches = harness.client.launches.length
      const program = programOf(harness.dir)
      const tested = withTestCommands(harness, {
        commands: [shCommand({ command: [program] })],
        version: neverCalled,
      })
      const exit = yield* Effect.exit(correctedFrom(tested, findings))
      const expected = new TestProgramMissing({ command: "unit", program })
      expect(failureOf(exit)).toEqual(Option.some(expected))
      expect(isRefusal(expected)).toBe(true)
      expect(harness.client.launches.length).toBe(launches)
    })

describe("preflight (design 'Preflight'; ruling 7)", () => {
  it.effect.each(missingPrograms)(
    "refuses implement for %s, starting no process",
    ([, programOf]) => withHarness({}, refusesProgram(programOf)),
  )
  it.effect(
    "passes programs that are there, a relative one from the worktree " +
      "included, and reaches Node's check",
    () => withHarness({}, passesPresentPrograms),
  )
  it.effect(
    "finds a bare program through a relative PATH entry from the " +
      "worktree (correction 2, F3)",
    () => withHarness({}, passesRelativePathEntry),
  )
  it.effect(
    "refuses a bare program a relative PATH entry finds only from " +
      "tarlatan's own directory (correction 2, F3)",
    () => withHarness({}, refusesRelativePathEntryFromTarlatan),
  )
  it.effect.each(missingPrograms)(
    "refuses correct for %s, starting no process",
    ([, programOf]) =>
      withHarness({ repository: true }, refusesCorrect(programOf)),
    repositoryHarnessMillis,
  )
})
