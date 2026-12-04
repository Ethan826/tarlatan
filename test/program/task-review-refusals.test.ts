// `task review` refusals: a task text holding a NUL, no reviewer login, no
// Codex home, a configured pin that is not the verified one or an installed
// Codex that is not the pin, a held restore, a missing task file, an include
// that is a directory or a FIFO, and a brief longer than one argument.
// Split from task-review.test.ts; its full header is in
// task-review-published.test.ts.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Schema } from "effect"
import {
  existsSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { spawnSync } from "node:child_process"
import { BackUpToOpen } from "../../src/domain/events.ts"
import { Clients } from "../../src/domain/clients.ts"
import { CodexLoginMissing } from "../../src/domain/codex-home.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import {
  NotARegularFile,
  TaskReviewBriefHasNul,
  TaskReviewBriefTooLarge,
} from "../../src/domain/task-review.ts"
import { memberName } from "../../src/domain/member-name.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import { backUp } from "../../src/program/back-up.ts"
import { codexHomePaths } from "../../src/program/codex-home.ts"
import { implement } from "../../src/program/implement.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { taskReview } from "../../src/program/task-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { opened } from "./session-steps.ts"
import {
  refusedBefore,
  reviewContext,
  reviewedTask,
} from "./task-review-fixtures.ts"

/** The reasons of a `CommandRefused` are exactly `tags`. */
const refusedWith = (tags: ReadonlyArray<string>) => (error: unknown) =>
  Schema.is(CommandRefused)(error) &&
  Arr.map(error.reasons, (reason) => memberName(Refusal.members, reason)).join(
    ",",
  ) === tags.join(",")

const noLogin = (harness: Harness) =>
  Effect.suspend(() => {
    rmSync(codexHomePaths(harness.dir).login, {
      recursive: false,
      force: false,
    })
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(CodexLoginMissing),
    )
  })

/**
 * Correction 2, finding F2: with no Codex home made at all, a review
 * refused for its missing login leaves no `codex-home` behind. A review
 * that prepared the home before it checked the login made the three
 * directories first.
 */
const noLoginNoHome = (harness: Harness) =>
  Effect.gen(function* () {
    const { root } = codexHomePaths(harness.dir)
    rmSync(root, { recursive: true, force: false })
    yield* refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(CodexLoginMissing),
    )
    expect(existsSync(root)).toBe(false)
  })

const pinUnverified = (harness: Harness) => {
  const context = reviewContext(harness)
  const unverified = {
    ...context,
    settings: {
      ...context.settings,
      pins: { ...context.settings.pins, [Clients.Codex]: "codex-cli 0.1.0" },
    },
  }
  return refusedBefore(
    harness,
    taskReview(unverified, { taskFile: harness.taskFile, includes: [] }),
    Schema.is(CodexPinUnverified),
  )
}

const installedNotPinned = (harness: Harness) => {
  const context = reviewContext(harness)
  const other = {
    ...context,
    capabilities: {
      ...context.capabilities,
      readClientVersion: (client: (typeof Clients)[keyof typeof Clients]) =>
        client === Clients.Codex
          ? Effect.succeed({
              exitCode: 0,
              stdout: "codex-cli 0.0.1\n",
              stderr: "",
            })
          : context.capabilities.readClientVersion(client),
    },
  }
  return refusedBefore(
    harness,
    taskReview(other, { taskFile: harness.taskFile, includes: [] }),
    refusedWith(["PinMismatch"]),
  )
}

const heldRestore = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    harness.restorerScript.results = [
      new RestoreIncomplete({ paths: ["greeting.txt"], messages: ["busy"] }),
    ]
    yield* Effect.exit(
      backUp(harness.context, {
        target: new BackUpToOpen(),
        keepCount: true,
        note: "Back.",
        attest: true,
      }),
    )
    harness.trace.length = 0
    harness.client.launches.length = 0
    yield* refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      refusedWith(["RestoreHeld"]),
    )
  })

const missingTask = (harness: Harness) =>
  refusedBefore(
    harness,
    reviewedTask(harness, codexReviewClean, `${harness.dir}/absent.md`),
    Schema.is(NotARegularFile),
  )

const directoryInclude = (harness: Harness) =>
  Effect.suspend(() => {
    mkdirSync(`${harness.dir}/plans`)
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [
        `${harness.dir}/plans`,
      ]),
      Schema.is(NotARegularFile),
    )
  })

const fifoInclude = (harness: Harness) =>
  Effect.suspend(() => {
    const fifo = `${harness.dir}/fifo`
    expect(
      spawnSync("/usr/bin/mkfifo", [fifo], { encoding: "utf8" }).status,
    ).toBe(0)
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean, harness.taskFile, [fifo]),
      (error) =>
        Schema.is(NotARegularFile)(error) &&
        error.path === `${realpathSync(harness.dir)}/fifo`,
    )
  })

/** A task longer than one argument may be: 140,000 bytes. */
const longTaskBytes = 140_000

const briefTooLarge = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(harness.taskFile, "a".repeat(longTaskBytes))
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      Schema.is(TaskReviewBriefTooLarge),
    )
  })

/**
 * A task whose text holds a NUL, which no argument of a process can carry
 * (correction 1, finding F3).
 */
const nulInTask = (harness: Harness) =>
  Effect.suspend(() => {
    writeFileSync(harness.taskFile, "Add a\u0000 greeting.\n")
    return refusedBefore(
      harness,
      reviewedTask(harness, codexReviewClean),
      (error) =>
        Schema.is(TaskReviewBriefHasNul)(error) &&
        error.taskPath === realpathSync(harness.taskFile),
    )
  })

describe("task review refusals", () => {
  it.effect("refuses a task whose text holds a NUL", () =>
    withHarness({}, nulInTask),
  )
  it.effect("refuses without the reviewer's Codex login", () =>
    withHarness({}, noLogin),
  )
  it.effect("refuses without a Codex home and makes none", () =>
    withHarness({}, noLoginNoHome),
  )
  it.effect(
    "refuses when the configured Codex pin is not the verified one",
    () => withHarness({}, pinUnverified),
  )
  it.effect("refuses when the installed Codex is not the configured pin", () =>
    withHarness({}, installedNotPinned),
  )
  it.effect("refuses under a held restore", () => withHarness({}, heldRestore))
  it.effect("refuses a missing task file", () => withHarness({}, missingTask))
  it.effect("refuses an include that is a directory", () =>
    withHarness({}, directoryInclude),
  )
  it.effect("refuses a FIFO include without opening it", () =>
    withHarness({}, fifoInclude),
  )
  it.effect("refuses a brief longer than one argument may be", () =>
    withHarness({}, briefTooLarge),
  )
})
