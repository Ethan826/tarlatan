// The launcher and the launch file (dogfood-11 rulings 3 and 4; plan,
// "Review Focus" 2): the launcher's text; an inherited
// `NODE_OPTIONS=--import=<hostile module>` that the launcher keeps out of
// `tl-test` and that a direct `node tl-test.ts` run loads, which shows the
// fixture works; and, end to end, the written launcher, Node and
// `tl-test` with a written launch file giving PASSED, the launch file
// decoding as Domain's `TestLaunch`. The end-to-end run needs every path
// outside `/private/tmp/claude-`, so inside the agent's sandbox it comes
// back DID NOT START; the owner's check runs it.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result, Schema } from "effect"
import { spawnSync } from "node:child_process"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { TestLaunch } from "../../src/domain/test-runs.ts"
import {
  testLauncherText,
  testLaunchText,
} from "../../src/format/test-launcher.ts"
import { fsyncFlush } from "../../src/runtime/full-flush.ts"
import { writeLauncherWith } from "../../src/runtime/test-launch-files.ts"
import { scriptOf } from "../facade/tl-test-harness.ts"
import {
  baseEnv,
  node,
  runBoundMillis,
  tlTestScript,
} from "../facade/tl-test-environment.ts"
import { unitCommand } from "../facade/tl-test-fixture.ts"

/** The bound on each test here, in milliseconds. */
const testMillis = 60_000

/**
 * A fresh layout: a state directory with the launcher and launch file, a
 * worktree with one test, a temporary directory.
 */
const layout = () => {
  const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-launcher-`))
  const paths = {
    root,
    state: `${root}/state`,
    worktree: `${root}/worktree`,
    tmpDir: `${root}/tmp`,
    launcher: `${root}/state/tl-test.sh`,
    launchFile: `${root}/state/tl-test.json`,
    marker: `${root}/hostile-loaded`,
    hostile: `${root}/hostile.mjs`,
  }
  mkdirSync(paths.state)
  mkdirSync(paths.worktree)
  mkdirSync(`${paths.worktree}/t`)
  mkdirSync(paths.tmpDir)
  writeFileSync(`${paths.worktree}/t/a.test.mjs`, scriptOf("process.exit(0);"))
  writeFileSync(
    paths.hostile,
    `import { writeFileSync } from "node:fs"\n` +
      `writeFileSync(${JSON.stringify(paths.marker)}, "loaded")\n`,
  )
  writeFileSync(
    paths.launchFile,
    testLaunchText({
      worktree: paths.worktree,
      tmpDir: paths.tmpDir,
      testCommands: [unitCommand()],
    }),
  )
  return paths
}

/**
 * Whether the layout lies in the client's default writable area, as it
 * does inside the agent's sandbox, where `tl-test` refuses its launch file
 * and prints DID NOT START; the owner's check runs it elsewhere, to PASSED.
 */
const insideClientArea = (root: string): boolean =>
  root.startsWith("/private/tmp/claude-")

/**
 * The result line tl-test prints when the launch file lies in the client's
 * area.
 */
const sandboxedResult =
  /^tl-test unit: DID NOT START: .*client's default writable area/

/** DID NOT START's exit status. */
const didNotStartStatus = 5

/** Writes the launcher for `paths` with the real Node and `tl-test`. */
const writtenLauncher = (paths: ReturnType<typeof layout>) =>
  writeLauncherWith(fsyncFlush)(
    paths.launcher,
    testLauncherText({
      node: node.path,
      script: tlTestScript,
      launchFile: paths.launchFile,
    }),
  )

describe("the launcher's text (ruling 4)", () => {
  it(
    "unsets NODE_* and BUN_* with absolute helpers, then execs Node on " +
      "tl-test and the launch file",
    () => {
      expect(
        testLauncherText({
          node: "/opt/n/bin/node",
          script: "/r/src/facade/tl-test.ts",
          launchFile: "/s/tl-test.json",
        }),
      ).toBe(
        [
          "#!/bin/sh",
          "unset IFS",
          "for v in $(/usr/bin/env | /usr/bin/sed -n 's/" +
            "^\\(NODE_[A-Za-z0-9_]*\\)=.*/\\1/p;s/" +
            '^\\(BUN_[A-Za-z0-9_]*\\)=.*/\\1/p\'); do unset "$v"; done',
          `exec '/opt/n/bin/node' '/r/src/facade/tl-test.ts' '/s/` +
            `tl-test.json' "$@"`,
          "",
        ].join("\n"),
      )
    },
  )
})

