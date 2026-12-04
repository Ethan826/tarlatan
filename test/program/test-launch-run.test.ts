// A launch with test commands that passes every check (dogfood-11 rulings
// 3, 5, 6, 8 and 10). Every path must lie outside `/private/tmp/claude-`,
// so inside the agent's sandbox these tests are refused before admission;
// the owner's check runs them. The client is the fake; Node is a stand-in
// whose version the test answers.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Result, Schema } from "effect"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { Clients } from "../../src/domain/clients.ts"
import { OpId } from "../../src/domain/ids.ts"
import { TestLaunch } from "../../src/domain/test-runs.ts"
import { reviewerEnvironment } from "../../src/features/client-environment.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { claudeTestSettings } from "../../src/format/claude-test-settings.ts"
import { testClaimsUnverified } from "../../src/format/test-brief.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import {
  checkedTestLaunch,
  keptLaunchPath,
} from "../../src/program/test-launch.ts"
import {
  admittedTestLaunch,
  removedScratch,
} from "../../src/program/test-launch-admitted.ts"
import type { ClientLaunch } from "../../src/runtime/spawn.ts"
import {
  diskIdentity,
  makeTemporaryDirectory,
} from "../../src/runtime/test-launch-files.ts"
import { TreeRemovalFailed } from "../../src/runtime/remove-tree.ts"
import { basename } from "node:path"
import { claudeSuccess } from "../fixtures/clients/claude-success.ts"
import {
  afterImplement,
  correctedFrom,
  implementerEdit,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import {
  eventsOf,
  type Harness,
  repositoryHarnessMillis,
  repositoryRoot,
  withHarness,
} from "./session-harness.ts"
import { firstIntent, opened } from "./session-steps.ts"
import {
  realStateDir,
  testContext,
  testStateDir,
  withTestCommands,
} from "./test-launch-fixtures.ts"

const DecodedLaunch = Schema.fromJsonString(TestLaunch)

/** The launch file at `path`, decoded as Domain's `TestLaunch`. */
const launchAt = (path: string) =>
  Schema.decodeUnknownEffect(DecodedLaunch)(readFileSync(path, "utf8"))

/** Whether a launch was the reviewer's. */
const isReview = (launch: ClientLaunch) => launch.argv[0] === Clients.Codex

/** What a launch saw while the client ran: the temporary directory, its mode, and the profile. */
interface Seen {
  readonly tmpDir: string
  readonly mode: number
  readonly settings: string
}

/** The temporary directory the fixed launch file names, read while the client runs. */
const tmpDirNamed = (launchFile: string): string =>
  Result.getOrElse(
    Result.map(
      Schema.decodeUnknownResult(DecodedLaunch)(
        readFileSync(launchFile, "utf8"),
      ),
      (decoded) => decoded.tmpDir,
    ),
    () => "",
  )

/** Records in `seen`, while the client runs, the temporary directory, its mode and the profile. */
const recordWhileRunning = (state: string, seen: Array<Seen>) => () => {
  const tmpDir = tmpDirNamed(`${state}/tl-test.json`)
  seen.push({
    tmpDir,
    mode: lstatSync(tmpDir).mode & 0o777,
    settings: readFileSync(`${state}/claude-settings.json`, "utf8"),
  })
}

/** Copies the session's findings draft in the test-commands state directory to an owner's findings file. */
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

/** The profile expected for the launch of `harness` whose temporary directory is `tmpDir`. */
const expectedSettings = (
  harness: Harness,
  context: SessionContext,
  state: string,
  tmpDir: string,
) =>
  claudeTestSettings(
    {
      path: harness.worktree.path,
      gitDir: harness.worktree.gitDir,
      commonDir: harness.worktree.commonDir,
    },
    [],
    {
      testCommands: context.settings.testCommands,
      launcher: `${state}/tl-test.sh`,
      launchFile: `${state}/tl-test.json`,
      stateDir: state,
      tarlatanRoot: repositoryRoot,
      tmpDir,
      writablePaths: [],
      identityOf: diskIdentity,
    },
  )

const launchesWithTests = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const seen: Array<Seen> = []
    const context = testContext(harness, {
      environment: { BASH_MAX_TIMEOUT_MS: "5000" },
    })
    const state = realStateDir(harness)
    harness.client.enqueue({
      ...claudeSuccess,
      alongside: recordWhileRunning(state, seen),
    })
    yield* implement(context, { waive: false })
    const intent = yield* firstIntent(harness)
    const sessionId = yield* sessionIdOf(harness)
    const kept = yield* launchAt(keptLaunchPath(state, sessionId, intent.opId))
    const [during] = seen
    const scratch = realpathSync(`${harness.dir}/home/.tarlatan/scratch`)
    expect(kept.tmpDir).toBe(during?.tmpDir)
    expect(
      kept.tmpDir.startsWith(`${scratch}/${sessionId}.${intent.opId}.`),
    ).toBe(true)
    expect(kept.testCommands).toEqual([
      {
        name: "unit",
        command: ["/bin/sh"],
        files: ["t/*.sh"],
        env: {},
        timeLimitSeconds: 60,
        maxFiles: 1,
      },
    ])
    expect(yield* launchAt(`${state}/tl-test.json`)).toEqual(kept)
    expect(during?.mode).toBe(0o700)
    expect(kept.tmpDir.startsWith(`${state}/`)).toBe(false)
    expect(
      kept.tmpDir.startsWith(`${realpathSync(harness.dir)}/worktree`),
    ).toBe(false)
    expect(lstatSync(`${state}/tl-test.sh`).mode & 0o777).toBe(0o500)
    const script = realpathSync(`${repositoryRoot}/src/facade/tl-test.ts`)
    expect(readFileSync(`${state}/tl-test.sh`, "utf8")).toContain(
      `'${script}' '${state}/tl-test.json' "$@"`,
    )
    expect(Result.succeed(during?.settings)).toEqual(
      expectedSettings(harness, context, state, kept.tmpDir),
    )
    const [launch] = harness.client.launches
    expect(launch?.env.BASH_DEFAULT_TIMEOUT_MS).toBe("600000")
    expect(Object.keys(launch?.env ?? {})).not.toContain("BASH_MAX_TIMEOUT_MS")
    expect(launch?.argv[2]).toContain(
      `Call: \`${state}/tl-test.sh unit <file>...\``,
    )
    expect(existsSync(kept.tmpDir)).toBe(false)
    expect(readdirSync(`${scratch}/removed`)).toEqual([])
    expect(harness.warned).toEqual([])
  })

