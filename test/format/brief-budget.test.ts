// The byte budget of the review and correction briefs (finding F1 of
// review mxdl9zjt-ac9eg2). Each brief is one argument of the client's
// argv, so it may hold at most `maxBriefBytes` (131071) bytes of UTF-8, the
// limit the task review already keeps. Each patch is capped on its own at
// 32 KiB, so four patches near that cap would take the brief past the
// limit. `fittedBrief` shows patches as pointers, largest first and, among
// equal sizes, the later change first, until the brief fits; when it does
// not fit with every patch a pointer, it fails with the bytes of that
// brief, which Program refuses before batch I.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Result } from "effect"
import { TextEncoder } from "node:util"
import {
  ChangeAuthors,
  ChangeRecorded,
  PathChangeStatuses,
} from "../../src/domain/change-events.ts"
import { OpId, Revision } from "../../src/domain/ids.ts"
import { maxBriefBytes } from "../../src/domain/task-review.ts"
import { correctBrief, reviewBrief } from "../../src/format/brief.ts"
import { briefBytes, fittedBrief } from "../../src/format/brief-budget.ts"
import type {
  CorrectionChanges,
  ReviewChanges,
} from "../../src/format/brief-changes.ts"
import { inlinePatchMaxBytes } from "../../src/format/brief-patch.ts"
import { strictUtf8 } from "../../src/runtime/strict-utf8.ts"
import { hash, sessionId } from "../features/session-fixtures.ts"
import { reviewInput, tree } from "./brief-fixtures.ts"

const reviewed = Revision.make("9".repeat(40))

/** Change `k`, logged by the owner on `greeting.txt`. */
const change = (k: number) =>
  new ChangeRecorded({
    sessionId,
    opId: OpId.make(`op-c${String(k)}`),
    by: ChangeAuthors.Owner,
    note: `Hand edit ${String(k)}.`,
    from: reviewed,
    to: tree,
    paths: [{ path: "greeting.txt", status: PathChangeStatuses.Modified }],
    patchFile: `/state/s-1.op-c${String(k)}.change.patch`,
    patchDigest: hash,
  })

/** A patch of `count` lines of 81 bytes each, newline included. */
const patchOf = (count: number) =>
  new TextEncoder().encode(
    Arr.join(
      Arr.makeBy(count, () => `+${"x".repeat(79)}\n`),
      "",
    ),
  )

/** A task padded to `bytes` bytes, so the brief's other text is large. */
const taskOf = (bytes: number) => `${"t".repeat(bytes - 1)}\n`

/** Changes 1 to 4, with patches of the given line counts. */
const changesOf = (counts: ReadonlyArray<number>) =>
  Arr.map(counts, (count, i) => ({
    change: change(i + 1),
    patch: patchOf(count),
  }))

/** Review changes, none held, for `counts`. */
const reviewChanges = (counts: ReadonlyArray<number>): ReviewChanges => ({
  changes: changesOf(counts),
  utf8: strictUtf8,
  inTree: [],
  inStart: [],
})

/** The review brief over `task` for `logged`. */
const reviewOver = (task: string) => (logged: ReviewChanges) =>
  reviewBrief({ ...reviewInput, task, loggedChanges: logged })

/** The pointer line of change `k`. */
const pointerOf = (k: number) =>
  `Patch in the session record: \`/state/s-1.op-c${String(k)}.change.patch\``

/** How many fenced patches a brief holds. */
const fences = (brief: string) => brief.split("```diff\n").length - 1

/** The brief a fit gives, or a failure of the test. */
const fitted = (result: Result.Result<string, number>) =>
  Result.match(result, {
    onSuccess: (brief) => brief,
    onFailure: (bytes) => {
      expect.fail(`no fit: ${String(bytes)} bytes`)
      return ""
    },
  })

describe("the brief's byte budget (F1 of review mxdl9zjt-ac9eg2)", () => {
  it("is the task review's limit; every patch here is under its cap", () => {
    expect(maxBriefBytes).toBe(131_071)
    expect(patchOf(400).byteLength).toBeLessThanOrEqual(inlinePatchMaxBytes)
  })

  it("points the largest of four near-cap patches, then fits", () => {
    const render = reviewOver(taskOf(10_000))
    const logged = reviewChanges([396, 400, 399, 398])
    expect(briefBytes(render(logged))).toBeGreaterThan(maxBriefBytes)
    const brief = fitted(fittedBrief(logged, render))
    expect(briefBytes(brief)).toBeLessThanOrEqual(maxBriefBytes)
    expect(brief).toContain(pointerOf(2))
    for (const k of [1, 3, 4]) expect(brief).not.toContain(pointerOf(k))
    expect(fences(brief)).toBe(3)
    expect(brief).toBe(render({ ...logged, pointers: [OpId.make("op-c2")] }))
  })

  it("points the later change first among equal sizes", () => {
    const render = reviewOver(taskOf(10_000))
    const logged = reviewChanges([400, 400, 400, 400])
    const brief = fitted(fittedBrief(logged, render))
    expect(briefBytes(brief)).toBeLessThanOrEqual(maxBriefBytes)
    expect(brief).toContain(pointerOf(4))
    for (const k of [1, 2, 3]) expect(brief).not.toContain(pointerOf(k))
  })

  it("points nothing when the brief already fits", () => {
    const render = reviewOver(reviewInput.task)
    const logged = reviewChanges([400, 10])
    expect(fitted(fittedBrief(logged, render))).toBe(render(logged))
  })

  it("bounds the correction brief the same way", () => {
    const logged: CorrectionChanges = {
      changes: changesOf([396, 400, 399, 398]),
      utf8: strictUtf8,
      inTree: [],
    }
    const render = (given: CorrectionChanges) =>
      correctBrief({
        task: taskOf(10_000),
        rulings: [],
        findingsFile: "Wrong name.\n",
        priorHandoff: "Done.\n",
        tree,
        reviewedTree: reviewed,
        checkCommands: [],
        loggedChanges: given,
      })
    expect(briefBytes(render(logged))).toBeGreaterThan(maxBriefBytes)
    const brief = fitted(fittedBrief(logged, render))
    expect(briefBytes(brief)).toBeLessThanOrEqual(maxBriefBytes)
    expect(brief).toContain(pointerOf(2))
    expect(fences(brief)).toBe(3)
  })

  it("fails with the all-pointer brief's bytes when it is too large", () => {
    const render = reviewOver(taskOf(maxBriefBytes + 1))
    const logged = reviewChanges([400, 10])
    const allPointed = render({
      ...logged,
      pointers: [OpId.make("op-c1"), OpId.make("op-c2")],
    })
    expect(fittedBrief(logged, render)).toEqual(
      Result.fail(briefBytes(allPointed)),
    )
    expect(briefBytes(allPointed)).toBeGreaterThan(maxBriefBytes)
  })

  it("counts bytes of UTF-8 as an encoder writes them", () => {
    const encoder = new TextEncoder()
    for (const text of ["a", "é", "ࠀ", "￿", "\u{1f600}", "\ud800"])
      expect(briefBytes(text)).toBe(encoder.encode(text).byteLength)
  })
})
