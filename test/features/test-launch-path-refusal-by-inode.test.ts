// `launchPathRefusal` by device and inode: paths that name the same entry are
// refused whatever their spelling.
// Split from test-launch.test.ts; its full header is in
// test-launch-cache-roots.test.ts.
import { describe, it, expect } from "@effect/vitest"
import { launchPathRefusal } from "../../src/features/test-launch.ts"
import { Option } from "effect"
import { TestLaunchPathRefused } from "../../src/domain/test-commands.ts"
import { aliasing, byText, noIdentity, valid } from "./test-launch-fixtures.ts"

describe("launchPathRefusal (rulings 3 and 4)", () => {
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
})
