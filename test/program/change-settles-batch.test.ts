// `tl change --settles` with two findings, the first of which passes step
// 4 (dogfood-56 ruling 7, fact 3; review my95ox2f-f12lh8 F5), through
// Program over a disposable repository: after a review that raised F1 on
// `greeting.txt` and F2 on `farewell.txt`, a change to `greeting.txt` that
// settles F1 and F2 is refused with the one reason step 4 gives for F2,
// which names the finding and its path, and nothing is appended, no
// change ref is kept and no patch is published. Counterexample: step 4
// judging only the first finding, so that F1 is recorded alone or both.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { ChangeMissesFinding } from "../../src/features/command-rules.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import {
  changeKeeps,
  patches,
  raised,
  settling,
} from "./change-settles-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { type Harness } from "./session-harness-types.ts"

/** A review that raises F1 on `greeting.txt` and F2 on `farewell.txt`. */
const twoFiles = codexReview(
  "Two problems.\n\n```json\n" +
    '[{"id": "F1", "severity": "major", "file": "greeting.txt", ' +
    '"summary": "The greeting lacks a name."}, ' +
    '{"id": "F2", "severity": "minor", "file": "farewell.txt", ' +
    '"summary": "The farewell is missing."}]\n' +
    "```\n",
)

/** The reasons a refused settling change gives, whole. */
const refusalsOf = (exit: Exit.Exit<unknown, unknown>) =>
  Option.match(
    Option.filter(
      Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none(),
      Schema.is(CommandRefused),
    ),
    { onNone: () => [], onSome: (refused) => refused.reasons },
  )

const secondMissed = (harness: Harness) =>
  Effect.gen(function* () {
    const reviewOpId = yield* raised(harness, twoFiles)
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "Hello, Ada.\n")
    const before = yield* eventsOf(harness)
    const keeps = changeKeeps(harness)
    const exit = yield* Effect.exit(settling(harness, ["F1", "F2"], reviewOpId))
    expect(refusalsOf(exit)).toEqual([
      new ChangeMissesFinding({
        reviewOpId,
        findingId: "F2",
        path: "farewell.txt",
      }),
    ])
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(changeKeeps(harness)).toBe(keeps)
    expect(patches(harness)).toEqual([])
  })

describe("tl change --settles, a first finding that passes step 4", () => {
  it.effect(
    "refuses the second, and appends, keeps and publishes nothing",
    () => withHarness({ repository: true }, secondMissed),
    repositoryHarnessMillis,
  )
})
