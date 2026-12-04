// What a launch with test commands refuses before admission (dogfood-11
// rulings 2, 4, 7 and 9; design "Preflight"), each with its typed error,
// classified as a refusal, with nothing launched; and a launch without
// test commands, which creates and looks up nothing new and gives the
// client v0.2.1's settings bytes, argv and environment.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Result, Schema } from "effect"
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { SnapshotTaken } from "../../src/domain/events.ts"
import { claudeEditingArgv } from "../../src/domain/profiles.ts"
import {
  NodeUnusable,
  TestLaunchFilesFailed,
  TestLaunchPathRefused,
  TestProgramMissing,
  WritablePathRefused,
} from "../../src/domain/test-commands.ts"
import { TestCommandRefused } from "../../src/format/claude-test-settings.ts"
import { clientEnvironment } from "../../src/features/client-environment.ts"
import { correctBrief, implementBrief } from "../../src/format/brief.ts"
import {
  claudeEditingSettings,
  ProfilePathUnsafe,
} from "../../src/format/claude-settings.ts"
import { implement } from "../../src/program/implement.ts"
import { type AttemptStop, isRefusal } from "../../src/program/waiver-expiry.ts"
import {
  maxVersionBytes,
  readVersionWith,
} from "../../src/runtime/client-version.ts"
import {
  cleanRecord,
  loudBin,
  loudExit,
  loudMillis,
  recorded,
} from "../runtime/loud-child.ts"
import {
  afterFindings,
  correctedFrom,
  eventsWhere,
  ownerFindings,
} from "./handoff-steps.ts"
import {
  type Harness,
  repositoryHarnessMillis,
  withHarness,
} from "./session-harness.ts"
import { intendedOf, opened } from "./session-steps.ts"
import {
  directory,
  executable,
  neverCalled,
  shCommand,
  testContext,
  type TestOptions,
  type TestLayout,
  testStateDir,
  versionAnswering,
  withTestCommands,
} from "./test-launch-fixtures.ts"
import {
  v021ClientEnvironment,
  v021EditingArgv,
  v021ImplementBrief,
  v021Settings,
} from "./v021-launch-goldens.ts"

/** Runs `implement` over the harness with test commands, and returns how it ended. */
const implementWith = (harness: Harness, options: TestOptions) =>
  Effect.gen(function* () {
    yield* opened(harness)
    return yield* Effect.exit(
      implement(testContext(harness, options), { waive: false }),
    )
  })

/** The typed failure an exit holds, if any. */
const failureOf = (
  exit: Exit.Exit<unknown, unknown>,
): Option.Option<unknown> =>
  Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none()

/** Requires that `exit` failed with exactly `expected`, that it is a refusal, and that no client was launched. */
const refusedWith = (
  harness: Harness,
  exit: Exit.Exit<unknown, unknown>,
  expected: AttemptStop,
) => {
  expect(failureOf(exit)).toEqual(Option.some(expected))
  expect(isRefusal(expected)).toBe(true)
  expect(harness.client.launches).toEqual([])
}

/** Makes `<root>/src/facade/tl-test.ts` and returns its real path. */
const plantedScript = (root: string) => {
  directory(root)
  directory(`${root}/src`)
  directory(`${root}/src/facade`)
  writeFileSync(`${root}/src/facade/tl-test.ts`, "")
  return realpathSync(`${root}/src/facade/tl-test.ts`)
}

/** A program that names no file, a file that is not executable, a directory, and a path found only from tarlatan's own directory. */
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

/** `implement` with one command whose program `programOf` gives is refused before any process starts. */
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

/** A PATH whose first entry is relative, `node_modules/.bin`, before the stand-in `node`'s directory. */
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

/** `correct` with one command whose program `programOf` gives is refused before any process starts (review finding F9). */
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

const refusesNoNode = (harness: Harness) =>
  Effect.gen(function* () {
    const exit = yield* implementWith(harness, {
      path: () => "/nonexistent-tarlatan",
      version: neverCalled,
    })
    refusedWith(
      harness,
      exit,
      new NodeUnusable({
        reason: "no node is on the client environment's PATH",
      }),
    )
  })

/** A Node under the worktree is refused before it is run: the version read dies if called (review finding F1). */
const refusesNodeInWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const worktreeBin = directory(`${directory(harness.worktree.path)}/bin`)
    executable(`${worktreeBin}/node`)
    const exit = yield* implementWith(harness, {
      path: () => worktreeBin,
      version: neverCalled,
    })
    const path = realpathSync(`${worktreeBin}/node`)
    refusedWith(
      harness,
      exit,
      new TestLaunchPathRefused({
        role: "Node",
        path,
        reason: "lies in the worktree",
      }),
    )
  })

/** macOS's alias of the root volume's firmlinked directories. */
const dataVolume = "/System/Volumes/Data"

