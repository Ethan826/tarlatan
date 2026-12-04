// The pure decisions of a launch with test commands (dogfood-11 rulings
// 2, 4, 6 and 7): `writablePaths` against the cache roots as written and
// as real paths, where a program is looked for, Node's version, the
// paths a launch refuses, and the client environment with test commands.
import { describe, expect, it } from "@effect/vitest"
import { Option, Record, Result } from "effect"
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import {
  type IdentityLookup,
  sameIdentity,
} from "../../src/domain/path-containment.ts"
import {
  NodeUnusable,
  TestLaunchPathRefused,
  WritablePathRefused,
} from "../../src/domain/test-commands.ts"
import {
  clientEnvironment,
  reviewerEnvironment,
  testingEnvironment,
} from "../../src/features/client-environment.ts"
import {
  checkWritablePaths,
  launchPathRefusal,
  nodeCandidates,
  nodeVersionVerdict,
  programCandidates,
  type RealPathLookup,
} from "../../src/features/test-launch.ts"
import { diskIdentity } from "../../src/runtime/test-launch-files.ts"
import { diskProbe } from "../../src/runtime/test-paths.ts"

const home = "/Users/o"

/** A lookup over a table of links: a path resolves to its entry, else to itself. */
const linking =
  (links: Readonly<Record<string, string>>): RealPathLookup =>
  (path) =>
    Option.some(links[path] ?? path)

const asWritten = linking({})

/** Every text an identity was handed out for, its index the inode: one text, one identity. */
const identified: Array<string> = []

/** The inode of a text, handed out on first use. */
const inodeOf = (text: string): number => {
  const found = identified.indexOf(text)
  if (found >= 0) return found
  identified.push(text)
  return identified.length - 1
}

/**
 * An identity lookup in which every path exists and two paths are one
 * entry when `spelled` gives them one text: by default only equal texts
 * are, so containment by identity adds nothing to containment by text.
 */
const byText =
  (spelled: (path: string) => string = (path) => path): IdentityLookup =>
  (path) =>
    Option.some({ device: 1n, inode: BigInt(inodeOf(spelled(path))) })

/** An identity lookup in which nothing exists: only text decides. */
const noIdentity: IdentityLookup = () => Option.none()

/** The spelling that rewrites the prefix `alias` to `target`, as macOS's Data volume does. */
const aliasing =
  (alias: string, target: string) =>
  (path: string): string =>
    path === alias || path.startsWith(`${alias}/`)
      ? `${target}${path.slice(alias.length)}`
      : path

/** macOS's alias of the root volume's firmlinked directories. */
const dataVolume = "/System/Volumes/Data"

