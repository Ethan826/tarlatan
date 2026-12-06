// The check every drift refusal through Program shares (dogfood-22 owner
// rulings 5 to 7, F1, F8; F4 of review mxbo0bws-gnuxa2): over a real
// repository, a hand edit to the tracked `greeting.txt`, and a command
// refused with exactly the expected reasons, its `Drift` naming the
// current tree, the worktree's snapshot and the one path, with nothing
// launched, appended, kept or written under `refs/tarlatan/`.
import { Array as Arr, Effect, Option, Schema } from "effect"
import { expect } from "@effect/vitest"
import { writeFileSync } from "node:fs"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"
import { Drift } from "../../src/features/command-rules.ts"
import {
  refsListed,
  refsWritten,
  snapshotNow,
} from "./back-up-repository-fixtures.ts"
import { reasonsOf } from "./drift-fixtures.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** Writes a hand edit to the tracked `greeting.txt`. */
export const handEdit = (harness: Harness, text = "Edited by hand.\n") => {
  writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
}

/** The one modified path a hand edit to `greeting.txt` differs in. */
export const greetingModified = [
  { path: "greeting.txt", status: PathChangeStatuses.Modified },
]

/**
 * Runs `effect` and expects it refused with exactly `tags`, the `Drift`
 * among them naming `current`, the worktree's snapshot and the greeting;
 * nothing appended or launched, no ref written by the keeper and the
 * refs under `refs/tarlatan/` as they were.
 */
export const driftRefuses = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
  tags: ReadonlyArray<string>,
  current: string,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const found = yield* snapshotNow(harness)
    const refsBefore = yield* refsListed(harness)
    const refCalls = harness.refGitCalls.length
    const reasons = reasonsOf(yield* Effect.exit(effect))
    expect(reasons).toMatchObject(Arr.map(tags, (tag) => ({ _tag: tag })))
    expect(
      Option.getOrUndefined(Arr.findFirst(reasons, Schema.is(Drift))),
    ).toMatchObject({
      current,
      found,
      paths: greetingModified,
      pathsBeyond: 0,
    })
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(harness.client.launches.length).toBe(launches)
    expect(refsWritten(harness.refGitCalls.slice(refCalls))).toEqual([])
    expect(yield* refsListed(harness)).toEqual(refsBefore)
  })
