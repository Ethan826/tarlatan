// `launchPathRefusal` and `checkWritablePaths` by device and inode and in
// another letter case: Node under a volume alias is refused, a cache root or
// a link to one is refused by identity, and other-case spellings are refused.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { it, expect, describe } from "@effect/vitest"
import {
  type IdentityLookup,
  sameIdentity,
} from "../../src/domain/path-containment.ts"
import { Option, Result } from "effect"
import { launchPathRefusal } from "../../src/features/test-launch.ts"
import { checkWritablePaths } from "../../src/features/test-launch-writable.ts"
import {
  realpathSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  symlinkSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"
import {
  TestLaunchPathRefused,
  WritablePathRefused,
} from "../../src/domain/test-commands.ts"
import { diskProbe } from "../../src/runtime/test-paths.ts"
import {
  aliasing,
  asWritten,
  byText,
  home,
  linking,
  noIdentity,
  valid,
} from "./test-launch-fixtures.ts"

/** macOS's alias of the root volume's firmlinked directories. */
const dataVolume = "/System/Volumes/Data"

describe("launchPathRefusal (rulings 3 and 4)", () => {
  it(
    "does not compare the client's area by identity when it does not " +
      "exist",
    () => {
      const spelled = byText(aliasing("/v/area", valid.clientArea))
      const missingArea: IdentityLookup = (path) =>
        path === valid.clientArea ? Option.none() : spelled(path)
      const paths = {
        ...valid,
        worktree: "/v/area/wt",
        identityOf: missingArea,
      }
      expect(launchPathRefusal(paths)).toEqual(Option.none())
    },
  )

  it(
    "refuses Node in the worktree by its /System/Volumes/Data spelling " +
      "on the disk, or by an injected stat where there is none",
    () => {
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
    },
  )
})

describe("checkWritablePaths by device and inode (ruling R2)", () => {
  it(
    "refuses a path the text passes when no parent has a cache root's " +
      "identity",
    () => {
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
              "has the real path /Users/o/.cache/bun, which does not lie " +
              "strictly under a cache root by device and inode",
          }),
        ),
      )
      expect(
        checkWritablePaths(["/Users/o/.cache/bun"], home, asWritten, byText()),
      ).toEqual(Result.succeed(["/Users/o/.cache/bun"]))
    },
  )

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
            "has the real path /Users/o/.cache/bun, which is a cache " +
            "root itself by device and inode",
        }),
      ),
    )
  })

  it(
    "refuses a link under ~/.cache to ~/.cache on the disk, which " +
      "resolves to the root itself",
    () => {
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
    },
  )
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
