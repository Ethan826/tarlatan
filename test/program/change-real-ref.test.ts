// The change point's ref over a real repository (dogfood-22 owner ruling
// 3): each logged change's tree is a commit on
// `refs/tarlatan/<sessionId>/<opId>/change` whose parent is the session's
// base and whose message is `tarlatan: session <sessionId>, op <opId>,
// kept at change`; two changes have distinct op ids, refs and points, the
// second starting from the first's `to`; and `close --finished` after an
// implementation and a clean review deletes the change refs with the
// session's others.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { git } from "../runtime/git-repo.ts"
import { keptOf, refsListed } from "./back-up-repository-fixtures.ts"
import {
  changedBy,
  changesKept,
  changesLogged,
  written,
} from "./change-real-fixtures.ts"
import {
  finished,
  implemented,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { opened } from "./session-steps.ts"

/** A field of the commit `ref` names, by `git show -s --format`. */
const commitField = (harness: Harness, ref: string, format: string) =>
  git(harness.worktree.path, "show", "-s", `--format=${format}`, ref)

/** The ref, parent, message and tree of one change are as ruled. */
const refAsRuled = (
  harness: Harness,
  sessionId: string,
  change: { readonly opId: string; readonly to: string },
) =>
  Effect.gen(function* () {
    const ref = `refs/tarlatan/${sessionId}/${change.opId}/change`
    expect(yield* commitField(harness, ref, "%P")).toBe(harness.base)
    expect(yield* commitField(harness, ref, "%B")).toBe(
      `tarlatan: session ${sessionId}, op ${change.opId}, kept at change`,
    )
    expect(yield* commitField(harness, ref, "%T")).toBe(change.to)
    return ref
  })

const twoChangesThenClose = () =>
  withHarness({ repository: true }, (harness) =>
    Effect.gen(function* () {
      yield* opened(harness)
      const sessionId = yield* sessionIdOf(harness)
      const open = yield* keptOf(harness, "open")
      written(harness, "a.txt", "First.\n")
      const first = yield* changedBy(harness, "First by hand.")
      written(harness, "b.txt", "Second.\n")
      const second = yield* changedBy(harness, "Second by hand.")
      expect(first.from).toBe(open.tree)
      expect(second.from).toBe(first.to)
      expect(second.opId).not.toBe(first.opId)
      const firstRef = yield* refAsRuled(harness, sessionId, first)
      const secondRef = yield* refAsRuled(harness, sessionId, second)
      const kept = yield* changesKept(harness)
      expect(kept).toMatchObject([
        { point: { _tag: "KeptAtChange", opId: first.opId }, ref: firstRef },
        { point: { _tag: "KeptAtChange", opId: second.opId }, ref: secondRef },
      ])
      expect(yield* changesLogged(harness)).toHaveLength(2)
      expect(yield* refsListed(harness)).toEqual(
        expect.arrayContaining([firstRef, secondRef]),
      )
      yield* implemented(harness)
      yield* reviewed(harness, codexReviewClean)
      yield* finished(harness)
      expect(yield* refsListed(harness)).toEqual([])
    }),
  )

describe("the change point's ref over real git", () => {
  it.effect(
    "is a commit on the base with the ruled message, one per change, " +
      "deleted by close --finished",
    twoChangesThenClose,
    repositoryHarnessMillis,
  )
})