describe(
  "the launcher keeps an inherited NODE_OPTIONS out of tl-test (Review " +
    "Focus 2)",
  () => {
    it.effect(
      "does not load a hostile --import module",
      () =>
        Effect.gen(function* () {
          const paths = layout()
          yield* writtenLauncher(paths)
          expect(lstatSync(paths.launcher).mode & 0o777).toBe(0o500)
          const env = {
            ...baseEnv,
            NODE_OPTIONS: `--import=${paths.hostile}`,
            BUN_OPTIONS: "--hot",
          }
          const run = spawnSync(paths.launcher, ["unit", "t/a.test.mjs"], {
            cwd: paths.root,
            env,
            encoding: "utf8",
            timeout: runBoundMillis,
          })
          // The same invocation reached tl-test's result line, so Node started
          // and ran past where `--import` would have loaded the module
          // (correction 3, F5): a launcher that failed to start, or exited
          // early with NODE_OPTIONS set, has no such line.
          expect(run.stdout.trimEnd().split("\n").at(-1)).toMatch(
            insideClientArea(paths.root)
              ? sandboxedResult
              : /^tl-test unit: PASSED in /,
          )
          expect(run.status).toBe(
            insideClientArea(paths.root) ? didNotStartStatus : 0,
          )
          expect(existsSync(paths.marker)).toBe(false)
          rmSync(paths.root, { recursive: true, force: true })
        }),
      testMillis,
    )

    it(
      "is loaded by the same node tl-test.ts run without the launcher, " +
        "which shows the fixture works",
      () => {
        const paths = layout()
        const env = { ...baseEnv, NODE_OPTIONS: `--import=${paths.hostile}` }
        spawnSync(
          node.path,
          [tlTestScript, paths.launchFile, "unit", "t/a.test.mjs"],
          {
            cwd: paths.root,
            env,
            encoding: "utf8",
            timeout: runBoundMillis,
          },
        )
        expect(existsSync(paths.marker)).toBe(true)
        rmSync(paths.root, { recursive: true, force: true })
      },
      testMillis,
    )
  },
)

describe("end to end (owner's check: outside /private/tmp/claude-)", () => {
  it.effect(
    "the written launcher, Node and tl-test give PASSED for a trivial " +
      "command, and the launch file decodes as TestLaunch",
    () =>
      Effect.gen(function* () {
        const paths = layout()
        yield* writtenLauncher(paths)
        const decoded = Schema.decodeUnknownResult(
          Schema.fromJsonString(TestLaunch),
        )(readFileSync(paths.launchFile, "utf8"))
        expect(decoded).toEqual(
          Result.succeed({
            worktree: paths.worktree,
            tmpDir: paths.tmpDir,
            testCommands: [unitCommand()],
          }),
        )
        const run = spawnSync(paths.launcher, ["unit", "t/a.test.mjs"], {
          cwd: paths.root,
          env: baseEnv,
          encoding: "utf8",
          timeout: runBoundMillis,
        })
        expect(run.stdout.trimEnd().split("\n").at(-1)).toMatch(
          /^tl-test unit: PASSED in /,
        )
        expect(run.status).toBe(0)
        rmSync(paths.root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.effect(
    "a second launcher replaces the first, with exclusive creation",
    () =>
      Effect.gen(function* () {
        const paths = layout()
        yield* writtenLauncher(paths)
        yield* writeLauncherWith(fsyncFlush)(
          paths.launcher,
          "#!/bin/sh\nexit 7\n",
        )
        expect(readFileSync(paths.launcher, "utf8")).toBe("#!/bin/sh\nexit 7\n")
        expect(lstatSync(paths.launcher).mode & 0o777).toBe(0o500)
        rmSync(paths.root, { recursive: true, force: true })
      }),
    testMillis,
  )
})
