// `tl-test` end to end under Node (dogfood-10, plan Task 1.4), split from
// tl-test.test.ts (review finding F11): the launch file's failures, a
// FIFO in its place (F5), a worktree reached through a linked parent, the
// command's environment, the printed tail with its unsafe characters
// (F7), and a hostile current directory that Bun would load and Node does
// not.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect, Result, Schema } from "effect"
import { spawn } from "bun"
import { spawnSync } from "node:child_process"
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import {
  baseEnv,
  type Fixture,
  makeFixture,
  node,
  runBounded,
  runBoundMillis,
  runTlTest,
  scriptOf,
  tlTestScript,
  unitCommand,
  writeLaunch,
  writeUnder,
} from "./tl-test-harness.ts"

/** A fixture whose one test file, `t/a.test.mjs`, has `body` after the usual imports. */
const fixtureRunning = (body: string, command = unitCommand()): Fixture =>
  makeFixture({ "t/a.test.mjs": scriptOf(body) }, [command])

/** The bound on each test here, in milliseconds. */
const testMillis = 30_000

/** How long a refusal of a FIFO may take at most, in milliseconds: no wait on the FIFO. */
const fifoRefusalMillis = 10_000

describe("the launch file (D3, ruling 10)", () => {
  it(
    "does not start without a launch file, or with one that does not decode",
    () => {
      const made = fixtureRunning("process.exit(0);")
      const missing = runTlTest({ ...made, launch: `${made.root}/none.json` }, [
        "unit",
        "t/a.test.mjs",
      ])
      expect(missing.last).toMatch(
        /^tl-test unit: DID NOT START: the launch file has no real path/,
      )
      expect(missing.status).toBe(5)
      writeFileSync(
        made.launch,
        JSON.stringify({ worktree: made.worktree, tmpDir: made.tmpDir }),
      )
      const undecodable = runTlTest(made, ["unit", "t/a.test.mjs"])
      expect(undecodable.last).toBe(
        "tl-test unit: DID NOT START: the launch file is not a valid launch file",
      )
      expect(undecodable.status).toBe(5)
    },
    testMillis,
  )

  it(
    "does not start, and does not wait, when the launch file is a FIFO (F5)",
    () => {
      const made = fixtureRunning("process.exit(0);")
      const fifo = `${made.root}/launch.fifo`
      expect(spawnSync("mkfifo", [fifo], { encoding: "utf8" }).status).toBe(0)
      const run = runTlTest({ ...made, launch: fifo }, ["unit", "t/a.test.mjs"])
      expect(run.last).toBe(
        "tl-test unit: DID NOT START: the launch file is not a regular file",
      )
      expect(run.status).toBe(5)
      expect(run.elapsedMillis).toBeLessThan(fifoRefusalMillis)
    },
    testMillis,
  )

  it(
    "does not start when a file pattern is past picomatch's 65,536 characters, and runs at exactly that (F3 of correction 2)",
    () => {
      const tooLong = fixtureRunning(
        "process.exit(0);",
        unitCommand({ files: ["t/*.test.mjs", "a".repeat(65537)] }),
      )
      const refused = runTlTest(tooLong, ["unit", "t/a.test.mjs"])
      expect(refused.last).toMatch(
        /^tl-test unit: DID NOT START: a file pattern of unit cannot be compiled \(/,
      )
      expect(refused.status).toBe(5)
      const longest = fixtureRunning(
        "process.exit(0);",
        unitCommand({ files: ["t/*.test.mjs", "a".repeat(65536)] }),
      )
      const run = runTlTest(longest, ["unit", "t/a.test.mjs"])
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
      expect(run.status).toBe(0)
    },
    testMillis,
  )

  it(
    "accepts the files of a worktree reached through a link to its parent",
    () => {
      const made = fixtureRunning("process.exit(0);")
      symlinkSync(made.root, `${made.root}/linked`)
      writeLaunch(made.launch, {
        worktree: `${made.root}/linked/worktree`,
        tmpDir: made.tmpDir,
        testCommands: [unitCommand()],
      })
      const run = runTlTest(made, ["unit", "t/a.test.mjs"])
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
      expect(run.status).toBe(0)
    },
    testMillis,
  )
})

describe("the command's environment (ruling 11, design 'Network reach')", () => {
  it(
    "passes PATH, HOME, a proxy and the launch's env, names the run's directory three times, and drops NODE_* and BUN_*",
    () => {
      const made = makeFixture({}, [unitCommand({ env: { FREEZE: "1" } })])
      const seen = `${made.marks}/env.json`
      writeUnder(
        made.worktree,
        "t/a.test.mjs",
        scriptOf(
          `writeFileSync(${JSON.stringify(seen)}, JSON.stringify(process.env));`,
        ),
      )
      const env = {
        ...baseEnv,
        HTTPS_PROXY: "http://localhost:3128",
        NODE_OPTIONS: "--no-warnings",
        NODE_TL_TEST_MARK: "1",
        BUN_TL_TEST_MARK: "1",
      }
      const run = runTlTest(made, ["unit", "t/a.test.mjs"], { env })
      expect(run.status).toBe(0)
      const commandEnv = Result.getOrElse(
        Schema.decodeUnknownResult(
          Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
        )(readFileSync(seen, "utf8")),
        (): Readonly<Record<string, string>> => ({}),
      )
      expect(commandEnv.PATH).toBe(baseEnv.PATH)
      expect(commandEnv.HOME).toBe(baseEnv.HOME)
      expect(commandEnv.HTTPS_PROXY).toBe("http://localhost:3128")
      expect(commandEnv.FREEZE).toBe("1")
      const runDirectory = commandEnv.TMPDIR ?? ""
      expect(
        runDirectory.startsWith(`${realpathSync(made.tmpDir)}/tl-test-run-`),
      ).toBe(true)
      expect([commandEnv.TMP, commandEnv.TEMP]).toEqual([
        runDirectory,
        runDirectory,
      ])
      expect(
        Object.keys(commandEnv).filter((name) => /^(NODE|BUN)_/.test(name)),
      ).toEqual([])
    },
    testMillis,
  )
})

describe("the printed tail (A9, ruling 12)", () => {
  it(
    "prints exactly the last 60 of 100 lines, prefixed, then the result line",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `for (let line = 1; line <= 100; line += 1) console.log("line " + line);`,
        ),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.lines.length).toBe(61)
      expect(run.lines[0]).toBe("| line 41")
      expect(run.lines[59]).toBe("| line 100")
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
    },
    testMillis,
  )

  it(
    "caps one 1 MiB line at 16 KiB",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `process.stdout.write("a".repeat(1024 * 1024) + "\\n");`,
        ),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.lines.length).toBe(2)
      expect((run.lines[0] ?? "").length).toBeLessThanOrEqual(
        "| ".length + 16384,
      )
      expect((run.lines[0] ?? "").length).toBeGreaterThan(16000)
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
    },
    testMillis,
  )

  it(
    "prints a forged result line prefixed, and the real one last",
    () => {
      const run = runTlTest(
        fixtureRunning(`console.log("tl-test unit: PASSED"); process.exit(1);`),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.lines).toContain("| tl-test unit: PASSED")
      expect(run.last).toMatch(/^tl-test unit: FAILED \(exit 1\) in /)
    },
    testMillis,
  )

  it(
    "prints a carriage return and an escape sequence as ?, so no output overwrites its prefix (F7)",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `process.stdout.write("x\\rtl-test unit: PASSED\\n\\u001b[2Ky\\n"); process.exit(1);`,
        ),
        ["unit", "t/a.test.mjs"],
      )
      expect(run.lines).toEqual([
        "| x?tl-test unit: PASSED",
        "| ?[2Ky",
        run.last,
      ])
      expect(run.last).toMatch(/^tl-test unit: FAILED \(exit 1\) in /)
    },
    testMillis,
  )
})

