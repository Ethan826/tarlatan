// `AlreadyChecked` through Program (dogfood-26 ruling 3; design section
// 9): results are keyed by tree. A completed check (`Passed` or `Failed`)
// refuses another on the same tree unless `--again`; a `NotRun` (here an
// export that failed) does not; a changed configuration does not void the
// earlier check; a logged change moves to a tree no check covers; and a
// back-up or a retry to a checked tree finds that check again.
// Counterexamples:
// `NotRun` counted as completed; a project-wide rule.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import { Failed, NotRun, Passed } from "../../src/domain/check-endings.ts"
import { Finished } from "../../src/domain/events.ts"
import { Roles } from "../../src/domain/roles.ts"
import { CheckExportFailed } from "../../src/program/check-context.ts"
import { stepEnded } from "../../src/program/session.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { failAppendOf, retried } from "./retry-fixtures.ts"
import {
  backedUpTo,
  launchedAt,
  toAttemptOf,
} from "./back-up-repository-fixtures.ts"
import { changed } from "./change-steps.ts"
import {
  checkContextOf,
  checked,
  exitsOne,
  oneCommand,
} from "./check-harness.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"

/** Checks configured: one command. */
const configured = Option.some(oneCommand())

/** The refusal of a check, as its reasons' tags and op ids. */
const refusal = (context: Parameters<typeof checked>[0]) =>
  Effect.flip(checked(context))

const failedNeedsAgain = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const context = checkContextOf(harness, configured, { runEntry: exitsOne })
    const first = yield* checked(context)
    expect(first.outcome).toEqual(new Failed())
    expect(yield* refusal(context)).toMatchObject({
      reasons: [{ _tag: "AlreadyChecked", opId: first.opId }],
    })
    const again = yield* checked(context, true)
    expect(again.outcome).toEqual(new Failed())
    expect(again.tree).toBe(first.tree)
  })

const notRunDoesNotCount = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const broken = checkContextOf(harness, configured, {
      exportTree: () => Effect.fail(new CheckExportFailed({ reason: "x" })),
    })
    const first = yield* checked(broken)
    expect(first.outcome).toMatchObject({ _tag: "NotRun" })
    expect(first.outcome).toBeInstanceOf(NotRun)
    const second = yield* checked(checkContextOf(harness, configured))
    expect(second.outcome).toEqual(new Passed())
  })

const changedConfigurationStillChecked = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const first = yield* checked(checkContextOf(harness, configured))
    const other = Option.some(oneCommand(["sh", "-c", "exit 0"], 60))
    expect(yield* refusal(checkContextOf(harness, other))).toMatchObject({
      reasons: [{ _tag: "AlreadyChecked", opId: first.opId }],
    })
  })

const keyedByTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const context = checkContextOf(harness, configured)
    const first = yield* checked(context)
    writeFileSync(`${harness.worktree.path}/greeting.txt`, "By hand.\n")
    yield* changed(harness)
    const second = yield* checked(context)
    expect(second.tree).not.toBe(first.tree)
    expect(yield* refusal(context)).toMatchObject({
      reasons: [{ _tag: "AlreadyChecked", opId: second.opId }],
    })
    const implementation = yield* launchedAt(harness, Roles.Implementer, 0)
    yield* backedUpTo(harness, toAttemptOf(implementation))
    expect(yield* refusal(context)).toMatchObject({
      reasons: [{ _tag: "AlreadyChecked", opId: first.opId }],
    })
  })

const retriedToChecked = (harness: Harness) =>
  Effect.gen(function* () {
    yield* afterImplement(harness)
    const context = checkContextOf(harness, configured)
    const first = yield* checked(context)
    failAppendOf(harness, Schema.is(Finished))
    const crashed = yield* Effect.exit(reviewed(harness, codexReviewClean))
    expect(Exit.isFailure(crashed)).toBe(true)
    harness.inject.appendFails = Option.none()
    const review = yield* launchedAt(harness, Roles.Reviewer, 0)
    yield* stepEnded(harness.context, {
      opId: review.opId,
      grantId: review.grantId,
    })
    yield* retried(harness)
    expect(yield* refusal(context)).toMatchObject({
      reasons: [{ _tag: "AlreadyChecked", opId: first.opId }],
    })
  })

/** A test over a real repository. */
const inRepository = (
  name: string,
  steps: (harness: Harness) => Effect.Effect<void, unknown>,
) => {
  it.effect(
    name,
    () => withHarness({ repository: true }, steps),
    repositoryHarnessMillis,
  )
}

describe("AlreadyChecked by tree (dogfood-26 ruling 3)", () => {
  inRepository("needs --again after Failed", failedNeedsAgain)
  inRepository("does not count a NotRun", notRunDoesNotCount)
  inRepository(
    "still refuses after the configuration changed",
    changedConfigurationStillChecked,
  )
  inRepository(
    "refuses on a checked tree only, again after a back-up to it",
    keyedByTree,
  )
  inRepository("refuses after a retry to a checked tree", retriedToChecked)
})
