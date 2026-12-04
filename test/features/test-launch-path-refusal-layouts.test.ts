// `launchPathRefusal` by layout: a valid layout passes; Node, tl-test's script,
// tarlatan's root, the scratch directory, the worktree and a writable path
// placed where a denial would cover them are refused, as is an unplain Node.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { describe, it, expect } from "@effect/vitest"
import { launchPathRefusal } from "../../src/features/test-launch.ts"
import { Option } from "effect"
import { TestLaunchPathRefused } from "../../src/domain/test-commands.ts"
import { noIdentity, valid } from "./test-launch-fixtures.ts"

describe("launchPathRefusal (rulings 3 and 4)", () => {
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

  it(
    "refuses a worktree under /private/tmp/claude- with Node, the state " +
      "directory and the release elsewhere (correction 2, F1)",
    () => {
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
    },
  )

  it(
    "passes the same layout with the worktree beside the client's area, " +
      "not in it",
    () => {
      expect(
        launchPathRefusal({ ...valid, worktree: "/private/tmp/claudex/wt" }),
      ).toEqual(Option.none())
    },
  )
})