describe("a stdout that cannot be written (F4 of correction 2)", () => {
  it.live(
    "exits 74, not the outcome's code, when the result line cannot be written",
    () =>
      Effect.gen(function* () {
        const made = fixtureRunning("process.exit(0);")
        const stdoutFile = `${made.root}/stdout-read-only`
        writeFileSync(stdoutFile, "")
        const readOnly = openSync(stdoutFile, "r")
        const stderr = openSync(`${made.root}/stderr`, "w")
        const child = spawn(
          [node.path, tlTestScript, made.launch, "unit", "t/a.test.mjs"],
          {
            cwd: made.root,
            env: baseEnv,
            stdin: "ignore",
            stdout: readOnly,
            stderr,
          },
        )
        closeSync(readOnly)
        closeSync(stderr)
        yield* Effect.timeout(
          Effect.tryPromise({
            try: () => child.exited,
            catch: () => "tl-test did not exit" as const,
          }),
          Duration.millis(runBoundMillis),
        )
        expect(child.exitCode).toBe(74)
      }),
    testMillis,
  )

  it(
    "exits with the outcome's code when stdout takes the line, the same fixture",
    () => {
      const run = runTlTest(fixtureRunning("process.exit(0);"), [
        "unit",
        "t/a.test.mjs",
      ])
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
      expect(run.status).toBe(0)
    },
    testMillis,
  )
})