/** A start that hands back the client with an exit that interrupts the command. */
const interruptingStart = (context: SessionContext) => (launch: ClientLaunch) =>
  Effect.map(context.capabilities.startClient(launch), (running) => ({
    ...running,
    exit: Effect.interrupt,
  }))

const leftOnInterruption = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = testContext(harness)
    const interrupted = {
      ...context,
      capabilities: {
        ...context.capabilities,
        startClient: interruptingStart(context),
      },
    }
    const exit = yield* Effect.exit(implement(interrupted, { waive: false }))
    expect(Exit.hasInterrupts(exit)).toBe(true)
    const intent = yield* firstIntent(harness)
    const kept = yield* launchAt(
      keptLaunchPath(
        realStateDir(harness),
        yield* sessionIdOf(harness),
        intent.opId,
      ),
    )
    expect(existsSync(kept.tmpDir)).toBe(true)
    expect(harness.warned).toEqual([])
  })

const freshPerLaunch = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const context = testContext(harness)
    const session = yield* Effect.fromOption(
      openSessionOf(foldSession(yield* eventsOf(harness)).state),
    )
    const checked = yield* checkedTestLaunch(context, session)
    yield* admittedTestLaunch(context, session, checked, OpId.make("op-a"))
    yield* admittedTestLaunch(context, session, checked, OpId.make("op-b"))
    const { sessionId } = session.opened
    const first = yield* launchAt(
      keptLaunchPath(checked.stateDir, sessionId, "op-a"),
    )
    const second = yield* launchAt(
      keptLaunchPath(checked.stateDir, sessionId, "op-b"),
    )
    expect(first.tmpDir).not.toBe(second.tmpDir)
    expect(
      first.tmpDir.startsWith(`${checked.scratchRoot}/${sessionId}.op-a.`),
    ).toBe(true)
    expect(
      second.tmpDir.startsWith(`${checked.scratchRoot}/${sessionId}.op-b.`),
    ).toBe(true)
    expect(realpathSync(first.tmpDir)).toBe(first.tmpDir)
    expect(lstatSync(second.tmpDir).mode & 0o777).toBe(0o700)
  })

