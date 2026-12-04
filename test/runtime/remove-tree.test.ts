// Removing a launch's temporary directory (dogfood-11 ruling 8; design
// A8, CVE-2022-21658): `shutil.rmtree` never follows a link, whether one
// was planted before the removal or an escaped writer swaps a
// subdirectory for one during it, and the program removes nothing when
// the interpreter's `rmtree` does not avoid symlink attacks.
//
// The escaped writer's swap is placed at a known point of the walk
// (review finding F8; correction 2, finding F5), so no run depends on
// which process the machine schedules first. The removal runs the
// production program on macOS's own Python and its real `shutil.rmtree`,
// through a stand-in interpreter that only wraps `os.unlink` after
// `shutil` is imported (so `avoids_symlink_attacks` is computed on the
// real functions): when the remover is about to unlink the file `gate`
// inside the contested directory `sub`, holding `sub`'s descriptor, it
// marks `reached` and waits for `swapped`. The test, which is the
// writer, then renames `sub` aside, puts a link to the sentinel in its
// place, and marks `swapped`. The remover goes on: it empties the
// directory it holds, now `sub-aside`, through that descriptor, and its
// `rmdir` of `sub` meets the link and fails with `NotADirectoryError`;
// nothing follows the link. Each run requires that failure, an empty
// `sub-aside`, the link still there, and the sentinel's one file intact.
// The coordinator's `/bin/rm -rf` reproduction lost the sentinel within
// 10 runs; this test records {@link raceIterations}.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import {
  chmodSync,
  existsSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs"
import {
  TreeRemovalFailed,
  TreeRemoved,
} from "../../src/runtime/remove-tree.ts"
import {
  testMillis,
  removeTree,
  rootWithSentinel,
  plantTree,
} from "./remove-tree-fixtures.ts"

describe("removeTreeWith(/usr/bin/python3) (ruling 8)", () => {
  it.live(
    "removes a tree with no writer and no link",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        expect(yield* removeTree(`${root}/tree`)).toEqual(new TreeRemoved())
        expect(existsSync(`${root}/tree`)).toBe(false)
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    "leaves the sentinel behind a link planted in the tree",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        symlinkSync(`${root}/sentinel`, `${root}/tree/link`)
        symlinkSync(`${root}/sentinel/keep`, `${root}/tree/d0/file-link`)
        expect(yield* removeTree(`${root}/tree`)).toEqual(new TreeRemoved())
        expect(existsSync(`${root}/tree`)).toBe(false)
        expect(readFileSync(`${root}/sentinel/keep`, "utf8")).toBe("keep")
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )

  it.live(
    "reports a failed removal on one line, a traceback's line breaks made " +
      "spaces (review finding F7)",
    () =>
      Effect.gen(function* () {
        const root = rootWithSentinel()
        plantTree(`${root}/tree`)
        chmodSync(`${root}/tree/d0`, 0o500)
        const removal = yield* removeTree(`${root}/tree`)
        chmodSync(`${root}/tree/d0`, 0o755)
        expect(Schema.is(TreeRemovalFailed)(removal)).toBe(true)
        const reason = Schema.is(TreeRemovalFailed)(removal)
          ? removal.reason
          : ""
        expect(reason).toContain("PermissionError")
        expect(reason.split("\n")).toHaveLength(1)
        rmSync(root, { recursive: true, force: true })
      }),
    testMillis,
  )
})