describe("checkWritablePaths (A2, D4; ruling 2)", () => {
  it("accepts paths under ~/.cache and ~/Library/Caches and returns their real paths", () => {
    const lookup = linking({
      "/Users/o": "/Volumes/u",
      "/Users/o/.cache/bun": "/Volumes/u/.cache/bun",
      "/Users/o/Library/Caches/x": "/Volumes/u/Library/Caches/x",
    })
    expect(
      checkWritablePaths(
        ["/Users/o/.cache/bun", "/Users/o/Library/Caches/x"],
        home,
        lookup,
        byText(),
      ),
    ).toEqual(
      Result.succeed(["/Volumes/u/.cache/bun", "/Volumes/u/Library/Caches/x"]),
    )
  })

  it("refuses a child of ~/.cache when ~/.cache itself is a link to ~/.claude (review finding F2)", () => {
    const lookup = linking({
      "/Users/o/.cache": "/Users/o/.claude",
      "/Users/o/.cache/hooks": "/Users/o/.claude/hooks",
    })
    expect(
      checkWritablePaths(["/Users/o/.cache/hooks"], home, lookup, byText()),
    ).toEqual(
      Result.fail(
        new WritablePathRefused({
          path: "/Users/o/.cache/hooks",
          reason:
            "has the real path /Users/o/.claude/hooks, which does not lie strictly under a cache root",
        }),
      ),
    )
  })

  it("refuses a child of a cache root that links elsewhere, even to another cache root's place", () => {
    const lookup = linking({
      "/Users/o/.cache": "/Volumes/c",
      "/Users/o/.cache/bun": "/Volumes/c/bun",
    })
    expect(
      Result.isFailure(
        checkWritablePaths(["/Users/o/.cache/bun"], home, lookup, byText()),
      ),
    ).toBe(true)
  })

  it("refuses every entry when the home directory has no real path", () => {
    const lookup: RealPathLookup = (path) =>
      path === home ? Option.none() : Option.some(path)
    expect(
      Result.isFailure(
        checkWritablePaths(["/Users/o/.cache/bun"], home, lookup, byText()),
      ),
    ).toBe(true)
  })

  it.each([
    ["~/.cache itself", "/Users/o/.cache", "is a cache root itself"],
    ["~/.config", "/Users/o/.config", "does not lie under"],
    ["~/.zshrc", "/Users/o/.zshrc", "does not lie under"],
    [
      "a sibling sharing the prefix",
      "/Users/o/.cache-x/y",
      "does not lie under",
    ],
  ])("refuses %s", (_name, path, reason) => {
    const refused = checkWritablePaths([path], home, asWritten, byText())
    expect(Result.isFailure(refused)).toBe(true)
    Result.match(refused, {
      onSuccess: () => undefined,
      onFailure: (failure) => {
        expect(failure.path).toBe(path)
        expect(failure.reason).toContain(reason)
      },
    })
  })

  it("refuses a link under ~/.cache to ~/.claude, which passes as written", () => {
    const lookup = linking({
      "/Users/o/.cache/hooks": "/Users/o/.claude/hooks",
    })
    expect(
      checkWritablePaths(["/Users/o/.cache/hooks"], home, lookup, byText()),
    ).toEqual(
      Result.fail(
        new WritablePathRefused({
          path: "/Users/o/.cache/hooks",
          reason:
            "has the real path /Users/o/.claude/hooks, which does not lie strictly under a cache root",
        }),
      ),
    )
    expect(
      checkWritablePaths(["/Users/o/.cache/hooks"], home, asWritten, byText()),
    ).toEqual(Result.succeed(["/Users/o/.cache/hooks"]))
  })

  it("refuses a path outside the roots as written whose real path is inside", () => {
    const lookup = linking({ "/Users/o/work/cache": "/Users/o/.cache/work" })
    expect(
      Result.isFailure(
        checkWritablePaths(["/Users/o/work/cache"], home, lookup, byText()),
      ),
    ).toBe(true)
  })

  it("refuses a path with no real path, and refuses all when one entry is refused", () => {
    const none: RealPathLookup = () => Option.none()
    expect(
      Result.isFailure(
        checkWritablePaths(["/Users/o/.cache/bun"], home, none, byText()),
      ),
    ).toBe(true)
    expect(
      Result.isFailure(
        checkWritablePaths(
          ["/Users/o/.cache/bun", "/Users/o/.config"],
          home,
          asWritten,
          byText(),
        ),
      ),
    ).toBe(true)
  })

  it("on the disk: a link under the cache root to a directory outside it is refused, a real directory accepted", () => {
    const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-writable-`))
    mkdirSync(`${root}/.cache`)
    mkdirSync(`${root}/.cache/bun`)
    mkdirSync(`${root}/.claude`)
    symlinkSync(`${root}/.claude`, `${root}/.cache/claude`)
    expect(
      checkWritablePaths(
        [`${root}/.cache/bun`],
        root,
        diskProbe.realPath,
        diskIdentity,
      ),
    ).toEqual(Result.succeed([`${root}/.cache/bun`]))
    expect(
      Result.isFailure(
        checkWritablePaths(
          [`${root}/.cache/claude`],
          root,
          diskProbe.realPath,
          diskIdentity,
        ),
      ),
    ).toBe(true)
    rmSync(root, { recursive: true, force: true })
  })

  it("on the disk: a child of a ~/.cache that is itself a link to ~/.claude is refused (review finding F2)", () => {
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
          reason: `has the real path ${root}/.claude/hooks, which does not lie strictly under a cache root`,
        }),
      ),
    )
    rmSync(root, { recursive: true, force: true })
  })
})

describe("programCandidates (design 'Preflight'; ruling 7)", () => {
  it("keeps an absolute program, resolves a relative path from the worktree, and searches PATH's directories", () => {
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
  })

  it("resolves a relative or empty PATH entry from the worktree, never from tarlatan's directory (correction 2, F3)", () => {
    expect(
      programCandidates(
        "vitest",
        Option.some("node_modules/.bin:/usr/bin"),
        "/w",
      ),
    ).toEqual(["/w/node_modules/.bin/vitest", "/usr/bin/vitest"])
    expect(programCandidates("vitest", Option.some("/a::rel"), "/w")).toEqual([
      "/a/vitest",
      "/w/vitest",
      "/w/rel/vitest",
    ])
  })
})

describe("nodeCandidates (ruling 4; correction 3, F3)", () => {
  it("resolves a relative or empty PATH entry from tarlatan's working directory, never from the worktree", () => {
    expect(
      nodeCandidates(Option.some("/a::tools/bin:/b"), "/Users/o/cwd"),
    ).toEqual([
      "/a/node",
      "/Users/o/cwd/node",
      "/Users/o/cwd/tools/bin/node",
      "/b/node",
    ])
    expect(nodeCandidates(Option.none(), "/Users/o/cwd")).toEqual([])
  })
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

describe("launchPathRefusal (rulings 3 and 4)", () => {
  const valid = {
    protectedPaths: {
      Node: "/opt/homebrew/Cellar/node/26.6.0/bin/node",
      "tl-test's script": "/Users/o/tarlatan/src/facade/tl-test.ts",
      "tarlatan's root": "/Users/o/tarlatan",
      "the state directory": "/Users/o/state",
    },
    tarlatanRoot: "/Users/o/tarlatan",
    scratchRoot: "/Users/o/.tarlatan/scratch",
    worktree: "/Users/o/wt/dogfood",
    stateDir: "/Users/o/state",
    writablePaths: ["/Users/o/.cache/bun"],
    clientArea: "/private/tmp/claude-501",
    identityOf: byText(),
  }

  it("passes a valid layout", () => {
    expect(launchPathRefusal(valid)).toEqual(Option.none())
    expect(launchPathRefusal({ ...valid, identityOf: noIdentity })).toEqual(
      Option.none(),
    )
  })

  it.each([
    [
      "Node under the worktree",
      "Node",
      "/Users/o/wt/dogfood/bin/node",
      "lies in the worktree",
    ],
    [
      "tl-test.ts under the worktree",
      "tl-test's script",
      "/Users/o/wt/dogfood/t/src/facade/tl-test.ts",
      "lies in the worktree",
    ],
    [
      "tarlatan's root under the worktree",
      "tarlatan's root",
      "/Users/o/wt/dogfood/t",
      "lies in the worktree",
    ],
    [
      "Node under /private/tmp/claude-",
      "Node",
      "/private/tmp/claude-501/node",
      "lies in the client's default writable area",
    ],
    [
      "tl-test.ts under /private/tmp/claude-",
      "tl-test's script",
      "/private/tmp/claude-501/t/tl-test.ts",
      "lies in the client's default writable area",
    ],
    [
      "tarlatan's root under /private/tmp/claude-",
      "tarlatan's root",
      "/private/tmp/claude-501/t",
      "lies in the client's default writable area",
    ],
    [
      "Node under a writable path",
      "Node",
      "/Users/o/.cache/bun/node",
      "lies in a path the sandbox may write",
    ],
    [
      "tarlatan's root in the scratch directory",
      "tarlatan's root",
      "/Users/o/.tarlatan/scratch/t",
      "lies in a path the sandbox may write",
    ],
    [
      "an unplain Node",
      "Node",
      "/opt/node dir/node",
      "is not a plain absolute path",
    ],
  ])("refuses %s", (_name, role, path, reason) => {
    const paths = {
      ...valid,
      protectedPaths: { ...valid.protectedPaths, [role]: path },
    }
    expect(launchPathRefusal(paths)).toEqual(
      Option.some(new TestLaunchPathRefused({ role, path, reason })),
    )
  })

  it.each([
    [
      "in the client's area",
      "/private/tmp/claude-501/scratch",
      "lies in the client's default writable area",
    ],
    [
      "in the state directory",
      "/Users/o/state/scratch",
      "lies in the state directory",
    ],
    ["over the worktree", "/Users/o/wt", "overlaps the worktree"],
    [
      "in tarlatan's root (review finding F6)",
      "/Users/o/tarlatan/scratch",
      "lies in tarlatan's root",
    ],
  ])("refuses a scratch directory %s", (_name, scratchRoot, reason) => {
    expect(launchPathRefusal({ ...valid, scratchRoot })).toEqual(
      Option.some(
        new TestLaunchPathRefused({
          role: "the scratch directory",
          path: scratchRoot,
          reason,
        }),
      ),
    )
  })

  it.each([
    [
      "the worktree in tarlatan's root",
      "the worktree",
      { worktree: "/Users/o/tarlatan/wt" },
      "/Users/o/tarlatan/wt",
      "lies in tarlatan's root",
    ],
    [
      "the worktree in the state directory",
      "the worktree",
      { worktree: "/Users/o/state/wt" },
      "/Users/o/state/wt",
      "lies in the state directory",
    ],
    [
      "a writable path in tarlatan's root",
      "a writable path",
      { writablePaths: ["/Users/o/tarlatan/c"] },
      "/Users/o/tarlatan/c",
      "lies in tarlatan's root",
    ],
  ])(
    "refuses %s, whose denial would cover it (review finding F6)",
    (_name, role, override, path, reason) => {
      expect(launchPathRefusal({ ...valid, ...override })).toEqual(
        Option.some(new TestLaunchPathRefused({ role, path, reason })),
      )
    },
  )

  it("refuses a worktree under /private/tmp/claude- with Node, the state directory and the release elsewhere (correction 2, F1)", () => {
    const worktree = "/private/tmp/claude-501/wt"
    expect(launchPathRefusal({ ...valid, worktree })).toEqual(
      Option.some(
        new TestLaunchPathRefused({
          role: "the worktree",
          path: worktree,
          reason: "lies in the client's default writable area",
        }),
      ),
    )
  })

  it("passes the same layout with the worktree beside the client's area, not in it", () => {
    expect(
      launchPathRefusal({ ...valid, worktree: "/private/tmp/claudex/wt" }),
    ).toEqual(Option.none())
  })

  // Owner's ruling R1 (correction 3, F1): each path written in another case
  // than the area it lies in on a case-insensitive volume is still refused.
  // The case-sensitive comparison these replace passes every one of them.
  it.each([
    [
      "Node under the worktree in another case",
      "Node",
      "/Users/o/WT/dogfood/bin/node",
      "lies in the worktree",
    ],
    [
      "Node under the worktree's own path in upper case",
      "Node",
      "/USERS/O/WT/DOGFOOD/bin/node",
      "lies in the worktree",
    ],
    [
      "Node under /private/TMP/Claude-",
      "Node",
      "/private/TMP/Claude-501/node",
      "lies in the client's default writable area",
    ],
    [
      "Node under a writable path in another case",
      "Node",
      "/Users/o/.Cache/BUN/node",
      "lies in a path the sandbox may write",
    ],
    [
      "tarlatan's root in the scratch directory in another case",
      "tarlatan's root",
      "/Users/o/.TARLATAN/scratch/t",
      "lies in a path the sandbox may write",
    ],
  ])("refuses %s (ruling R1)", (_name, role, path, reason) => {
    const paths = {
      ...valid,
      protectedPaths: { ...valid.protectedPaths, [role]: path },
    }
    expect(launchPathRefusal(paths)).toEqual(
      Option.some(new TestLaunchPathRefused({ role, path, reason })),
    )
  })

  it.each([
    [
      "in the client's area in another case",
      "/PRIVATE/tmp/claude-501/scratch",
      "lies in the client's default writable area",
    ],
    [
      "in the state directory in another case",
      "/Users/o/State/scratch",
      "lies in the state directory",
    ],
    [
      "over the worktree in another case",
      "/users/o/wt",
      "overlaps the worktree",
    ],
    [
      "in tarlatan's root in another case",
      "/Users/o/Tarlatan/scratch",
      "lies in tarlatan's root",
    ],
  ])(
    "refuses a scratch directory %s (ruling R1)",
    (_name, scratchRoot, reason) => {
      expect(launchPathRefusal({ ...valid, scratchRoot })).toEqual(
        Option.some(
          new TestLaunchPathRefused({
            role: "the scratch directory",
            path: scratchRoot,
            reason,
          }),
        ),
      )
    },
  )

  it.each([
    [
      "the worktree in tarlatan's root in another case",
      "the worktree",
      { worktree: "/Users/o/TARLATAN/wt" },
      "/Users/o/TARLATAN/wt",
      "lies in tarlatan's root",
    ],
    [
      "the worktree in the state directory in another case",
      "the worktree",
      { worktree: "/users/O/state/wt" },
      "/users/O/state/wt",
      "lies in the state directory",
    ],
    [
      "the worktree under /Private/Tmp/Claude-",
      "the worktree",
      { worktree: "/Private/Tmp/Claude-501/wt" },
      "/Private/Tmp/Claude-501/wt",
      "lies in the client's default writable area",
    ],
    [
      "a writable path in tarlatan's root in another case",
      "a writable path",
      { writablePaths: ["/Users/o/Tarlatan/c"] },
      "/Users/o/Tarlatan/c",
      "lies in tarlatan's root",
    ],
  ])("refuses %s (ruling R1)", (_name, role, override, path, reason) => {
    expect(launchPathRefusal({ ...valid, ...override })).toEqual(
      Option.some(new TestLaunchPathRefused({ role, path, reason })),
    )
  })

  // Owner's ruling R2 (correction 4, F1): each path below is another
  // spelling of an area, by an injected stat that gives it the area's
  // device and inode, as /System/Volumes/Data does on macOS. Text alone,
  // the counterexample, passes every one of them.
  it.each([
    [
      "Node in the worktree",
      {
        protectedPaths: {
          ...valid.protectedPaths,
          Node: "/System/Volumes/Data/Users/o/wt/dogfood/bin/node",
        },
      },
      "/System/Volumes/Data/Users/o/wt/dogfood",
      "/Users/o/wt/dogfood",
      {
        role: "Node",
        path: "/System/Volumes/Data/Users/o/wt/dogfood/bin/node",
        reason: "lies in the worktree",
      },
    ],
    [
      "Node in the client's own area",
      {
        protectedPaths: {
          ...valid.protectedPaths,
          Node: "/v/claude-area/node",
        },
      },
      "/v/claude-area",
      "/private/tmp/claude-501",
      {
        role: "Node",
        path: "/v/claude-area/node",
        reason: "lies in the client's default writable area",
      },
    ],
    [
      "Node in a writable path",
      {
        protectedPaths: { ...valid.protectedPaths, Node: "/v/bun-cache/node" },
      },
      "/v/bun-cache",
      "/Users/o/.cache/bun",
      {
        role: "Node",
        path: "/v/bun-cache/node",
        reason: "lies in a path the sandbox may write",
      },
    ],
    [
      "tarlatan's root in the scratch directory",
      {
        protectedPaths: {
          ...valid.protectedPaths,
          "tarlatan's root": "/v/scratch/t",
        },
      },
      "/v/scratch",
      "/Users/o/.tarlatan/scratch",
      {
        role: "tarlatan's root",
        path: "/v/scratch/t",
        reason: "lies in a path the sandbox may write",
      },
    ],
    [
      "the scratch directory in the state directory",
      { scratchRoot: "/v/state/scratch" },
      "/v/state",
      "/Users/o/state",
      {
        role: "the scratch directory",
        path: "/v/state/scratch",
        reason: "lies in the state directory",
      },
    ],
    [
      "the scratch directory in tarlatan's root",
      { scratchRoot: "/v/t/scratch" },
      "/v/t",
      "/Users/o/tarlatan",
      {
        role: "the scratch directory",
        path: "/v/t/scratch",
        reason: "lies in tarlatan's root",
      },
    ],
    [
      "the scratch directory over the worktree",
      { scratchRoot: "/v/wt" },
      "/v/wt",
      "/Users/o/wt",
      {
        role: "the scratch directory",
        path: "/v/wt",
        reason: "overlaps the worktree",
      },
    ],
    [
      "the worktree in the client's own area",
      { worktree: "/v/area/wt" },
      "/v/area",
      "/private/tmp/claude-501",
      {
        role: "the worktree",
        path: "/v/area/wt",
        reason: "lies in the client's default writable area",
      },
    ],
    [
      "the worktree in tarlatan's root",
      { worktree: "/v/t/wt" },
      "/v/t",
      "/Users/o/tarlatan",
      {
        role: "the worktree",
        path: "/v/t/wt",
        reason: "lies in tarlatan's root",
      },
    ],
    [
      "a writable path in the state directory",
      { writablePaths: ["/v/s/c"] },
      "/v/s",
      "/Users/o/state",
      {
        role: "a writable path",
        path: "/v/s/c",
        reason: "lies in the state directory",
      },
    ],
  ])(
    "refuses %s by device and inode (ruling R2)",
    (_name, override, alias, target, expected) => {
      const paths = { ...valid, ...override }
      expect(
        launchPathRefusal({
          ...paths,
          identityOf: byText(aliasing(alias, target)),
        }),
      ).toEqual(Option.some(new TestLaunchPathRefused(expected)))
      expect(launchPathRefusal({ ...paths, identityOf: noIdentity })).toEqual(
        Option.none(),
      )
    },
  )

  it("does not compare the client's area by identity when it does not exist", () => {
    const spelled = byText(aliasing("/v/area", valid.clientArea))
    const missingArea: IdentityLookup = (path) =>
      path === valid.clientArea ? Option.none() : spelled(path)
    const paths = { ...valid, worktree: "/v/area/wt", identityOf: missingArea }
    expect(launchPathRefusal(paths)).toEqual(Option.none())
  })

  it("refuses Node in the worktree by its /System/Volumes/Data spelling on the disk, or by an injected stat where there is none", () => {
    const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-alias-`))
    const worktree = `${root}/wt`
    mkdirSync(worktree)
    mkdirSync(`${worktree}/bin`)
    writeFileSync(`${worktree}/bin/node`, "")
    const alias = `${dataVolume}${root}`
    const onDisk = Option.exists(
      Option.all([diskIdentity(alias), diskIdentity(root)]),
      ([left, right]) => sameIdentity(left)(right),
    )
    const identityOf = onDisk ? diskIdentity : byText(aliasing(alias, root))
    const node = `${alias}/wt/bin/node`
    const paths = {
      ...valid,
      worktree,
      protectedPaths: { ...valid.protectedPaths, Node: node },
      identityOf,
    }
    expect(launchPathRefusal(paths)).toEqual(
      Option.some(
        new TestLaunchPathRefused({
          role: "Node",
          path: node,
          reason: "lies in the worktree",
        }),
      ),
    )
    const textOnly = launchPathRefusal({ ...paths, identityOf: noIdentity })
    expect(Option.map(textOnly, (refused) => refused.role)).not.toEqual(
      Option.some("Node"),
    )
    rmSync(root, { recursive: true, force: true })
  })
})

