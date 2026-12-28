// Shared steps of the `next` verdict tests: each verdict is the command's
// own, judged on the checks `status` read, or on the presumed checks alone
// where the command's log phase refuses (owner ruling R9 of dogfood-27).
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
import {
  type CommandChecks,
  SnapshotAwaited,
} from "../../src/features/command-checks.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import {
  listingReadingOf,
  logCheckFacts,
} from "../../src/features/check-facts.ts"
import { RunCheck, WaiveCheck } from "../../src/domain/session-commands.ts"
import { keptTargetOf } from "../../src/program/back-up.ts"
import { briefsIntact } from "../../src/program/brief-files.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import { reportsIntact } from "../../src/program/handoff-facts.ts"
import { next } from "../../src/program/next.ts"
import { digestsOf } from "../../src/program/recorded-files.ts"
import { keptStartOf } from "../../src/program/retry.ts"
import { statusObserved } from "../../src/program/status.ts"
import { type StatusObserved } from "../../src/program/status-report.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { type Harness } from "./session-harness-types.ts"
import {
  firstPhaseRefuses,
  isFinishedClose,
  orderedVerdict,
} from "./next-verdicts-order.ts"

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
 * The checks of `command`, built in this test from `status`'s reads, with
 * the snapshot awaited for every command, so no verdict judges a snapshot
 * (dogfood-22 owner ruling 6). Where the command's first phase refuses on
 * the presumed checks (`firstPhaseRefuses`, next-verdicts-order.ts), the
 * presumed checks alone: the command reports that phase's reasons only,
 * and `next` reports what the command reports (owner ruling R9 of
 * dogfood-27, which supersedes dogfood-14 owner ruling 2). Returns whether
 * that phase refused too. Since dogfood-55 (ruling 10) `overrule`'s rule
 * reads the open session's finding ledger as a fact, which this test
 * takes from `status`'s report, as `overrule` and `next` both read it.
 */
const ruledChecks = (
  command: SessionCommand,
  observed: StatusObserved,
  intact: boolean,
) => {
  const { state } = observed.report
  const provider = clientOf(command)
  const presumed: CommandChecks = {
    ...presumedChecks(provider, true, ruledFacts(command, observed)),
    snapshot: new SnapshotAwaited(),
    ledger: observed.report.findingLedger.entries,
  }
  const firstPhase = firstPhaseRefuses(command, state, presumed)
  const checks = firstPhase
    ? presumed
    : observedOver(presumed, command, observed, intact)
  return { checks, firstPhase }
}

/**
 * `presumed` with every observation as `status` read it; `close
 * --finished`'s first check reads no HEAD (dogfood-28 ruling 4).
 */
const observedOver = (
  presumed: CommandChecks,
  command: SessionCommand,
  observed: StatusObserved,
  intact: boolean,
): CommandChecks => {
  const { state } = observed.report
  const provider = clientOf(command)
  return {
    ...presumed,
    worktreeCheckPassed: observed.report.worktree.passed,
    head: Option.filter(observed.head, () => !isFinishedClose(command)),
    pinMatches: observed.report.pinsMatch[provider] === true,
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

/**
 * The check facts `status` read (dogfood-27 ruling 3): the configuration's
 * `checks`, the session's checks and waivers in the events status adopted,
 * and for `check` and `check waive` the listing status took.
 */
const ruledFacts = (command: SessionCommand, observed: StatusObserved) => {
  const { events, checksConfigured, checkListing, report } = observed
  const facts = logCheckFacts(checksConfigured, events, report.state)
  return Schema.is(RunCheck)(command) || Schema.is(WaiveCheck)(command)
    ? { ...facts, listing: listingReadingOf(events, checkListing) }
    : facts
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
 * Asserts that every verdict `next` shows over `context` is the command's
 * own: `allowed`'s on the checks `ruledChecks` builds, the log phase's
 * reasons alone where that phase refuses (owner ruling R9 of dogfood-27),
 * in the command's order for dogfood-28's three lines (`orderedVerdict`),
 * and that the `step-ended` lines are one per incomplete attempt `status`
 * shows, or the line saying there is none. A line whose command `skip`
 * accepts is not compared (none by default). Returns the verdicts.
 */
export const verdictsAreAllowed = (
  harness: Harness,
  context: StatusContext,
  skip: (command: SessionCommand) => boolean = () => false,
) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, context)
    const observed = yield* statusObserved(context)
    const intact = yield* intactOver(context, observed.report.state)
    const judged = Arr.filter(
      Arr.filter(summary.lines, Schema.is(JudgedCommand)),
      (line) => !skip(line.command),
    )
    const { state } = observed.report
    yield* Effect.forEach(judged, (line) => {
      const ruled = ruledChecks(line.command, observed, intact)
      const ordered = { context, stateDir: harness.dir, state, line, ...ruled }
      return Effect.map(
        orderedVerdict(ordered, (checks) =>
          shownAs(line.command, state, checks),
        ),
        (verdict) => {
          expect(line.verdict).toEqual(verdict)
        },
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
