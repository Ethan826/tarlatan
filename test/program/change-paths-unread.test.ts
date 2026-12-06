// `tl change` when the drift paths cannot be read, through Program over the
// made-up worktree (dogfood-22 owner ruling 7): git exits non-zero, prints
// what does not decode, or the pinned text runner itself fails the run, as
// it does for output that is not UTF-8 (correction finding 11). Each stops
// the change with `ChangedPathsUnread` before its ref is kept, its patch
// read or anything appended. Split from change-run.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import type { OpId } from "../../src/domain/ids.ts"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { GitCommandFailed } from "../../src/domain/worktree-errors.ts"
import { ChangedPathsUnread } from "../../src/program/session-errors.ts"
import {
  changed,
  fakeChangeGit,
  freshPatchScript,
  type PatchCall,
} from "./change-steps.ts"
import { driftedTo, editedTree } from "./drift-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith, opened } from "./session-steps.ts"

/** The op ids of the change refs the fake keeper kept, in order. */
const changeRefOps = (harness: Harness): ReadonlyArray<OpId> =>
  Arr.flatMap(harness.keeperCalls, (call) =>
    call.kind === "keep" && Schema.is(KeptAtChange)(call.request.point)
      ? [call.request.point.opId]
      : [],
  )

/** The drift paths' read fails as `script` sets it up; nothing is kept. */
const pathsUnreadAfter =
  (script: (harness: Harness) => void) => (harness: Harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      driftedTo(harness, editedTree, [])
      script(harness)
      const before = yield* eventsOf(harness)
      const calls: Array<PatchCall> = []
      const exit = yield* Effect.exit(
        changed(harness, Option.some(fakeChangeGit(calls, freshPatchScript()))),
      )
      failsWith(exit, Schema.is(ChangedPathsUnread))
      expect(Exit.isFailure(exit)).toBe(true)
      expect(yield* eventsOf(harness)).toEqual(before)
      expect(changeRefOps(harness)).toEqual([])
      expect(calls).toEqual([])
    })

/** The drift paths' read answers `output`; the change stops before its ref. */
const pathsUnread = (output: {
  exitCode: number
  stdout: string
  stderr: string
}) =>
  pathsUnreadAfter((harness) => {
    harness.snapshotScript.pathChanges = Option.some(output)
  })

/** The pinned text runner itself fails the drift paths' read. */
const pathsNotUtf8 = pathsUnreadAfter((harness) => {
  harness.snapshotScript.pathChangesFail = Option.some(
    new GitCommandFailed({
      args: ["diff-tree", "-r", "-z", "--no-renames"],
      exitCode: Option.none(),
      stderr: "output is not UTF-8",
    }),
  )
})

describe("tl change with drift paths it cannot read", () => {
  it.effect("drift paths git exits non-zero on are ChangedPathsUnread", () =>
    withHarness(
      {},
      pathsUnread({ exitCode: 128, stdout: "", stderr: "fatal: bad tree" }),
    ),
  )
  it.effect("undecodable drift paths are ChangedPathsUnread", () =>
    withHarness(
      {},
      pathsUnread({ exitCode: 0, stdout: "garbage", stderr: "" }),
    ),
  )
  it.effect("drift paths the runner refuses are ChangedPathsUnread", () =>
    withHarness({}, pathsNotUtf8),
  )
})
