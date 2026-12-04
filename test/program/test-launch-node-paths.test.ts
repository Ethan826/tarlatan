// Finding Node for a test launch: through a PATH entry relative to tarlatan,
// refusing a version that passes the read's bound as `NodeUnusable`,
// refusing one under a writable path and refusing `tl-test.ts` itself.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { realpathSync, writeFileSync } from "node:fs"
import {
  NodeUnusable,
  TestLaunchPathRefused,
} from "../../src/domain/test-commands.ts"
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
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  directory,
  executable,
  neverCalled,
  shCommand,
  versionAnswering,
} from "./test-launch-fixtures.ts"
import { implementWith, refusedWith } from "./test-launch-refusals-fixtures.ts"

/** Makes `<root>/src/facade/tl-test.ts` and returns its real path. */
const plantedScript = (root: string) => {
  directory(root)
  directory(`${root}/src`)
  directory(`${root}/src/facade`)
  writeFileSync(`${root}/src/facade/tl-test.ts`, "")
  return realpathSync(`${root}/src/facade/tl-test.ts`)
}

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
    const bound =
      `${node} printed more than the ${String(maxVersionBytes)} bytes kept ` +
      `and exited with code ${String(loudExit)}`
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

/**
 * A Node under a granted cache path is refused before it is run (review finding
 * F1).
 */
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

describe("Node, tl-test.ts and tarlatan's root (ruling 4)", () => {
  it.effect(
    "finds the only Node through a PATH entry relative to tarlatan's " +
      "working directory (correction 3, F3)",
    () => withHarness({}, findsRelativeNodeFromWorkingDirectory),
  )
  it.effect(
    "refuses a Node whose version passes the read's bound as " +
      "NodeUnusable, with no signal and no launch (dogfood-16)",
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
