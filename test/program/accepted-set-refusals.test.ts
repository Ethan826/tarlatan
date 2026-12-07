// The accepted set's refusal (design C6; dogfood-25 owner ruling 1),
// through Program with real snapshots. C6 is
// reached only by a hand-built log: a change whose `from` is outside the
// accepted set makes its `to` current, the worktree holds that tree, so the
// snapshot equals the current tree; `correct`, `close --finished` and the
// re-review after a partial overrule are then each refused with exactly
// `TreeChanged`, launching and appending nothing. Guard: a snapshot in the
// accepted set but unlike the current tree is refused with `Drift` alone.
// The patch files' refusals are in change-patch-refusals.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync } from "node:fs"
import {
  ChangeAuthors,
  ChangeRecorded,
} from "../../src/domain/change-events.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import { Sha256 } from "../../src/domain/session.ts"
import * as twoFindings from "../fixtures/clients/codex-review-two-findings.ts"
import { attestedClose, attestedReview } from "./handoff-commands.ts"
import {
  afterClean,
  afterFindings,
  afterImplement,
  corrected,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { greeting, snapshotNow } from "./back-up-repository-fixtures.ts"
import { overruled } from "./rulings-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append, refusedFor } from "./session-steps.ts"

/** Writes `text` to the tracked `greeting.txt`. */
const writeGreeting = (harness: Harness, text: string) => {
  writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
}

/** A hand-built change of the open session from `from` to `to`. */
const handBuilt = (harness: Harness, from: Revision, to: Revision) =>
  Effect.gen(function* () {
    const sessionId = yield* sessionIdOf(harness)
    yield* append(harness, [
      new ChangeRecorded({
        sessionId,
        opId: OpId.make("op-hand-built"),
        by: ChangeAuthors.Owner,
        note: "Written into the log by hand.",
        from,
        to,
        paths: [],
        patchFile: `${harness.dir}/hand-built.patch`,
        patchDigest: Sha256.make("0".repeat(64)),
      }),
    ])
  })

/**
 * After `setup`, the worktree edited and a hand-built change from a tree
 * outside the accepted set to the edited tree: `command` is refused with
 * `TreeChanged` alone and launches no client.
 */
const outsideTheSet =
  (
    setup: (harness: Harness) => Effect.Effect<unknown, unknown>,
    command: (harness: Harness) => Effect.Effect<unknown, unknown>,
  ) =>
  (harness: Harness) =>
    Effect.gen(function* () {
      yield* setup(harness)
      writeGreeting(harness, "Edited outside the record.\n")
      const edited = yield* snapshotNow(harness)
      yield* handBuilt(harness, harness.base, edited)
      const launches = harness.client.launches.length
      yield* refusedFor(harness, command(harness), ["TreeChanged"])
      expect(harness.client.launches.length).toBe(launches)
    })

/** A review asking for two changes, one of them overruled. */
const overruledReview = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    yield* reviewed(harness, twoFindings.codexReviewTwoFindings)
    yield* overruled(harness, "F1", "The period is optional.")
  })

/**
 * Guard: a hand-built change from the reviewed tree to a real tree the
 * worktree does not hold; the snapshot, the reviewed tree, is accepted but
 * is not the current tree, so `correct` is refused with `Drift` alone.
 */
const acceptedButDrifted = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const reviewedTree = yield* snapshotNow(harness)
    const before = greeting(harness)
    writeGreeting(harness, "Another tree.\n")
    const other = yield* snapshotNow(harness)
    writeGreeting(harness, before)
    yield* handBuilt(harness, reviewedTree, other)
    yield* refusedFor(harness, corrected(harness), ["Drift"])
  })

describe("the accepted set's refusal (C6, dogfood-25)", () => {
  it.effect(
    "refuses correct with TreeChanged alone off a hand-built log",
    () =>
      withHarness(
        { repository: true },
        outsideTheSet(afterFindings, (harness) => corrected(harness)),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses close --finished with TreeChanged alone off a hand-built log",
    () =>
      withHarness(
        { repository: true },
        outsideTheSet(afterClean, attestedClose),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses the re-review with TreeChanged alone off a hand-built log",
    () =>
      withHarness(
        { repository: true },
        outsideTheSet(overruledReview, attestedReview),
      ),
    repositoryHarnessMillis,
  )
  it.effect(
    "guard: refuses Drift alone for an accepted tree that is not current",
    () => withHarness({ repository: true }, acceptedButDrifted),
    repositoryHarnessMillis,
  )
})
