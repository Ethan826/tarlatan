// The brief's byte budget through Program (finding F1 of review
// mxdl9zjt-ac9eg2), with real snapshots. After a review asking for
// changes, four changes logged with `tl change`, each with a patch near the
// 32 KiB inline cap, would take the correction brief past `maxBriefBytes`
// (131071), the most one argument may hold. `correct` shows the largest
// patch as a pointer and launches with a brief within the limit. A brief
// too large even with every patch a pointer (here, from the owner's
// findings file) refuses `correct` with `BriefTooLarge` before batch I:
// with no waiver armed the log is unchanged and nothing launches.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { TextEncoder } from "node:util"
import { ChangeRecorded } from "../../src/domain/change-events.ts"
import { Intended } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { BriefTooLarge } from "../../src/program/session-errors.ts"
import { briefOf, launchedAt } from "./back-up-repository-fixtures.ts"
import {
  changed,
  fakeChangeGit,
  freshPatchScript,
  type PatchCall,
} from "./change-steps.ts"
import { recordedDraft, withNotes } from "./findings-draft-fixture.ts"
import {
  afterFindings,
  correctedFrom,
  eventsWhere,
  findingsFileOf,
} from "./handoff-steps.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** A patch of `count` lines of 81 bytes each, under the 32 KiB cap. */
const patchOf = (count: number) =>
  new TextEncoder().encode(
    Arr.join(
      Arr.makeBy(count, () => `+${"x".repeat(79)}\n`),
      "",
    ),
  )

/**
 * The owner's findings, the review's `draft` with the owner's notes
 * padding it to `bytes` bytes (dogfood-40a ruling 5: the file keeps the
 * draft's shape).
 */
const findingsOf = (draft: string, bytes: number) =>
  withNotes(draft, `${"f".repeat(bytes - withNotes(draft, "\n").length)}\n`)

/**
 * After a review, four changes, each a new file in the worktree, logged
 * with the patch read answering patches of `counts` lines.
 */
const fourChanges = (harness: Harness, counts: ReadonlyArray<number>) =>
  Effect.gen(function* () {
    yield* afterFindings(harness)
    const calls: Array<PatchCall> = []
    const script = freshPatchScript()
    const git = Option.some(fakeChangeGit(calls, script))
    return yield* Effect.forEach(counts, (count, k) =>
      Effect.suspend(() => {
        const path = `${harness.worktree.path}/f${String(k)}.txt`
        writeFileSync(path, `${String(k)}\n`)
        script.bytes = patchOf(count)
        return changed(harness, git)
      }),
    )
  })

/** The pointer line of a change's patch. */
const pointerTo = (patchFile: string) =>
  `Patch in the session record: \`${patchFile}\``

const pointsTheLargest = (harness: Harness) =>
  Effect.gen(function* () {
    yield* fourChanges(harness, [396, 400, 399, 398])
    const changes = yield* eventsWhere(harness, Schema.is(ChangeRecorded))
    expect(changes).toHaveLength(4)
    const draft = yield* recordedDraft(harness)
    writeFileSync(findingsFileOf(harness), findingsOf(draft, 10_000))
    yield* correctedFrom(harness, findingsFileOf(harness))
    const intent = yield* launchedAt(harness, Roles.Corrector, 0)
    const brief = yield* briefOf(harness, intent)
    expect(new TextEncoder().encode(brief).byteLength).toBeLessThanOrEqual(
      maxBriefBytes,
    )
    const pointed = Arr.map(changes, (change) =>
      brief.includes(pointerTo(change.patchFile)),
    )
    expect(pointed).toEqual([false, true, false, false])
    expect(brief.split("```diff\n")).toHaveLength(4)
  })

const refusesTooLarge = (harness: Harness) =>
  Effect.gen(function* () {
    yield* fourChanges(harness, [400])
    const draft = yield* recordedDraft(harness)
    writeFileSync(findingsFileOf(harness), findingsOf(draft, maxBriefBytes + 1))
    const before = yield* eventsOf(harness)
    const launches = harness.client.launches.length
    const exit = yield* Effect.exit(
      correctedFrom(harness, findingsFileOf(harness)),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    const error = Option.getOrUndefined(Exit.findErrorOption(exit))
    expect(Schema.is(BriefTooLarge)(error)).toBe(true)
    if (Schema.is(BriefTooLarge)(error)) {
      expect(error.limit).toBe(maxBriefBytes)
      expect(error.bytes).toBeGreaterThan(maxBriefBytes)
    }
    expect(yield* eventsOf(harness)).toEqual(before)
    expect(Arr.filter(before, Schema.is(Intended))).toHaveLength(2)
    expect(harness.client.launches.length).toBe(launches)
  })

describe("the brief's byte budget through correct (F1)", () => {
  it.effect(
    "shows the largest of four near-cap patches as a pointer and launches",
    () => withHarness({ repository: true }, pointsTheLargest),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses BriefTooLarge before batch I, the log unchanged",
    () => withHarness({ repository: true }, refusesTooLarge),
    repositoryHarnessMillis,
  )
})