/**
 * PATH names the worktree's `bin` by its `/System/Volumes/Data` spelling,
 * which the real-path walk keeps as written: the Node found there has the
 * worktree as a parent by device and inode, and is refused before it is
 * run (owner's ruling R2, correction 4, F1). Where the alias does not
 * exist, as on Linux, the PATH entry names nothing, so no Node is found.
 */
const refusesNodeInWorktreeByDataAlias = (harness: Harness) =>
  Effect.gen(function* () {
    const worktreeBin = realpathSync(
      directory(`${directory(harness.worktree.path)}/bin`),
    )
    executable(`${worktreeBin}/node`)
    const aliasBin = `${dataVolume}${worktreeBin}`
    const exit = yield* implementWith(harness, {
      path: () => aliasBin,
      version: neverCalled,
    })
    const expected = existsSync(`${aliasBin}/node`)
      ? new TestLaunchPathRefused({
          role: "Node",
          path: `${aliasBin}/node`,
          reason: "lies in the worktree",
        })
      : new NodeUnusable({
          reason: "no node is on the client environment's PATH",
        })
    refusedWith(harness, exit, expected)
  })

/**
 * A relative PATH entry resolved from tarlatan's working directory, here
 * the worktree, finds a Node there, which is refused before it is run
 * (correction 3, F3).
 */
const refusesRelativeNodeInWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const worktree = directory(harness.worktree.path)
    executable(`${directory(`${worktree}/bin`)}/node`)
    const exit = yield* implementWith(harness, {
      path: () => "bin",
      workingDirectory: worktree,
      version: neverCalled,
    })
    const path = realpathSync(`${worktree}/bin/node`)
    refusedWith(
      harness,
      exit,
      new TestLaunchPathRefused({
        role: "Node",
        path,
        reason: "lies in the worktree",
      }),
    )
  })

/**
 * The only Node lies in `tools/bin` under tarlatan's working directory,
 * outside the worktree, and PATH names it relatively: it is found, and
 * its version is read, here answering Node 25 (correction 3, F3). Inside
 * the agent's sandbox the harness lies under `/private/tmp/claude-`, so
 * the found Node is refused there before its version is read; either way
 * the Node named is the one found through the relative entry, not "no
 * node".
 */
const findsRelativeNodeFromWorkingDirectory = (harness: Harness) =>
  Effect.gen(function* () {
    const cwd = directory(`${harness.dir}/cwd`)
    executable(`${directory(`${directory(`${cwd}/tools`)}/bin`)}/node`)
    const exit = yield* implementWith(harness, {
      path: () => "tools/bin",
      workingDirectory: cwd,
      version: versionAnswering("v25.0.0\n"),
    })
    const node = realpathSync(`${cwd}/tools/bin/node`)
    const expected = node.startsWith("/private/tmp/claude-")
      ? new TestLaunchPathRefused({
          role: "Node",
          path: node,
          reason: "lies in the client's default writable area",
        })
      : new NodeUnusable({
          reason: `${node} --version printed v25.0.0, not Node 26 or later`,
        })
    refusedWith(harness, exit, expected)
  })

/**
 * The only Node on PATH prints 4 MiB on stdout to `--version` and exits
 * 5, read by the production reader within its 1 MiB bound (dogfood-16,
 * ruling 3): the launch is refused with `NodeUnusable` naming the bound,
 * no client is launched, and the script ran to its own exit with no TERM
 * or SIGPIPE. Inside the agent's sandbox the harness lies under
 * `/private/tmp/claude-`, so that Node is refused before it is run, as in
 * {@link findsRelativeNodeFromWorkingDirectory}.
 */
const refusesNodePastVersionBound = (harness: Harness) =>
  Effect.gen(function* () {
    const loud = directory(`${harness.dir}/loud`)
    const bin = loudBin(loud, "node", "stdout")
    const version = readVersionWith({
      cwd: harness.dir,
      env: { PATH: "/usr/bin:/bin" },
    })
    const exit = yield* implementWith(harness, { path: () => bin, version })
    const node = realpathSync(`${bin}/node`)
    const inSandbox = node.startsWith("/private/tmp/claude-")
    const bound = `${node} printed more than the ${String(maxVersionBytes)} bytes kept and exited with code ${String(loudExit)}`
    const expected = inSandbox
      ? new TestLaunchPathRefused({
          role: "Node",
          path: node,
          reason: "lies in the client's default writable area",
        })
      : new NodeUnusable({ reason: `${node} --version did not run: ${bound}` })
    refusedWith(harness, exit, expected)
    expect(recorded(loud)).toBe(inSandbox ? "" : cleanRecord)
  })

/** A Node under a granted cache path is refused before it is run (review finding F1). */
const refusesNodeInWritablePath = (harness: Harness) =>
  Effect.gen(function* () {
    const home = directory(`${harness.dir}/home`)
    directory(`${home}/.cache`)
    const cacheBin = directory(`${home}/.cache/bin`)
    executable(`${cacheBin}/node`)
    const commands = [shCommand({ writablePaths: [cacheBin] })]
    const exit = yield* implementWith(harness, {
      commands,
      path: () => cacheBin,
      version: neverCalled,
    })
    const path = realpathSync(`${cacheBin}/node`)
    refusedWith(
      harness,
      exit,
      new TestLaunchPathRefused({
        role: "Node",
        path,
        reason: "lies in a path the sandbox may write",
      }),
    )
  })

const refusesScriptInWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const root = `${directory(harness.worktree.path)}/tl`
    const script = plantedScript(root)
    const exit = yield* implementWith(harness, {
      tarlatanRoot: root,
      version: neverCalled,
    })
    refusedWith(
      harness,
      exit,
      new TestLaunchPathRefused({
        role: "tl-test's script",
        path: script,
        reason: "lies in the worktree",
      }),
    )
  })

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
    const reason = `has the real path ${realpathSync(`${home}/.claude`)}, which does not lie strictly under a cache root`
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

/** The harness with a version read that dies if called: a launch without test commands looks up no Node. */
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

/** Requires that no launcher, launch file or test-commands home was made, and that the settings file is v0.2.1's bytes. */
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
 * the brief with dogfood-18's "Denials" section added (its ruling 6), and
 * against today's renderers, which must agree.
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
      v021EditingArgv(v021ImplementBrief, settingsFile),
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
 * v0.2.1's argv around the corrector's brief, which brief.test.ts pins
 * byte for byte, v0.2.1's environment, with an inherited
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
      v021EditingArgv(brief, `${harness.dir}/claude-settings.json`),
    )
    expect(corrector?.env).toEqual(inherited)
    expect(harness.warned).toEqual([])
  })

describe("preflight (design 'Preflight'; ruling 7)", () => {
  it.effect.each(missingPrograms)(
    "refuses implement for %s, starting no process",
    ([, programOf]) => withHarness({}, refusesProgram(programOf)),
  )

  it.effect(
    "passes programs that are there, a relative one from the worktree included, and reaches Node's check",
    () => withHarness({}, passesPresentPrograms),
  )

  it.effect(
    "finds a bare program through a relative PATH entry from the worktree (correction 2, F3)",
    () => withHarness({}, passesRelativePathEntry),
  )

  it.effect(
    "refuses a bare program a relative PATH entry finds only from tarlatan's own directory (correction 2, F3)",
    () => withHarness({}, refusesRelativePathEntryFromTarlatan),
  )

  it.effect.each(missingPrograms)(
    "refuses correct for %s, starting no process",
    ([, programOf]) =>
      withHarness({ repository: true }, refusesCorrect(programOf)),
    repositoryHarnessMillis,
  )
})

describe("Node, tl-test.ts and tarlatan's root (ruling 4)", () => {
  it.effect("refuses when no node is on the client environment's PATH", () =>
    withHarness({}, refusesNoNode),
  )
  it.effect("refuses a Node under the worktree without running it", () =>
    withHarness({}, refusesNodeInWorktree),
  )
  it.effect(
    "refuses a Node under the worktree's /System/Volumes/Data spelling without running it (correction 4, F1)",
    () => withHarness({}, refusesNodeInWorktreeByDataAlias),
  )
  it.effect(
    "refuses a Node a relative PATH entry finds in the worktree, without running it (correction 3, F3)",
    () => withHarness({}, refusesRelativeNodeInWorktree),
  )
  it.effect(
    "finds the only Node through a PATH entry relative to tarlatan's working directory (correction 3, F3)",
    () => withHarness({}, findsRelativeNodeFromWorkingDirectory),
  )
  it.effect(
    "refuses a Node whose version passes the read's bound as NodeUnusable, with no signal and no launch (dogfood-16)",
    () => withHarness({}, refusesNodePastVersionBound),
    loudMillis,
  )
  it.effect("refuses a Node under a writable path without running it", () =>
    withHarness({}, refusesNodeInWritablePath),
  )
  it.effect(
    "refuses tl-test.ts, and so tarlatan's root, under the worktree",
    () => withHarness({}, refusesScriptInWorktree),
  )
})

describe("writablePaths at launch (ruling 2)", () => {
  it.effect("refuses a link under ~/.cache to ~/.claude", () =>
    withHarness({}, refusesLinkedCache),
  )
})

describe("the profile's checks before admission (ruling 3; review finding F3)", () => {
  it.effect(
    "refuses a writable path whose real path is unplain, admitting nothing and making no file",
    () => withHarness({}, refusesUnplainRealPathBeforeAdmission),
  )
})

describe("the new typed errors' classes (ruling 9)", () => {
  it("classifies every check before admission as a refusal, and the launch files after it as a failure", () => {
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
  })
})

describe("without test commands (C10)", () => {
  it.effect(
    "creates and looks up nothing new, and gives v0.2.1's settings bytes, argv and environment",
    () => withHarness({}, unchangedWithout),
  )

  it.effect(
    "gives correct v0.2.1's settings bytes, argv and environment, looking up nothing new (correction 2, F6)",
    () => withHarness({ repository: true }, unchangedCorrectWithout),
    repositoryHarnessMillis,
  )
})
