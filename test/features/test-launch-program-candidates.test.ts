// `checkWritablePaths`, `programCandidates`, `nodeCandidates` and
// `nodeVersionVerdict`: where a program or Node is looked for, relative and
// empty PATH entries included, and which Node versions are accepted.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { it, expect, describe } from "@effect/vitest"
import {
  realpathSync,
  mkdtempSync,
  mkdirSync,
  symlinkSync,
  rmSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { checkWritablePaths } from "../../src/features/test-launch-writable.ts"
import {
  programCandidates,
  nodeCandidates,
  nodeVersionVerdict,
} from "../../src/features/test-launch-node.ts"
import { diskProbe } from "../../src/runtime/test-paths.ts"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"
import { Result, Option } from "effect"
import {
  WritablePathRefused,
  NodeUnusable,
} from "../../src/domain/test-commands.ts"

describe("checkWritablePaths (A2, D4; ruling 2)", () => {
  it(
    "on the disk: a child of a ~/.cache that is itself a link to " +
      "~/.claude is refused (review finding F2)",
    () => {
      const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-writable-`))
      mkdirSync(`${root}/.claude`)
      mkdirSync(`${root}/.claude/hooks`)
      symlinkSync(`${root}/.claude`, `${root}/.cache`)
      expect(
        checkWritablePaths(
          [`${root}/.cache/hooks`],
          root,
          diskProbe.realPath,
          diskIdentity,
        ),
      ).toEqual(
        Result.fail(
          new WritablePathRefused({
            path: `${root}/.cache/hooks`,
            reason:
              `has the real path ${root}/.claude/hooks, ` +
              "which does not lie strictly under a cache root",
          }),
        ),
      )
      rmSync(root, { recursive: true, force: true })
    },
  )
})

describe("programCandidates (design 'Preflight'; ruling 7)", () => {
  it(
    "keeps an absolute program, resolves a relative path from the " +
      "worktree, and searches PATH's directories",
    () => {
      expect(
        programCandidates("/usr/bin/env", Option.some("/bin"), "/w"),
      ).toEqual(["/usr/bin/env"])
      expect(programCandidates("bin/run", Option.some("/bin"), "/w")).toEqual([
        "/w/bin/run",
      ])
      expect(programCandidates("vitest", Option.some("/a:/b"), "/w")).toEqual([
        "/a/vitest",
        "/b/vitest",
      ])
      expect(programCandidates("vitest", Option.none(), "/w")).toEqual([])
    },
  )

  it(
    "resolves a relative or empty PATH entry from the worktree, never " +
      "from tarlatan's directory (correction 2, F3)",
    () => {
      expect(
        programCandidates(
          "vitest",
          Option.some("node_modules/.bin:/usr/bin"),
          "/w",
        ),
      ).toEqual(["/w/node_modules/.bin/vitest", "/usr/bin/vitest"])
      expect(programCandidates("vitest", Option.some("/a::rel"), "/w")).toEqual(
        ["/a/vitest", "/w/vitest", "/w/rel/vitest"],
      )
    },
  )
})

describe("nodeCandidates (ruling 4; correction 3, F3)", () => {
  it(
    "resolves a relative or empty PATH entry from tarlatan's working " +
      "directory, never from the worktree",
    () => {
      expect(
        nodeCandidates(Option.some("/a::tools/bin:/b"), "/Users/o/cwd"),
      ).toEqual([
        "/a/node",
        "/Users/o/cwd/node",
        "/Users/o/cwd/tools/bin/node",
        "/b/node",
      ])
      expect(nodeCandidates(Option.none(), "/Users/o/cwd")).toEqual([])
    },
  )
})

describe("nodeVersionVerdict (ruling 4)", () => {
  it("accepts Node 26 and later", () => {
    expect(nodeVersionVerdict("/n", 0, "v26.0.0\n")).toEqual(Result.succeed(26))
    expect(nodeVersionVerdict("/n", 0, "v27.1.2\n")).toEqual(Result.succeed(27))
  })

  it.each([
    ["Node 25", 0, "v25.9.9\n"],
    ["a failed read", 1, "v26.0.0\n"],
    ["output that is not a version", 0, "1.3.6\n"],
  ])("refuses %s", (_name, exitCode, stdout) => {
    expect(Result.isFailure(nodeVersionVerdict("/n", exitCode, stdout))).toBe(
      true,
    )
    expect(
      Result.getFailure(nodeVersionVerdict("/n", exitCode, stdout)),
    ).toEqual(
      Option.some(
        new NodeUnusable({
          reason: `/n --version printed ${stdout.trim()}, not Node 26 or later`,
        }),
      ),
    )
  })
})
