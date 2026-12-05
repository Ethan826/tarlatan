// `task review` environment: it runs with a session open, prints a start
// failure with the brief redacted, and refuses a linked Codex home.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Formatter, Schema } from "effect"
import {
  lstatSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import {
  LauncherRecorded,
  StepCostRecorded,
  TaskReviewIntended,
  TaskReviewLaunched,
  TaskReviewRecorded,
} from "../../src/domain/events.ts"
import { CodexHomeRefused } from "../../src/domain/codex-home.ts"
import { ClientStartFailed } from "../../src/domain/process.ts"
import { lineOf } from "../../src/features/session-line.ts"
import { foldSession } from "../../src/features/session.ts"
import {
  type CodexHomePaths,
  codexHomePaths,
} from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { eventsOf, withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import { refusedBefore, reviewedTask } from "./task-review-fixtures.ts"

const sessionUnchanged = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const before = yield* eventsOf(harness)
    yield* reviewedTask(harness, codexReviewClean)
    const after = yield* eventsOf(harness)
    const added = Arr.drop(after, Arr.length(before))
    expect(Arr.length(added)).toBe(5)
    expect(Schema.is(TaskReviewIntended)(added[0])).toBe(true)
    expect(Schema.is(LauncherRecorded)(added[1])).toBe(true)
    expect(Schema.is(TaskReviewLaunched)(added[2])).toBe(true)
    expect(Schema.is(TaskReviewRecorded)(added[3])).toBe(true)
    expect(Schema.is(StepCostRecorded)(added[4])).toBe(true)
    expect(foldSession(after).state).toEqual(foldSession(before).state)
    expect(lineOf(after)).toEqual(lineOf(before))
  })

/** A line of a private task, which no printed failure may quote. */
const privateLine = "The private plan: rotate the signing key on Friday."

/**
 * Owner ruling R4, F2: Codex cannot start, and the failure the CLI would
 * print in full keeps the program, the other arguments and the reason, but
 * names the brief's copy in place of the brief, so the task's text is not
 * printed. A failure that carried the argv as launched quotes the task.
 */
const startFailureRedacted = (harness: Harness) =>
  Effect.gen(function* () {
    writeFileSync(harness.taskFile, `${privateLine}\n`)
    harness.inject.startFails = true
    const failed = yield* Effect.flip(reviewedTask(harness, codexReviewClean))
    harness.inject.startFails = false
    const intended = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(TaskReviewIntended)),
    )
    const printed = Formatter.formatJson(failed, { space: 2 })
    expect(Schema.is(ClientStartFailed)(failed)).toBe(true)
    expect(printed).not.toContain(privateLine)
    expect(printed).not.toContain("You are the task reviewer")
    expect(printed).toContain("injected")
    expect(printed).toContain("--output-last-message")
    expect(
      Schema.is(ClientStartFailed)(failed) &&
        Arr.contains(failed.argv, `<brief: ${intended.brief.path}>`),
    ).toBe(true)
    expect(readFileSync(intended.brief.path, "utf8")).toContain(privateLine)
  })

/**
 * Correction 4, finding F4: a directory of the Codex home replaced by a
 * link to the real one, which still holds the login. `review` refuses
 * such a home with `CodexHomeRefused`; a task review that judged only the
 * login, which it does not inspect through a link, offered the login
 * command for the linked location with `CodexLoginMissing` instead.
 */
const linkedHome =
  (pick: (paths: CodexHomePaths) => string) => (harness: Harness) =>
    Effect.gen(function* () {
      const linked = pick(codexHomePaths(harness.dir))
      const moved = `${harness.dir}/moved-home-directory`
      renameSync(linked, moved)
      symlinkSync(moved, linked)
      yield* refusedBefore(
        harness,
        reviewedTask(harness, codexReviewClean),
        Schema.is(CodexHomeRefused),
      )
      expect(lstatSync(linked).isSymbolicLink()).toBe(true)
    })

describe("task review with a session open", () => {
  it.effect("runs and leaves the session's state and line unchanged", () =>
    withHarness({}, sessionUnchanged),
  )
})

describe("task review start failure", () => {
  it.effect(
    "prints the failure with the brief redacted and the diagnostic kept",
    () => withHarness({}, startFailureRedacted),
  )
})

describe("task review of a linked Codex home", () => {
  it.effect("refuses a link at codex-home as review does", () =>
    withHarness(
      {},
      linkedHome((paths) => paths.root),
    ),
  )
  it.effect("refuses a link at codex/ as review does", () =>
    withHarness(
      {},
      linkedHome((paths) => paths.codexHome),
    ),
  )
})
