// What a `tl-test` run prints: the output's tail, a forged result line, control
// characters, an unwritable stdout and a hostile current directory.
// Split from tl-test-launch.test.ts; its full header is in
// tl-test-launch.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Duration, Effect } from "effect"
import { spawn } from "bun"
import { spawnSync } from "node:child_process"
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  writeFileSync,
} from "node:fs"
import {
  baseEnv,
  node,
  runBoundMillis,
  tlTestScript,
} from "./tl-test-environment.ts"
import { type Fixture } from "./tl-test-fixture.ts"
import { runTlTest } from "./tl-test-running.ts"
import { fixtureRunning, testMillis } from "./tl-test-launch-fixtures.ts"

describe("the printed tail (A9, ruling 12)", () => {
  it(
    "prints exactly the last 60 of 100 lines, prefixed, then the result line",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `for (let line = 1; line <= 100; line += 1) console.log("line " + ` +
            `line);`,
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
    "prints a carriage return and an escape sequence as ?, so no output " +
      "overwrites its prefix (F7)",
    () => {
      const run = runTlTest(
        fixtureRunning(
          `process.stdout.write("x\\rtl-test unit: ` +
            `PASSED\\n\\u001b[2Ky\\n"); process.exit(1);`,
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
    "exits with the outcome's code when stdout takes the line, the same " +
      "fixture",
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

describe("a hostile current directory (A5)", () => {
  /** A directory holding a `bunfig.toml` whose preload writes `marker`, an
   * `.env` and a `package.json`. */
  const hostileDirectory = (made: Fixture, marker: string) => {
    const directory = `${made.root}/hostile`
    mkdirSync(directory)
    writeFileSync(`${directory}/bunfig.toml`, `preload = ["./preload.ts"]\n`)
    writeFileSync(
      `${directory}/preload.ts`,
      `import { writeFileSync } from ` +
        `"node:fs"\nwriteFileSync(${JSON.stringify(marker)}, "loaded")\n`,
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
