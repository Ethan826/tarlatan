// `tl-test` end to end under Node (dogfood-10, plan Task 1.4), split from
// tl-test.test.ts (review finding F11): the launch file's failures, a
// FIFO in its place (F5), a worktree reached through a linked parent, the
// command's environment, the printed tail with its unsafe characters
// (F7), and a hostile current directory that Bun would load and Node does
// not.
import { describe, expect, it } from "@effect/vitest"
import { Result, Schema } from "effect"
import { spawnSync } from "node:child_process"
import { readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs"
import { scriptOf } from "./tl-test-harness.ts"
import { baseEnv } from "./tl-test-environment.ts"
import {
  makeFixture,
  unitCommand,
  writeLaunch,
  writeUnder,
} from "./tl-test-fixture.ts"
import { runBounded, runTlTest } from "./tl-test-running.ts"
import { fixtureRunning, testMillis } from "./tl-test-launch-fixtures.ts"

/** How long a refusal of a FIFO may take at most, in milliseconds: no wait on
 * the FIFO. */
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
        "tl-test unit: DID NOT START: the launch file is not a valid launch " +
          "file",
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
    "does not start when a file pattern is past picomatch's 65,536 " +
      "characters, and runs at exactly that (F3 of correction 2)",
    () => {
      const tooLong = fixtureRunning(
        "process.exit(0);",
        unitCommand({ files: ["t/*.test.mjs", "a".repeat(65537)] }),
      )
      const refused = runTlTest(tooLong, ["unit", "t/a.test.mjs"])
      expect(refused.last).toMatch(
        new RegExp(
          /^tl-test unit: DID NOT START: /.source +
            /a file pattern of unit cannot be compiled \(/.source,
        ),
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

describe(
  "the command's environment (ruling 11, design 'Network " + "reach')",
  () => {
    it(
      "passes PATH, HOME, a proxy and the launch's env, names the run's " +
        "directory three times, and drops NODE_* and BUN_*",
      () => {
        const made = makeFixture({}, [unitCommand({ env: { FREEZE: "1" } })])
        const seen = `${made.marks}/env.json`
        writeUnder(
          made.worktree,
          "t/a.test.mjs",
          scriptOf(
            `writeFileSync(${JSON.stringify(seen)}, ` +
              `JSON.stringify(process.env));`,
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
  },
)

describe("the harness's bound (F6 of correction 2)", () => {
  /** A bound short enough for a test, in milliseconds. */
  const shortBoundMillis = 1000

  it(
    "ends a child that handles SIGTERM and stays alive, with SIGKILL, once " +
      "the bound passes",
    () => {
      const made = fixtureRunning("process.exit(0);")
      const stubborn =
        `process.on("SIGTERM", () => {}); setInterval(() => ` + `{}, 1000);`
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