/** A scratch directory with its `removed` directory under the harness's directory. */
const scratchOf = (harness: Harness) => {
  const scratch = `${harness.dir}/scratch`
  mkdirSync(scratch)
  mkdirSync(`${scratch}/removed`)
  return scratch
}

const leftWhenReplaced = (harness: Harness) =>
  Effect.gen(function* () {
    const scratch = scratchOf(harness)
    const made = yield* makeTemporaryDirectory(scratch, "s.op.")
    // The replacement is made while the original still exists, so their
    // inodes differ on every filesystem (Linux reuses a freed inode at once).
    const replacement = `${scratch}/replacement`
    mkdirSync(replacement)
    rmSync(made.path, { recursive: true, force: true })
    renameSync(replacement, made.path)
    yield* removedScratch(harness.context, scratch, made)
    expect(existsSync(made.path)).toBe(true)
    expect(readdirSync(`${scratch}/removed`)).toEqual([])
    expect(harness.warned).toEqual([
      `tarlatan: left ${made.path} in place: it is not the directory this launch made`,
    ])
  })

const removedWhenSame = (harness: Harness) =>
  Effect.gen(function* () {
    const scratch = scratchOf(harness)
    const made = yield* makeTemporaryDirectory(scratch, "s.op.")
    mkdirSync(`${made.path}/inside`)
    yield* removedScratch(harness.context, scratch, made)
    expect(existsSync(made.path)).toBe(false)
    expect(readdirSync(`${scratch}/removed`)).toEqual([])
    expect(harness.warned).toEqual([])
  })

/** A removal that fails with a multi-line traceback, as Python prints one. */
const failingRemoval = () =>
  Effect.succeed(
    new TreeRemovalFailed({
      reason:
        "1: Traceback (most recent call last):\n  File x\nPermissionError: denied",
    }),
  )

const oneLineWhenRemovalFails = (harness: Harness) =>
  Effect.gen(function* () {
    const scratch = scratchOf(harness)
    const made = yield* makeTemporaryDirectory(scratch, "s.op.")
    const context = {
      ...harness.context,
      capabilities: {
        ...harness.context.capabilities,
        removeTree: failingRemoval,
      },
    }
    yield* removedScratch(context, scratch, made)
    expect(harness.warned).toEqual([
      `tarlatan: could not remove ${scratch}/removed/${basename(made.path)}: 1: Traceback (most recent call last): File x PermissionError: denied`,
    ])
    expect(harness.warned.join("\n").split("\n")).toHaveLength(1)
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
    expect(reviewLaunch?.env).toEqual(
      reviewerEnvironment(tested.context.capabilities.parentEnvironment, homes),
    )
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

describe("implement with test commands (owner's check)", () => {
  it.effect(
    "writes the launcher, both launch files and the profile after admission, and removes the temporary directory after",
    () => withHarness({}, launchesWithTests),
  )

  it.effect(
    "leaves the temporary directory, and warns nothing, when the attempt is interrupted",
    () => withHarness({}, leftOnInterruption),
  )
})

describe("the temporary directory (rulings 3 and 8; owner's check)", () => {
  it.effect(
    "is fresh per launch, and each kept launch file holds its own op's directory",
    () => withHarness({}, freshPerLaunch),
  )
  it.effect(
    "is left, with a warning, when its device and inode changed before the rename",
    () => withHarness({}, leftWhenReplaced),
  )
  it.effect("is renamed aside and removed when it is the directory made", () =>
    withHarness({}, removedWhenSame),
  )
  it.effect(
    "gives one warning line when the removal fails with a multi-line reason (review finding F7)",
    () => withHarness({}, oneLineWhenRemovalFails),
  )
})

describe("review and correct with test commands (rulings 6 and 10; owner's check)", () => {
  it.effect(
    "the review brief's sentence follows the reviewed attempt's kept launch file, the review's environment is unchanged, and correct raises the Bash timeout",
    () => withHarness({ repository: true }, reviewAndCorrect),
    repositoryHarnessMillis,
  )

  it.effect(
    "a configuration that lost its test commands after the attempt still gives the sentence",
    () => withHarness({ repository: true }, sentenceAfterRemoval),
    repositoryHarnessMillis,
  )

  it.effect(
    "a configuration that gained test commands after the attempt gives no sentence",
    () => withHarness({ repository: true }, noSentenceAfterward),
    repositoryHarnessMillis,
  )
})
