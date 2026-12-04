// The pure decisions of a launch with test commands (dogfood-11 rulings
// 2, 4, 6 and 7): `writablePaths` against the cache roots as written and
// as real paths, where a program is looked for, Node's version, the
// paths a launch refuses, and the client environment with test commands.

// `checkWritablePaths` against the cache roots (dogfood-11 ruling 2): paths
// under them pass as real paths, and a root itself, other places, links out
// of a root, links into one and paths with no real path are refused.
import { describe, it, expect } from "@effect/vitest"
import { checkWritablePaths } from "../../src/features/test-launch-writable.ts"
import { type RealPathLookup } from "../../src/features/test-launch-paths.ts"
import { Result, Option } from "effect"
import { WritablePathRefused } from "../../src/domain/test-commands.ts"
import {
  realpathSync,
  mkdtempSync,
  mkdirSync,
  symlinkSync,
  rmSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { diskProbe } from "../../src/runtime/test-paths.ts"
import { diskIdentity } from "../../src/runtime/launch-entry-identity.ts"
import { asWritten, byText, home, linking } from "./test-launch-fixtures.ts"

describe("checkWritablePaths (A2, D4; ruling 2)", () => {
  it(
    "accepts paths under ~/.cache and ~/Library/Caches and returns their " +
      "real paths",
    () => {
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
        Result.succeed([
          "/Volumes/u/.cache/bun",
          "/Volumes/u/Library/Caches/x",
        ]),
      )
    },
  )

  it(
    "refuses a child of ~/.cache when ~/.cache itself is a link to " +
      "~/.claude (review finding F2)",
    () => {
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
              "has the real path /Users/o/.claude/hooks, which does not " +
              "lie strictly under a cache root",
          }),
        ),
      )
    },
  )

  it(
    "refuses a child of a cache root that links elsewhere, even to " +
      "another cache root's place",
    () => {
      const lookup = linking({
        "/Users/o/.cache": "/Volumes/c",
        "/Users/o/.cache/bun": "/Volumes/c/bun",
      })
      expect(
        Result.isFailure(
          checkWritablePaths(["/Users/o/.cache/bun"], home, lookup, byText()),
        ),
      ).toBe(true)
    },
  )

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

  it(
    "refuses a link under ~/.cache to " + "~/.claude, which passes as written",
    () => {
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
              "has the real path /Users/o/.claude/hooks, which does not " +
              "lie strictly under a cache root",
          }),
        ),
      )
      expect(
        checkWritablePaths(
          ["/Users/o/.cache/hooks"],
          home,
          asWritten,
          byText(),
        ),
      ).toEqual(Result.succeed(["/Users/o/.cache/hooks"]))
    },
  )

  it(
    "refuses a path outside the roots as written whose real path is " +
      "inside",
    () => {
      const lookup = linking({ "/Users/o/work/cache": "/Users/o/.cache/work" })
      expect(
        Result.isFailure(
          checkWritablePaths(["/Users/o/work/cache"], home, lookup, byText()),
        ),
      ).toBe(true)
    },
  )

  it(
    "refuses a path with no real path, and refuses all when one entry is " +
      "refused",
    () => {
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
    },
  )

  it(
    "on the disk: a link under the cache root to a directory outside it " +
      "is refused, a real directory accepted",
    () => {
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
    },
  )
})
