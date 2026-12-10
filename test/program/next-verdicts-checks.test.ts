// Every verdict `next` reports is the command's own, phases included
// (dogfood-27 owner ruling R9, superseding dogfood-14's ruling 2), with a
// failing worktree check and with the brief changed and the reports
// intact. `next` also hashes each state file once (review 2 F4): a report
// replaced after its first read cannot give `status`'s integrity list and
// the verdicts two answers.
// Split from next-verdicts.test.ts; its full header is in
// next-verdicts-holds.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Match, Option, Schema } from "effect"
import { readdirSync, writeFileSync } from "node:fs"
import { JudgedCommand, NextAllowed } from "../../src/domain/next.ts"
import { implement } from "../../src/program/implement.ts"
import { WorktreeUnready } from "../../src/program/session-git.ts"
import { statusObserved } from "../../src/program/status.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { summaryOver, verdictsAreAllowed } from "./next-verdicts-fixtures.ts"
import { varied, changesAVerdict, refusalsOf } from "./next-verdicts-steps.ts"

/**
 * After implement, a worktree check that fails: `status` shows it failed, and
 * the verdicts read it.
 */
const worktreeCheckRefused = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const healthy = yield* verdictsAreAllowed(harness, harness.status)
    const failing = varied(harness, () => ({
      checkWorktree: () =>
        Effect.fail(new WorktreeUnready({ reason: "not locked" })),
    }))
    expect((yield* statusObserved(failing)).report.worktree.passed).toBe(false)
    const verdicts = yield* verdictsAreAllowed(harness, failing)
    expect(verdicts).not.toEqual(healthy)
    expect(
      Arr.some(verdicts, (verdict) =>
        refusalsOf(verdict).includes("WorktreeCheckFailed"),
      ),
    ).toBe(true)
  })

/**
 * After implement, its brief replaced and its report left intact: the verdicts
 * read the briefs.
 */
const briefChanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const healthy = yield* verdictsAreAllowed(harness, harness.status)
    const briefs = Arr.filter(readdirSync(harness.dir), (name) =>
      name.endsWith(".brief.md"),
    )
    expect(briefs).not.toEqual([])
    Arr.forEach(briefs, (name) => {
      writeFileSync(`${harness.dir}/${name}`, "Replaced.\n")
    })
    const shown = (yield* statusObserved(harness.status)).report
    expect(shown.reports).not.toEqual([])
    expect(
      Arr.every(
        shown.reports,
        (report) => report.rawIntact && report.handoffIntact,
      ),
    ).toBe(true)
    expect(Arr.some(shown.briefs, (brief) => !brief.briefIntact)).toBe(true)
    yield* changesAVerdict(harness, harness.status, healthy)
  })

/**
 * After implement, a state-file read that gives the bytes first and other
 * bytes afterwards: `status`'s integrity list sees the first read, and
 * `next`'s verdicts must too, so `review` stays allowed and every path is
 * read once.
 */
const readsEachFileOnce = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const reads = new Map<string, number>()
    const changing = varied(harness, (capabilities) => ({
      stateFiles: {
        ...capabilities.stateFiles,
        read: (path: string) =>
          Effect.suspend(() => {
            const count = (reads.get(path) ?? 0) + 1
            reads.set(path, count)
            return count === 1
              ? capabilities.stateFiles.read(path)
              : Effect.succeed(new Uint8Array([0]))
          }),
      },
    }))
    const summary = yield* summaryOver(harness, changing)
    expect(reads.size).toBeGreaterThan(0)
    expect([...reads.values()].every((count) => count === 1)).toBe(true)
    const reviewLine = Arr.findFirst(
      Arr.filter(summary.lines, Schema.is(JudgedCommand)),
      (line) =>
        Match.value(line.command).pipe(
          Match.tag("Review", () => true),
          Match.orElse(() => false),
        ),
    )
    expect(Option.map(reviewLine, (line) => line.verdict)).toEqual(
      Option.some(new NextAllowed()),
    )
  })

describe("next's verdicts are the command's, phases included", () => {
  it.effect("after implement, with the worktree check failing", () =>
    withHarness({}, worktreeCheckRefused),
  )
  it.effect(
    "after implement, with the brief changed and the reports intact",
    () => withHarness({}, briefChanged),
  )
})

describe("next reads each state file once", () => {
  it.effect("so status's integrity and the verdicts agree", () =>
    withHarness({}, readsEachFileOnce),
  )
})
