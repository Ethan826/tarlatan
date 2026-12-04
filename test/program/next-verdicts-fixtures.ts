// Shared steps of the `next` verdict tests: each verdict is the command
// rules' own, built from the checks `status` read.
// Split from next-verdicts.test.ts; its full header is in
// next-verdicts-holds.test.ts.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Match, Option, Schema } from "effect"
import { type Client, Clients } from "../../src/domain/clients.ts"
import { Revision } from "../../src/domain/ids.ts"
import { memberName } from "../../src/domain/member-name.ts"
import {
  JudgedCommand,
  NextAllowed,
  NextAllowedWithWaive,
  NextRefused,
  NextSummary,
  type NextVerdict,
  NoIncompleteAttempt,
} from "../../src/domain/next.ts"
import { defaultRoleClients, Roles } from "../../src/domain/roles.ts"
import { type SessionCommand, StepEnded } from "../../src/domain/session.ts"
import type { SessionState } from "../../src/domain/session-state.ts"
import { allowed, Refusal } from "../../src/features/command-rules.ts"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { keptTargetOf } from "../../src/program/back-up.ts"
import { briefsIntact } from "../../src/program/brief-files.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import {
  presumedOnReviewedTree,
  reportsIntact,
} from "../../src/program/handoff-facts.ts"
import { next } from "../../src/program/next.ts"
import { digestsOf } from "../../src/program/recorded-files.ts"
import { keptStartOf } from "../../src/program/retry.ts"
import { presumedSnapshot } from "../../src/program/review.ts"
import { statusObserved } from "../../src/program/status.ts"
import { type StatusObserved } from "../../src/program/status-report.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { type Harness } from "./session-harness-types.ts"

/** A HEAD other than the one the harness's worktree check reads. */
export const movedHead = Revision.make("a".repeat(40))

/** `next`'s summary over `context`. */
export const summaryOver = (harness: Harness, context: StatusContext) =>
  Effect.flatMap(
    next({
      status: context,
      stateDir: harness.dir,
      present: regularFilePresent,
    }),
    (report) =>
      Effect.fromOption(Option.liftPredicate(report, Schema.is(NextSummary))),
  )

/**
 * The client `command` launches, as the ruling names it: the role's
 * default for a launch, the reviewer's for `task review` (dogfood-17 owner
 * ruling 6), Claude otherwise.
 */
const clientOf = (command: SessionCommand): Client =>
  Match.value(command).pipe(
    Match.tag("Implement", () => defaultRoleClients[Roles.Implementer]),
    Match.tag("Review", "TaskReview", () => defaultRoleClients[Roles.Reviewer]),
    Match.tag("Correct", () => defaultRoleClients[Roles.Corrector]),
    Match.orElse(() => Clients.Claude),
  )

/**
 * The checks of `command`, built in this test from `status`'s reads as owner
 * ruling 2 states them.
 */
const ruledChecks = (
  command: SessionCommand,
  observed: StatusObserved,
  intact: boolean,
): CommandChecks => {
  const { state } = observed.report
  const provider = clientOf(command)
  return {
    ...presumedChecks(provider, state),
    snapshot: Match.value(command).pipe(
      Match.tag("Review", () => presumedSnapshot(state)),
      Match.tag("Correct", "SessionClose", () => presumedOnReviewedTree(state)),
      Match.orElse(() => presumedChecks(provider, state).snapshot),
    ),
    worktreeCheckPassed: observed.report.worktree.passed,
    head: observed.head,
    pinMatches: observed.report.pinsMatch[provider],
    holds: observed.report.holds,
    reportsIntact: intact,
    keptStart: retryKeptStart(command, observed),
    keptTarget: Match.value(command).pipe(
      Match.tag("BackUp", (backUpCommand) =>
        keptTargetOf(observed.events, state, backUpCommand.target),
      ),
      Match.orElse(() => Option.none()),
    ),
  }
}

/** `retry`'s kept start as `retry` reads it; none for any other command. */
const retryKeptStart = (command: SessionCommand, observed: StatusObserved) =>
  Match.value(command).pipe(
    Match.tag("Retry", () =>
      keptStartOf(observed.events, observed.report.state),
    ),
    Match.orElse(() => Option.none()),
  )

/** What `allowed` answers, as the verdict `next` must show for it. */
const shownAs = (
  command: SessionCommand,
  state: SessionState,
  checks: CommandChecks,
): NextVerdict =>
  Match.valueTags(allowed(command, state, checks), {
    Allowed: (verdict): NextVerdict =>
      verdict.waiverStep ? new NextAllowedWithWaive() : new NextAllowed(),
    Refused: (refused): NextVerdict =>
      new NextRefused({
        refusals: Arr.map(refused.reasons, (reason) =>
          memberName(Refusal.members, reason),
        ),
      }),
  })

/**
 * Whether the open session's reports and briefs are intact, by the ruled
 * predicates over `context`.
 */
const intactOver = (context: StatusContext, state: SessionState) =>
  Effect.zipWith(
    Option.match(openSessionOf(state), {
      onNone: () => Effect.succeed(true),
      onSome: (session) => reportsIntact(digestsOf(context), session),
    }),
    briefsIntact(digestsOf(context), state),
    (reports, briefs) => reports && briefs,
  )

/**
 * Asserts that every verdict `next` shows over `context` is `allowed`'s,
 * and that the `step-ended` lines are one per incomplete attempt `status`
 * shows, or the line saying there is none. Returns the verdicts.
 */
export const verdictsAreAllowed = (harness: Harness, context: StatusContext) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, context)
    const observed = yield* statusObserved(context)
    const intact = yield* intactOver(context, observed.report.state)
    const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
    Arr.forEach(judged, (line) => {
      expect(line.verdict).toEqual(
        shownAs(
          line.command,
          observed.report.state,
          ruledChecks(line.command, observed, intact),
        ),
      )
    })
    const stepEnded = Arr.filter(
      Arr.map(judged, (line) => line.command),
      Schema.is(StepEnded),
    )
    expect(
      Arr.map(stepEnded, (ended) => ({
        opId: ended.opId,
        grantId: ended.grantId,
      })),
    ).toEqual(observed.report.incomplete)
    expect(Arr.some(summary.lines, Schema.is(NoIncompleteAttempt))).toBe(
      Arr.isReadonlyArrayEmpty(observed.report.incomplete),
    )
    return Arr.map(summary.lines, (line) =>
      Schema.is(JudgedCommand)(line) ? line.verdict : line,
    )
  })
