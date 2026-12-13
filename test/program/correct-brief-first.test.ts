// `correct` checks its brief's size before it publishes the findings copy
// (carried from dogfood-25, review 8's note; dogfood-26 ruling 9). With an
// owner's findings file too large for any brief to fit in one argument,
// `correct` is refused with `BriefTooLarge`, and the state directory holds
// exactly the files it held before: no findings copy. A correction that
// fits publishes its copy as before (a guard).
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema, String as Str } from "effect"
import { readdirSync } from "node:fs"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { BriefTooLarge } from "../../src/program/session-errors.ts"
import { draftFileAt } from "./findings-draft-fixture.ts"
import {
  afterFindings,
  correctedFrom,
  findingsFileOf,
  ownerFindings,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Whether a state file is a published findings copy. */
const isFindingsCopy = Str.endsWith(".findings.md")

/** The state directory's findings copies, by name, sorted. */
const copiesIn = (harness: Harness) =>
  Arr.sort(Arr.filter(readdirSync(harness.dir), isFindingsCopy), Str.Order)

/** Whether a state file is one of SQLite's, whose journal files come and go. */
const isStore = Str.includes(".sqlite")

/** Every file in the state directory but the stores', by name, sorted. */
const filesIn = (harness: Harness) =>
  Arr.sort(
    Arr.filter(readdirSync(harness.dir), (name) => !isStore(name)),
    Str.Order,
  )

const refusedPublishesNothing = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    // The draft, with the padding as the owner's notes (dogfood-40a ruling
    // 5: the file keeps the draft's shape).
    yield* draftFileAt(
      harness,
      findingsFileOf(harness),
      `${"x".repeat(maxBriefBytes)}\n`,
    )
    const before = filesIn(harness)
    const failure = yield* Effect.flip(
      correctedFrom(harness, findingsFileOf(harness)),
    )
    expect(Schema.is(BriefTooLarge)(failure)).toBe(true)
    expect(filesIn(harness)).toEqual(before)
    expect(copiesIn(harness)).toEqual([])
  })

const fittingPublishesCopy = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const findingsFile = yield* ownerFindings(harness)
    yield* correctedFrom(harness, findingsFile)
    expect(copiesIn(harness)).toHaveLength(1)
  })

describe("correct's brief before its findings copy (dogfood-26)", () => {
  it.effect(
    "publishes no copy when the brief is too large",
    () => withHarness({ repository: true }, refusedPublishesNothing),
    repositoryHarnessMillis,
  )
  it.effect(
    "guard: publishes the copy when the brief fits",
    () => withHarness({ repository: true }, fittingPublishesCopy),
    repositoryHarnessMillis,
  )
})