describe("checkWritablePaths by device and inode (ruling R2)", () => {
  it("refuses a path the text passes when no parent has a cache root's identity", () => {
    const roots = [
      "/Users/o/.cache",
      "/Users/o/Library/Caches",
      "/Users/o/.bun/install/cache",
    ]
    const rootsMissing: IdentityLookup = (path) =>
      roots.includes(path) ? Option.none() : byText()(path)
    expect(
      checkWritablePaths(
        ["/Users/o/.cache/bun"],
        home,
        asWritten,
        rootsMissing,
      ),
    ).toEqual(
      Result.fail(
        new WritablePathRefused({
          path: "/Users/o/.cache/bun",
          reason:
            "has the real path /Users/o/.cache/bun, which does not lie strictly under a cache root by device and inode",
        }),
      ),
    )
    expect(
      checkWritablePaths(["/Users/o/.cache/bun"], home, asWritten, byText()),
    ).toEqual(Result.succeed(["/Users/o/.cache/bun"]))
  })

  it("refuses a path whose own identity is a cache root's", () => {
    const sameAsRoot = byText(
      aliasing("/Users/o/.cache/bun", "/Users/o/.cache"),
    )
    expect(
      checkWritablePaths(["/Users/o/.cache/bun"], home, asWritten, sameAsRoot),
    ).toEqual(
      Result.fail(
        new WritablePathRefused({
          path: "/Users/o/.cache/bun",
          reason:
            "has the real path /Users/o/.cache/bun, which is a cache root itself by device and inode",
        }),
      ),
    )
  })

  it("refuses a link under ~/.cache to ~/.cache on the disk, which resolves to the root itself", () => {
    const root = realpathSync(mkdtempSync(`${tmpdir()}/tarlatan-writable-`))
    mkdirSync(`${root}/.cache`)
    symlinkSync(`${root}/.cache`, `${root}/.cache/self`)
    expect(
      Result.isFailure(
        checkWritablePaths(
          [`${root}/.cache/self`],
          root,
          diskProbe.realPath,
          diskIdentity,
        ),
      ),
    ).toBe(true)
    rmSync(root, { recursive: true, force: true })
  })
})

