// `next` with `checks` configured (dogfood-27 ruling 8): `check` is listed
// between `implement` and `review` and judged by `allowed` like every line:
// allowed before a check, `AlreadyChecked` after, allowed on a waived tree
// with no completed check, refused with the listing's reason for a live
// check and an unreadable listing; `review` and `close --finished`, where
// otherwise eligible, refused with `CheckRequired` until a check stands;
// the owed gate review allowed on a checked tree while close owes it. At
// each step every verdict equals the command rules' over the facts `next`
// observes (`verdictsAreAllowed`); check-gate-next-actual.test.ts compares
// the same verdicts with the actual commands run through Program
// (correction finding F10). Counterexamples: `next` and the command
// disagreeing; admission duplicated in Program.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option, Schema } from "effect"
import { OpId } from "../../src/domain/ids.ts"
import { ProcessReadFailed } from "../../src/domain/process.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextRefused,
  type NextSummary,
  type NextVerdict,
} from "../../src/domain/next.ts"
import {
  CloseKinds,
  Implement,
  Review,
  type SessionCommand,
  SessionClose,
} from "../../src/domain/session.ts"
import { RunCheck } from "../../src/domain/session-commands.ts"
import { CheckIntended } from "../../src/domain/check-events.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { claudeReviewClean } from "../fixtures/clients/claude-review.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import { launcherOf, launcherPid, listingOf, row } from "./await-fixtures.ts"
import {
  checkPassed,
  checkWaived,
  currentTreeOf,
  editLogged,
  withChecks,
} from "./check-gate-steps.ts"
import { claudeWhole, reviewedWith } from "./gate-steps.ts"
import { afterImplement, reviewed, sessionIdOf } from "./handoff-steps.ts"
import { summaryOver, verdictsAreAllowed } from "./next-verdicts-fixtures.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { append } from "./session-steps.ts"

const allowed = new NextAllowed()
const refused = (refusal: string) => new NextRefused({ refusals: [refusal] })

/** The verdict of the first line whose command `guard` accepts. */
const verdictOf = (
  summary: NextSummary,
  guard: (command: SessionCommand) => boolean,
): Option.Option<NextVerdict> => {
  const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
  const line = Arr.findFirst(judged, (each) => guard(each.command))
  return Option.map(line, (found) => found.verdict)
}

/** Whether a command is `close --finished`. */
const isFinishedClose = (command: SessionCommand) =>
  Schema.is(SessionClose)(command) && command.how === CloseKinds.Finished

/**
 * The verdicts of check, review and close --finished over `context`, after
 * asserting that every verdict is the rules' own.
 */
const verdicts = (harness: Harness, context: StatusContext) =>
  Effect.gen(function* () {
    yield* verdictsAreAllowed(harness, context)
    const summary = yield* summaryOver(harness, context)
    return {
      check: verdictOf(summary, Schema.is(RunCheck)),
      review: verdictOf(summary, Schema.is(Review)),
      close: verdictOf(summary, isFinishedClose),
    }
  })

/** The verdicts expected, each some. */
const expected = (
  check: NextVerdict,
  review: NextVerdict,
  close: NextVerdict,
) => ({
  check: Option.some(check),
  review: Option.some(review),
  close: Option.some(close),
})

/** The places of implement, check and review among the judged lines. */
const orderOf = (summary: NextSummary) => {
  const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
  const at = (guard: (command: SessionCommand) => boolean) =>
    judged.findIndex((line) => guard(line.command))
  return [
    at(Schema.is(Implement)),
    at(Schema.is(RunCheck)),
    at(Schema.is(Review)),
  ]
}

const throughTheCycle = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    const status = harness.status
    yield* afterImplement(harness)
    const [implement = -1, check = -1, review = -1] = orderOf(
      yield* summaryOver(harness, status),
    )
    expect([implement >= 0, check - implement, review - check]).toEqual([
      true,
      1,
      1,
    ])
    expect(yield* verdicts(harness, status)).toEqual(
      expected(
        allowed,
        refused("CheckRequired"),
        new NextRefused({ refusals: ["WrongState", "CheckRequired"] }),
      ),
    )
    yield* checkPassed(harness)
    expect(yield* verdicts(harness, status)).toEqual(
      expected(refused("AlreadyChecked"), allowed, refused("WrongState")),
    )
    yield* reviewed(harness, codexReviewClean)
    yield* editLogged(harness, "owner.txt", "By hand.\n")
    const changed = yield* verdicts(harness, status)
    expect([changed.check, changed.close]).toEqual([
      Option.some(allowed),
      Option.some(refused("CheckRequired")),
    ])
    yield* checkWaived(harness)
    const waived = yield* verdicts(harness, status)
    expect([waived.check, waived.close]).toEqual([
      Option.some(allowed),
      Option.some(allowed),
    ])
  })

const owedGate = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewedWith(harness, claudeWhole, claudeReviewClean)
    const owed = yield* verdicts(harness, harness.status)
    expect([owed.review, owed.close]).toEqual([
      Option.some(allowed),
      Option.some(refused("GateReviewOwed")),
    ])
  })

/** `harness`'s status with the process listing read by `read`. */
const listingBy = (
  harness: Harness,
  read: StatusContext["capabilities"]["readProcesses"],
): StatusContext => ({
  ...harness.status,
  capabilities: { ...harness.status.capabilities, readProcesses: read },
})

const listingRefusals = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    const intended = new CheckIntended({
      sessionId: yield* sessionIdOf(harness),
      opId: OpId.make("ck-live"),
      tree: yield* currentTreeOf(harness),
      setup: Option.none(),
      commands: [
        {
          name: "test",
          argv: ["true"],
          timeoutSeconds: 5,
          stopOnFailure: false,
        },
      ],
      again: false,
    })
    yield* append(harness, [intended, launcherOf("ck-live")])
    const live = listingBy(harness, () =>
      Effect.succeed(listingOf(row(launcherPid))),
    )
    expect((yield* verdicts(harness, live)).check).toEqual(
      Option.some(refused("CheckStillRunning")),
    )
    const unreadable = listingBy(harness, () =>
      Effect.fail(new ProcessReadFailed({ reason: "ps failed" })),
    )
    expect((yield* verdicts(harness, unreadable)).check).toEqual(
      Option.some(refused("ProcessListingUnreadable")),
    )
  })

describe("next with checks configured (dogfood-27 ruling 8)", () => {
  it.effect(
    "lists check and judges check, review and close as the rules do",
    () => withHarness({ repository: true }, throughTheCycle),
    repositoryHarnessMillis,
  )
  it.effect(
    "allows the owed gate review on a checked tree; close owes the gate",
    () => withHarness({ repository: true }, owedGate),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses check with the listing's reason",
    () => withHarness({ repository: true }, listingRefusals),
    repositoryHarnessMillis,
  )
})
