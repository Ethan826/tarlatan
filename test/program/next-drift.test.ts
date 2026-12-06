// `next` and the hold through Program after a logged change (dogfood-22
// owner ruling 6, F1): with the current tree distinct from both the base
// and the reviewed tree, `next`'s verdicts for `review`, `correct` and
// `close --finished` are the rules' with the snapshot awaited, take no
// snapshot and show neither `Drift` nor `TreeChanged`; and a held restore
// refuses `review` with `RestoreHeld` alone.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { BackUpToOpen } from "../../src/domain/events.ts"
import { NextRefused } from "../../src/domain/next.ts"
import { attestedReview } from "./handoff-commands.ts"
import {
  backedUpTo,
  implementedSession,
  incompleteRestore,
} from "./back-up-fixtures.ts"
import { changed } from "./change-steps.ts"
import { reasonTags } from "./drift-fixtures.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  commandOfCall,
} from "./handoff-steps.ts"
import { verdictsAreAllowed } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** How many snapshots the handoff's git has written so far. */
const snapshotsWritten = (harness: Harness) =>
  Arr.length(
    Arr.filter(
      harness.gitCalls,
      (call) => commandOfCall(call)[0] === "write-tree",
    ),
  )

/**
 * After `setup`, a hand edit logged with `tl change`; then `next`'s
 * verdicts are the rules' own, take no snapshot and name no tree refusal.
 */
const judgedWithoutSnapshot =
  (setup: (harness: Harness) => Effect.Effect<unknown, unknown>) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      writeFileSync(
        `${harness.worktree.path}/greeting.txt`,
        "Fixed by the owner.\n",
      )
      const logged = yield* changed(harness)
      expect(logged.to).not.toBe(harness.base)
      const before = snapshotsWritten(harness)
      const verdicts = yield* verdictsAreAllowed(harness, harness.status)
      expect(snapshotsWritten(harness)).toBe(before)
      const refusals = Arr.flatMap(verdicts, (verdict) =>
        Schema.is(NextRefused)(verdict) ? verdict.refusals : [],
      )
      expect(refusals).not.toContain("Drift")
      expect(refusals).not.toContain("TreeChanged")
    })

const heldReportsRestoreHeld = (harness: Harness) =>
  Effect.gen(function* () {
    yield* implementedSession(harness)
    harness.restorerScript.results = [incompleteRestore]
    expect(
      Exit.isFailure(
        yield* Effect.exit(backedUpTo(harness, new BackUpToOpen())),
      ),
    ).toBe(true)
    const snapshots = harness.snapshotCalls.length
    expect(reasonTags(yield* Effect.exit(attestedReview(harness)))).toEqual([
      "RestoreHeld",
    ])
    expect(harness.snapshotCalls).toHaveLength(snapshots)
  })

describe("next and the hold after a logged change", () => {
  it.effect(
    "judges review with no snapshot",
    () =>
      withHarness({ repository: true }, judgedWithoutSnapshot(afterImplement)),
    repositoryHarnessMillis,
  )
  it.effect(
    "judges correct with no snapshot",
    () =>
      withHarness({ repository: true }, judgedWithoutSnapshot(afterFindings)),
    repositoryHarnessMillis,
  )
  it.effect(
    "judges close --finished with no snapshot",
    () => withHarness({ repository: true }, judgedWithoutSnapshot(afterClean)),
    repositoryHarnessMillis,
  )
  it.effect("a held restore refuses review with RestoreHeld alone", () =>
    withHarness({}, heldReportsRestoreHeld),
  )
})