describe("checkWritablePaths in another letter case (ruling R1)", () => {
  it.each([
    ["~/.CACHE itself", "/Users/o/.CACHE", "is a cache root itself"],
    [
      "~/library/caches itself",
      "/Users/o/library/caches",
      "is a cache root itself",
    ],
    [
      "a child of ~/.CACHE, not under the root as written",
      "/Users/o/.CACHE/bun",
      "does not lie under",
    ],
  ])("refuses %s", (_name, path, reason) => {
    const refused = Result.getFailure(
      checkWritablePaths([path], home, asWritten, byText()),
    )
    expect(Option.isSome(refused)).toBe(true)
    expect(
      Option.getOrElse(
        Option.map(refused, (failure) => failure.reason),
        () => "",
      ),
    ).toContain(reason)
  })

  it("refuses a link under ~/.cache to ~/.CLAUDE", () => {
    const lookup = linking({
      "/Users/o/.cache/hooks": "/Users/o/.CLAUDE/hooks",
    })
    expect(
      Result.isFailure(
        checkWritablePaths(["/Users/o/.cache/hooks"], home, lookup, byText()),
      ),
    ).toBe(true)
  })
})

describe("the client environment with test commands (ruling 6)", () => {
  const parent = {
    PATH: "/usr/bin",
    GIT_DIR: "/x",
    BASH_MAX_TIMEOUT_MS: "1000",
    HOME: "/Users/o",
  }

  it("adds BASH_DEFAULT_TIMEOUT_MS=600000 and drops an inherited BASH_MAX_TIMEOUT_MS", () => {
    expect(testingEnvironment(parent)).toEqual({
      PATH: "/usr/bin",
      HOME: "/Users/o",
      BASH_DEFAULT_TIMEOUT_MS: "600000",
    })
  })

  it("leaves clientEnvironment and the reviewer's environment without it", () => {
    expect(clientEnvironment(parent)).toEqual({
      PATH: "/usr/bin",
      BASH_MAX_TIMEOUT_MS: "1000",
      HOME: "/Users/o",
    })
    const reviewer = reviewerEnvironment(parent, {
      home: "/s/h",
      codexHome: "/s/c",
    })
    expect(Record.has(reviewer, "BASH_DEFAULT_TIMEOUT_MS")).toBe(false)
  })
})
