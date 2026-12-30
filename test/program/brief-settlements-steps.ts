// The steps the tests of settlements in the briefs share (dogfood-56
// ruling 14, fact 12): a session whose review raised F1 on
// `greeting.txt`, an edit of that file, `tl change --settles` with real
// git, and the line a brief lists for the settlement of F1.
// brief-settlements-launch.test.ts and brief-settlements-held.test.ts run
// them over a disposable repository.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { ChangeAuthors, ChangeNote } from "../../src/domain/change-events.ts"
import { ChangeRecorded } from "../../src/domain/events.ts"
import type { OpId } from "../../src/domain/ids.ts"
import { logChange } from "../../src/program/change.ts"
import { changeContextOf, realChangeGit } from "./change-steps.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** The evidence of the settlement of F1. */
export const evidence = "The greeting names Ada now."

/** The line a brief lists for F1 of review `reviewOpId`, settled. */
export const settlementLine = (reviewOpId: OpId) =>
  `- ${reviewOpId}:F1: "The greeting lacks a name."; ` +
  `evidence: ${JSON.stringify(evidence)}`

/** Writes `text` to `greeting.txt` in the worktree. */
export const greeting = (harness: Harness, text: string) => {
  writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
}

/**
 * `tl change --by coordinator --settles <each> --evidence <text>`, the
 * patch read by real git.
 */
export const settledBy = (
  harness: Harness,
  reviewOpId: OpId,
  findingIds: ReadonlyArray<string>,
  text = evidence,
) =>
  logChange(changeContextOf(harness, realChangeGit), {
    by: ChangeAuthors.Coordinator,
    note: ChangeNote.make("Named Ada by hand."),
    settles: findingIds.map((findingId) => ({ reviewOpId, findingId })),
    evidence: Option.some(ChangeNote.make(text)),
  })

/** A session whose review raised F1 on `greeting.txt`; that review's op. */
export const raised = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    return (yield* reviewed(harness)).opId
  })

/** The op of the last logged change, which its brief entry names. */
export const lastChangeOp = (harness: Harness) =>
  Effect.map(eventsOf(harness), (events) =>
    Option.match(Arr.last(events.filter(Schema.is(ChangeRecorded))), {
      onNone: () => expect.unreachable("a change was logged"),
      onSome: (change) => change.opId,
    }),
  )
