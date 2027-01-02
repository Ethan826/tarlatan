// Dogfood-34 rulings 1, 2 and 4 (task review F1, F2, F4, F5), through
// Program over a real repository: what `correct` refuses after an
// unusable review, each appending nothing and publishing nothing (no
// waiver is armed here, so the log is exactly as before). Without the
// marker, or with it only inside a fence, each with a block
// that decodes with findings and, once, a plausible kept file planted at
// the kept path: `WrongState`. With the marker and an empty, undecodable
// or missing block: `NoFindingsToCorrect`, whose message gives the
// back-up. A changed or missing handoff: `ReportsNotIntact`, once. A
// handoff that cannot be read for another reason: `StateFileFailed`, a
// failure. An unlogged edit after the stop: `TreeChanged`.
// Since 0.3.19 a quoted marker is one, so `correct` runs after it.
// Counterexamples: a fenced marker admitted; a quoted one refused;
// `WrongState` for a stop with no findings; two refusals for a changed
// handoff.
//
// New behavior: at the base (v0.3.3) the no-findings cases, the unreadable
// handoff and the unlogged edit are refused with `WrongState`, and a
// changed or missing handoff with `WrongState` beside `ReportsNotIntact`;
// the three marker-negative cases are regression guards that pass there.
// The base run needs a stub of `noFindingsToCorrectNext` in
// command-rules.ts, which the file imports.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { Success } from "../../src/domain/outcomes.ts"
import { BackUpToAttempt } from "../../src/domain/session-commands.ts"
import { noFindingsToCorrectNext } from "../../src/features/command-rules.ts"
import { sessionReviewRecovery } from "../../src/format/incomplete-notice.ts"
import { StateFileFailed } from "../../src/runtime/state-file-failure.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import { firstIntent, refusedFor } from "./session-steps.ts"
import {
  codexCrashed,
  codexStopped,
  handoffPathOf,
  keptPathOf,
  markedWith,
  stopReason,
  tracedCorrection,
  twoFindings,
  twoFindingsBlock,
} from "./stop-correction-fixtures.ts"

/** A message whose marker is inside a fence, before two findings. */
const fenced =
  "The brief says:\n\n```text\n" +
  `Review incomplete: ${stopReason}\n` +
  "```\n\n" +
  twoFindingsBlock

/** A message whose marker is quoted, before two findings. */
const quoted =
  `The brief says:\n\n> Review incomplete: ${stopReason}\n\n` + twoFindingsBlock

/** A message with two findings and no marker at all. */
const unmarked = `Two problems so far.\n\n${twoFindingsBlock}`

/** A plausible kept file, as the launch would have written it. */
const plantedKept = "# Findings\n\n## op-x:F1 (major)\n\nThe greeting.\n"

/**
 * The log appends, publications and client starts traced since the trace
 * was cleared; the settle step's ledger rows are not the command's.
 */
const appendsAndPublications = (harness: Harness) =>
  harness.trace.filter((entry) => entry.kind !== "ledger")

/** The failure an exit holds, if it failed. */
const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none()

/**
 * Runs `correct` from `file` and asserts it is refused for exactly
 * `reasons`, appending nothing and publishing nothing.
 */
const refusedWith = (
  harness: Harness,
  file: string,
  reasons: ReadonlyArray<string>,
) =>
  Effect.gen(function* () {
    harness.trace.length = 0
    yield* refusedFor(harness, tracedCorrection(harness, file, []), reasons)
    expect(appendsAndPublications(harness)).toEqual([])
  })

/** A crashed Codex review of `message`, then `correct` from its kept path. */
const crashedThenRefused =
  (message: string, plant: boolean) => (harness: Harness) =>
    Effect.gen(function* () {
      const stopped = yield* codexStopped(harness, codexCrashed(message))
      const kept = yield* keptPathOf(harness, stopped.opId)
      if (plant) writeFileSync(kept, plantedKept)
      yield* refusedWith(harness, kept, ["WrongState"])
    })

/** A crashed Codex review with a quoted marker, then `correct`, allowed. */
const quotedThenCorrected = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexCrashed(quoted))
    const kept = yield* keptPathOf(harness, stopped.opId)
    const corrected = yield* tracedCorrection(harness, kept, [])
    expect(corrected.outcome).toEqual(new Success())
  })

/**
 * A Codex review stopped by `message`, then `correct` from an owner's
 * file: refused with `NoFindingsToCorrect` alone, naming the review and
 * giving the back-up to the implement.
 */
