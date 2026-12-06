// The change point's refs over a real repository (dogfood-22 owner ruling
// 3): `status` lists a recorded change ref as a `KeptAtChange` and one
// whose change failed before its record as an orphan; and `close
// --finished` deletes the session's change refs with its other refs.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { KeptAtChange } from "../../src/domain/kept-points.ts"
import { status } from "../../src/program/status.ts"
import { KeptRefsListed } from "../../src/program/status-entries.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { refsListed } from "./back-up-repository-fixtures.ts"
import { changed, fakeChangeGit, freshPatchScript } from "./change-steps.ts"
import {
  afterImplement,
  finished,
  reviewed,
  sessionIdOf,
} from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Writes a hand edit to the tracked `greeting.txt`. */
const handEdit = (harness: Harness, text: string) => {
  writeFileSync(`${harness.worktree.path}/greeting.txt`, text)
}

/** Whether a kept ref is a change's. */
const isChange = (ref: string) => ref.endsWith("/change")

/** Every ref status lists for the open session, with its point and mark. */
const listedRefs = (harness: Harness) =>
  Effect.gen(function* () {
    const shown = (yield* status(harness.status)).keptRefs
    expect(Schema.is(KeptRefsListed)(shown)).toBe(true)
    return Schema.is(KeptRefsListed)(shown)
      ? Arr.flatMap(shown.sessions, (session) => session.refs)
      : []
  })

const recordedAndOrphaned = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    handEdit(harness, "First hand edit.\n")
    const logged = yield* changed(harness)
    handEdit(harness, "Second hand edit.\n")
    const script = freshPatchScript()
    script.fails = true
    const failed = yield* Effect.exit(
      changed(harness, Option.some(fakeChangeGit([], script))),
    )
    expect(Exit.isFailure(failed)).toBe(true)
    const listed = yield* listedRefs(harness)
    const changeRefs = Arr.filter(listed, (entry) => isChange(entry.ref))
    expect(changeRefs).toHaveLength(2)
    const recorded = Arr.filter(changeRefs, (entry) =>
      entry.ref.includes(`/${logged.opId}/`),
    )
    expect(recorded).toMatchObject([
      {
        point: Option.some(new KeptAtChange({ opId: logged.opId })),
        tree: Option.some(logged.to),
        orphan: false,
      },
    ])
    const orphans = Arr.filter(changeRefs, (entry) => entry.orphan)
    expect(orphans).toHaveLength(1)
    expect(orphans[0]?.ref).not.toContain(`/${logged.opId}/`)
  })

const closeDeletesChangeRefs = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const sessionId = yield* sessionIdOf(harness)
    handEdit(harness, "Fixed before the review.\n")
    const logged = yield* changed(harness)
    expect(yield* refsListed(harness)).toContain(
      `refs/tarlatan/${sessionId}/${logged.opId}/change`,
    )
    yield* reviewed(harness, codexReviewClean)
    yield* finished(harness)
    const remaining = yield* refsListed(harness)
    const prefix = `refs/tarlatan/${sessionId}/`
    expect(Arr.filter(remaining, (ref) => ref.startsWith(prefix))).toEqual([])
  })

describe("the change point's refs", () => {
  it.effect(
    "a recorded change ref is a KeptAtChange; an unrecorded one is an orphan",
    () => withHarness({ repository: true }, recordedAndOrphaned),
    repositoryHarnessMillis,
  )
  it.effect(
    "close --finished deletes the change refs",
    () => withHarness({ repository: true }, closeDeletesChangeRefs),
    repositoryHarnessMillis,
  )
})