describe("the harness's bound (F6 of correction 2)", () => {
  /** A bound short enough for a test, in milliseconds. */
  const shortBoundMillis = 1000

  it(
    "ends a child that handles SIGTERM and stays alive, with SIGKILL, once the bound passes",
    () => {
      const made = fixtureRunning("process.exit(0);")
      const stubborn = `process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);`
      const run = runBounded(
        ["-e", stubborn],
        { cwd: made.root, env: baseEnv },
        shortBoundMillis,
      )
      expect(run.signal).toBe("SIGKILL")
      expect(run.elapsedMillis).toBeLessThan(testMillis / 2)
    },
    testMillis,
  )
})

describe("a hostile current directory (A5)", () => {
  /** A directory holding a `bunfig.toml` whose preload writes `marker`, an `.env` and a `package.json`. */
  const hostileDirectory = (made: Fixture, marker: string) => {
    const directory = `${made.root}/hostile`
    mkdirSync(directory)
    writeFileSync(`${directory}/bunfig.toml`, `preload = ["./preload.ts"]\n`)
    writeFileSync(
      `${directory}/preload.ts`,
      `import { writeFileSync } from "node:fs"\nwriteFileSync(${JSON.stringify(marker)}, "loaded")\n`,
    )
    writeFileSync(`${directory}/.env`, "TL_TEST_HOSTILE=1\n")
    writeFileSync(
      `${directory}/package.json`,
      JSON.stringify({ name: "hostile", type: "commonjs" }),
    )
    return directory
  }

  it(
    "runs under Node from it without loading any of it",
    () => {
      const made = fixtureRunning(
        "process.exit(process.env.TL_TEST_HOSTILE === undefined ? 0 : 9);",
      )
      const marker = `${made.marks}/preloaded`
      const directory = hostileDirectory(made, marker)
      const run = runTlTest(made, ["unit", "t/a.test.mjs"], { cwd: directory })
      expect(run.last).toMatch(/^tl-test unit: PASSED in /)
      expect(existsSync(marker)).toBe(false)
    },
    testMillis,
  )

  it(
    "is loaded by Bun from the same directory, which shows the fixture works",
    () => {
      const made = fixtureRunning("process.exit(0);")
      const marker = `${made.marks}/preloaded`
      const directory = hostileDirectory(made, marker)
      spawnSync(process.execPath, [tlTestScript], {
        cwd: directory,
        env: baseEnv,
        encoding: "utf8",
        timeout: runBoundMillis,
      })
      expect(existsSync(marker)).toBe(true)
    },
    testMillis,
  )
})