const noFindingsRefused = (message: string) => (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(message))
    const implement = yield* firstIntent(harness)
    const file = `${harness.dir}/owner.md`
    writeFileSync(file, plantedKept)
    const before = yield* eventsOf(harness)
    harness.trace.length = 0
    const exit = yield* Effect.exit(tracedCorrection(harness, file, []))
    const backUp = new BackUpToAttempt({ opId: implement.opId })
    expect(Option.getOrUndefined(failureOf(exit))).toMatchObject({
      _tag: "CommandRefused",
      reasons: [
        {
          _tag: "NoFindingsToCorrect",
          review: stopped.opId,
          next: noFindingsToCorrectNext(sessionReviewRecovery(backUp)),
        },
      ],
    })
    expect(appendsAndPublications(harness)).toEqual([])
    expect(yield* eventsOf(harness)).toEqual(before)
  })

/** A stopped review whose handoff `change` alters before `correct`. */
const handoffChanged = (change: (path: string) => void) => (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    change(yield* handoffPathOf(harness, stopped.opId))
    yield* refusedWith(harness, kept, ["ReportsNotIntact"])
  })

/** Appends a line to the handoff. */
const appended = (path: string) => {
  writeFileSync(path, `${readFileSync(path, "utf8")}\nEdited after.\n`)
}

/**
 * Drops the marker's line from the handoff, so the edited text alone would
 * read as an unmarked review (mutation gap F2c: a fact taken off the
 * digest would add `WrongState` beside `ReportsNotIntact`).
 */
const markerDropped = (path: string) => {
  const text = readFileSync(path, "utf8")
  expect(text).toMatch(/^Review incomplete:/m)
  writeFileSync(path, text.replace(/^Review incomplete:[^\n]*\n/m, ""))
}

/** Removes the handoff. */
const removed = (path: string) => {
  rmSync(path, { recursive: false, force: false })
}

const unreadableFails = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    const handoff = yield* handoffPathOf(harness, stopped.opId)
    rmSync(handoff, { recursive: false, force: false })
    mkdirSync(handoff)
    const before = yield* eventsOf(harness)
    harness.trace.length = 0
    const exit = yield* Effect.exit(tracedCorrection(harness, kept, []))
    const failed = Option.exists(failureOf(exit), Schema.is(StateFileFailed))
    expect(failed).toBe(true)
    expect(appendsAndPublications(harness)).toEqual([])
    expect(yield* eventsOf(harness)).toEqual(before)
  })

const unloggedEditRefused = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(twoFindings))
    const kept = yield* keptPathOf(harness, stopped.opId)
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "Edited.\n")
    yield* refusedWith(harness, kept, ["TreeChanged"])
  })

/** The marker-negative messages, each with a block of two findings. */
const unmarkedRows: ReadonlyArray<readonly [string, string, boolean]> = [
  ["no marker", unmarked, false],
  ["no marker, a kept file planted", unmarked, true],
  ["the marker only inside a fence", fenced, false],
]

/** The marked messages whose block holds no finding. */
const emptyRows: ReadonlyArray<readonly [string, string]> = [
  ["an empty block", markedWith("```json\n[]\n```\n")],
  ["an undecodable block", markedWith("```json\n{not json\n```\n")],
  ["no block", markedWith("")],
]

/** The handoff changed, changed to drop the marker, then removed. */
const handoffRows: ReadonlyArray<readonly [string, (path: string) => void]> = [
  ["changed", appended],
  ["changed to drop the marker", markerDropped],
  ["missing", removed],
]

describe("correct after an unusable review is refused (dogfood-34)", () => {
  it.effect.each(unmarkedRows)(
    "with %s: WrongState",
    ([, message, plant]) =>
      withHarness({ repository: true }, crashedThenRefused(message, plant)),
    repositoryHarnessMillis,
  )
  it.effect(
    "but runs with the marker only inside a quote (0.3.19)",
    () => withHarness({ repository: true }, quotedThenCorrected),
    repositoryHarnessMillis,
  )
  it.effect.each(emptyRows)(
    "with the marker and %s: NoFindingsToCorrect",
    ([, message]) =>
      withHarness({ repository: true }, noFindingsRefused(message)),
    repositoryHarnessMillis,
  )
  it.effect.each(handoffRows)(
    "with the handoff %s: ReportsNotIntact once",
    ([, change]) => withHarness({ repository: true }, handoffChanged(change)),
    repositoryHarnessMillis,
  )
  it.effect(
    "fails with StateFileFailed when the handoff cannot be read",
    () => withHarness({ repository: true }, unreadableFails),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses an unlogged edit after the stop with TreeChanged",
    () => withHarness({ repository: true }, unloggedEditRefused),
    repositoryHarnessMillis,
  )
})
