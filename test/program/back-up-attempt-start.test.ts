// P6 of the design (C9; dogfood-25 owner ruling 4) through Program over a
// real repository: after a review asking for changes, a hand edit logged
// with `tl change` and a correction the usage limit cuts off with partial
// work, the back-up to the review, the step before the correction, restores
// the correction's start, which holds the change, not the reviewed tree.
// The three trees differ: the reviewed tree, the correction's start (the
// change's tree) and its partial work. The worktree's contents, the
// request's tree, the folded current tree and the next correction's start
// are all that start. Restoring the reviewed tree, as before, would discard
// the logged change. A held request's rerun restores the tree the request
// recorded, even where a fresh lookup now gives another.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { BackedUp, BackUpRequested } from "../../src/domain/events.ts"
import { foldSession } from "../../src/features/session.ts"
import { keptTargetOf } from "../../src/program/back-up.ts"
import { RateLimited } from "../../src/domain/outcomes.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Windows } from "../../src/domain/window.ts"
import type { ClientScript } from "../fixtures/clients/fake-client.ts"
import { claudeUsageLimit } from "../fixtures/clients/claude-usage-limit.ts"
import { afterFindings, corrected, eventsWhere } from "./handoff-steps.ts"
import { changed } from "./change-steps.ts"
import {
  backedUpTo,
  greeting,
  keptOf,
  launchedAt,
  sessionNow,
  snapshotNow,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { append } from "./session-steps.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** The owner's hand edit, logged before the correction. */
const ownerGreeting = "Fixed by the owner.\n"

/** A cut-off corrector that had already half-edited `greeting.txt`. */
const cutOffCorrector: ClientScript = {
  ...claudeUsageLimit,
  alongside: (launch) => {
    writeFileSync(`${launch.cwd}/greeting.txt`, "Hello, A")
  },
}

const backUpKeepsTheChange = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    const reviewed = yield* keptOf(harness, "start", Option.some(review.opId))
    writeFileSync(`${harness.worktree.path}/greeting.txt`, ownerGreeting)
    const logged = yield* changed(harness)
    const cutOff = yield* corrected(harness, cutOffCorrector)
    expect(cutOff.outcome).toEqual(
      new RateLimited({ windows: [Windows.FiveHour] }),
    )
    const correction = yield* launchedAt(harness, Roles.Corrector, 0)
    const start = yield* keptOf(harness, "start", Option.some(correction.opId))
    const partial = yield* keptOf(harness, "end", Option.some(correction.opId))
    expect(start.tree).toBe(logged.to)
    expect(reviewed.tree).not.toBe(start.tree)
    expect(partial.tree).not.toBe(start.tree)
    expect(partial.tree).not.toBe(reviewed.tree)
    yield* backedUpTo(harness, toAttemptOf(review))
    expect(greeting(harness)).toBe(ownerGreeting)
    expect(yield* snapshotNow(harness)).toBe(start.tree)
    const requests = yield* eventsWhere(harness, Schema.is(BackUpRequested))
    expect(Arr.map(requests, (request) => request.tree)).toEqual([start.tree])
    expect((yield* sessionNow(harness)).currentTree).toEqual(
      Option.some(start.tree),
    )
    yield* corrected(harness)
    const next = yield* launchedAt(harness, Roles.Corrector, 1)
    const nextStart = yield* keptOf(harness, "start", Option.some(next.opId))
    expect(nextStart.tree).toBe(start.tree)
  })

/**
 * The held rerun restores the tree its request recorded, not a fresh
 * lookup (finding F5 of review mxdgizrc-u04zr5; ruling 4: "a held request
 * restores its recorded tree on a rerun"). After the same steps as above,
 * a `BackUpRequested` to the review is appended by hand with the review's
 * own start, as a build before this slice recorded it, and no result, as
 * a crash after the request leaves it. The fresh lookup now gives the
 * correction's start, which differs; the rerun appends no request and one
 * `BackedUp`, and the worktree is the recorded tree.
 */
const heldRerunKeepsItsTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    const reviewed = yield* keptOf(harness, "start", Option.some(review.opId))
    writeFileSync(`${harness.worktree.path}/greeting.txt`, ownerGreeting)
    yield* changed(harness)
    yield* corrected(harness, cutOffCorrector)
    const correction = yield* launchedAt(harness, Roles.Corrector, 0)
    const start = yield* keptOf(harness, "start", Option.some(correction.opId))
    const target = toAttemptOf(review)
    const events = yield* eventsOf(harness)
    const fresh = keptTargetOf(events, foldSession(events).state, target)
    expect(Option.map(fresh, (kept) => kept.tree)).toEqual(
      Option.some(start.tree),
    )
    expect(reviewed.tree).not.toBe(start.tree)
    const session = yield* sessionNow(harness)
    const recorded = new BackUpRequested({
      sessionId: session.opened.sessionId,
      target,
      tree: reviewed.tree,
      excludeDigest: reviewed.excludeDigest,
      keepCount: false,
      note: "Back to the review, as recorded before the upgrade.",
    })
    yield* append(harness, [recorded])
    const result = yield* backedUpTo(harness, target)
    expect(result).toEqual(
      new BackedUp({ sessionId: session.opened.sessionId, target }),
    )
    expect(yield* snapshotNow(harness)).toBe(reviewed.tree)
    expect(greeting(harness)).not.toBe(ownerGreeting)
    const requests = yield* eventsWhere(harness, Schema.is(BackUpRequested))
    expect(requests).toEqual([recorded])
    expect(yield* eventsWhere(harness, Schema.is(BackedUp))).toHaveLength(1)
  })

describe("the back-up to a step's start (P6, dogfood-25)", () => {
  it.effect(
    "review_changes, hand_edit, change, correct (rate-limited), back-up to " +
      "the review restores the correction's start, holding the change",
    () => withHarness({ repository: true }, backUpKeepsTheChange),
    repositoryHarnessMillis,
  )

  it.effect(
    "a held request's rerun restores its recorded tree, not a fresh lookup",
    () => withHarness({ repository: true }, heldRerunKeepsItsTree),
    repositoryHarnessMillis,
  )
})
