// Dogfood-39 ruling 4, through Program: the stopped review's stopgap
// (dogfood-33 R3, dogfood-34) uses the one strict decoder. A Codex review
// that stops with the marker and two json blocks, the last one holding two
// findings (so the old decoder, which read the last block, would keep
// them), writes no incomplete-findings file, `status` shows no
// `incompleteReview` for it (as for a malformed block), and `correct`
// after it is refused `NoFindingsToCorrect`. With the same findings in one
// block, the file is written, `status` names it and `correct` runs, as
// before. Counterexamples: a lenient second decoder for the stopgap; a
// fixture whose last block is empty, which the old decoder also skips.
// New behavior for the doubled case, no base stub: at the base the file is
// written, so it fails at the file check; the one-block case is a
// regression guard.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option } from "effect"
import { existsSync, writeFileSync } from "node:fs"
import { status } from "../../src/program/status.ts"
import { codexReview } from "../fixtures/clients/codex-events.ts"
import { withHarness } from "./session-harness.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import type { Harness } from "./session-harness-types.ts"
import {
  codexStopped,
  keptPathOf,
  markedWith,
  tracedCorrection,
  twoFindingsBlock,
} from "./stop-correction-fixtures.ts"

/** The marker, an empty json block, then a block of two findings. */
const doubledStop = markedWith("```json\n[]\n```\n\n" + twoFindingsBlock)

/** The marker before the same two findings in one block. */
const singleStop = markedWith(twoFindingsBlock)

/** An owner's findings file, so `correct` reaches its state rule. */
const ownerFile = "# Findings\n\n## op-x:F1 (major)\n\nThe greeting.\n"

/** The failure an exit holds, if it failed. */
const failureOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? Exit.findErrorOption(exit) : Option.none()

const doubledKeepsNothing = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(doubledStop))
    const kept = yield* keptPathOf(harness, stopped.opId)
    expect(existsSync(kept)).toBe(false)
    const report = yield* status(harness.status)
    expect(report.incompleteReview).toEqual(Option.none())
    const file = `${harness.dir}/owner.md`
    writeFileSync(file, ownerFile)
    const exit = yield* Effect.exit(tracedCorrection(harness, file, []))
    expect(Option.getOrUndefined(failureOf(exit))).toMatchObject({
      _tag: "CommandRefused",
      reasons: [{ _tag: "NoFindingsToCorrect", review: stopped.opId }],
    })
  })

const singleKeepsFindings = (harness: Harness) =>
  Effect.gen(function* () {
    const stopped = yield* codexStopped(harness, codexReview(singleStop))
    const kept = yield* keptPathOf(harness, stopped.opId)
    expect(existsSync(kept)).toBe(true)
    const report = yield* status(harness.status)
    expect(
      Option.flatMap(report.incompleteReview, (shown) => shown.findingsFile),
    ).toEqual(Option.some(kept))
    const exit = yield* Effect.exit(tracedCorrection(harness, kept, []))
    expect(Exit.isSuccess(exit)).toBe(true)
  })

describe("the stopgap reads one json block (dogfood-39 ruling 4)", () => {
  it.effect(
    "two blocks: no kept file, no status view, correct refused",
    () => withHarness({ repository: true }, doubledKeepsNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "one block: the file is kept, status names it, correct runs",
    () => withHarness({ repository: true }, singleKeepsFindings),
    repositoryHarnessMillis,
  )
})
