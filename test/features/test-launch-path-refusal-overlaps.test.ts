// `launchPathRefusal` by case: a program, scratch directory, worktree or
// writable path written in another case than the area it lies in is still
// refused, as on a case-insensitive volume.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { describe, it, expect } from "@effect/vitest"
import { launchPathRefusal } from "../../src/features/test-launch.ts"
import { Option } from "effect"
import { TestLaunchPathRefused } from "../../src/domain/test-commands.ts"
import { valid } from "./test-launch-fixtures.ts"

describe("launchPathRefusal (rulings 3 and 4)", () => {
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
})
