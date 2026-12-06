// Drift and `tl change` over a real repository, one test per kind of edit
// (dogfood-22 owner ruling 7, the plan's Review Focus): an untracked file
// that is not ignored, a deleted file, an executable bit set alone and a
// file replaced by a link each refuse `implement` with `Drift` naming the
// path with `Added`, `Deleted`, `ModeChanged` or `TypeChanged`, and `tl
// change` then logs the same path and status from the open tree to the
// snapshot; contents and mode changed together are `Modified`, not
// `ModeChanged`. An edit to an ignored file is no drift: `tl change`
// refuses it with `NothingChanged` on the open tree. The files are
// written before the session opens, so the open tree holds them.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { chmodSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs"
import {
  type PathChangeStatus,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { NothingChanged } from "../../src/features/command-rules.ts"
import { implement } from "../../src/program/implement.ts"
import { keptOf, snapshotNow } from "./back-up-repository-fixtures.ts"
import {
  changedBy,
  changesLogged,
  reasonsOf,
  written,
} from "./change-real-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** The files in the open tree besides `greeting.txt`. */
const prepared = (harness: Harness) => {
  written(harness, ".gitignore", "*.log\n")
  written(harness, "gone.txt", "Soon gone.\n")
  written(harness, "run.sh", "echo run\n")
  written(harness, "both.sh", "echo both\n")
  written(harness, "linked.txt", "Soon a link.\n")
  written(harness, "x.log", "ignored\n")
}

/** One kind of edit: its name, the edit, the path and the status. */
interface Kind {
  readonly name: string
  readonly edit: (path: string) => void
  readonly path: string
  readonly status: PathChangeStatus
}

const kinds: ReadonlyArray<Kind> = [
  {
    name: "an untracked file that is not ignored is Added",
    edit: (root) => {
      writeFileSync(`${root}/new.txt`, "New.\n")
    },
    path: "new.txt",
    status: PathChangeStatuses.Added,
  },
  {
    name: "a deleted file is Deleted",
    edit: (root) => {
      unlinkSync(`${root}/gone.txt`)
    },
    path: "gone.txt",
    status: PathChangeStatuses.Deleted,
  },
  {
    name: "an executable bit set alone is ModeChanged",
    edit: (root) => {
      chmodSync(`${root}/run.sh`, 0o755)
    },
    path: "run.sh",
    status: PathChangeStatuses.ModeChanged,
  },
  {
    name: "a file replaced by a link is TypeChanged",
    edit: (root) => {
      unlinkSync(`${root}/linked.txt`)
      symlinkSync("greeting.txt", `${root}/linked.txt`)
    },
    path: "linked.txt",
    status: PathChangeStatuses.TypeChanged,
  },
  {
    name: "contents and mode changed together are Modified",
    edit: (root) => {
      writeFileSync(`${root}/both.sh`, "echo both, changed\n")
      chmodSync(`${root}/both.sh`, 0o755)
    },
    path: "both.sh",
    status: PathChangeStatuses.Modified,
  },
]

/** An edit to an ignored file: no drift, nothing for `tl change` to log. */
const ignoredEdit = () =>
  withHarness({ repository: true }, (harness) =>
    Effect.gen(function* () {
      prepared(harness)
      yield* opened(harness)
      const open = yield* keptOf(harness, "open")
      writeFileSync(`${harness.worktree.path}/x.log`, "changed, ignored\n")
      expect(yield* snapshotNow(harness)).toBe(open.tree)
      expect(yield* reasonsOf(changedBy(harness))).toEqual([
        new NothingChanged({ tree: open.tree }),
      ])
      expect(yield* changesLogged(harness)).toEqual([])
    }),
  )

const driftThenChange = (kind: Kind) =>
  withHarness({ repository: true }, (harness) =>
    Effect.gen(function* () {
      prepared(harness)
      yield* opened(harness)
      const open = yield* keptOf(harness, "open")
      kind.edit(harness.worktree.path)
      const found = yield* snapshotNow(harness)
      const paths = [{ path: kind.path, status: kind.status }]
      const reasons = yield* reasonsOf(
        implement(harness.context, { waive: false }),
      )
      expect(reasons).toMatchObject([
        { _tag: "Drift", current: open.tree, found, paths, pathsBeyond: 0 },
      ])
      const logged = yield* changedBy(harness)
      expect(logged).toMatchObject({ from: open.tree, to: found, paths })
      expect(yield* changesLogged(harness)).toMatchObject([
        { from: open.tree, to: found, paths },
      ])
    }),
  )

describe("drift and tl change over a real repository, by kind", () => {
  it.effect.each(kinds)(
    "$name",
    (kind) => driftThenChange(kind),
    repositoryHarnessMillis,
  )
  it.effect(
    "an edit to an ignored file is no drift, and tl change logs nothing",
    ignoredEdit,
    repositoryHarnessMillis,
  )
})
