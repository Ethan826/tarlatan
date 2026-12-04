// Every verdict `next` reports is the command rules' own (dogfood-14 owner
// ruling 2; review 2 F5, review 3 F1 and F4). For each line the test
// builds the checks from what `status` read, as the ruling states them,
// calls `allowed` itself and turns its answer into the verdict it must
// show, so a second table inside `nextVerdict` or `next` would disagree
// here. Every command is compared, `step-ended`, `retry` and `back-up`
// included, in sessions that vary each input the checks read: report
// integrity, brief integrity with the reports intact, the client's pin,
// the HEAD, a failing worktree check, the holds, an incomplete attempt,
// `retry` with and without a kept start, a back-up target with and
// without a kept tree, and a held back-up. Each varied input changes at
// least one verdict or tells two lines apart, so a `next` that ignored it
// fails. `next` also hashes each state file once (review 2 F4): a report
// replaced after its first read cannot give `status`'s integrity list and
// the verdicts two answers.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Match, Option, Schema } from "effect"
import { readdirSync, writeFileSync } from "node:fs"
import { type Client, Clients } from "../../src/domain/clients.ts"
import {
  Finished,
  Intended,
  ProjectLogError,
  StepEndedByOwner,
} from "../../src/domain/events.ts"
import { GrantId, OpId, Revision } from "../../src/domain/ids.ts"
import { Success } from "../../src/domain/outcomes.ts"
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
import { RestoreIncomplete } from "../../src/domain/restore.ts"
import { defaultRoleClients, Roles } from "../../src/domain/roles.ts"
import {
  BackUp,
  BackUpToAttempt,
  BackUpToOpen,
  Retry,
  type SessionCommand,
  StepEnded,
} from "../../src/domain/session.ts"
import type { SessionState } from "../../src/domain/session-state.ts"
import {
  allowed,
  type CommandChecks,
  Refusal,
} from "../../src/features/command-rules.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { backUp, keptTargetOf } from "../../src/program/back-up.ts"
import { briefsIntact } from "../../src/program/brief-files.ts"
import { presumedChecks } from "../../src/program/command-start.ts"
import {
  presumedOnReviewedTree,
  reportsIntact,
} from "../../src/program/handoff-facts.ts"
import { implement } from "../../src/program/implement.ts"
import { next } from "../../src/program/next.ts"
import { digestsOf } from "../../src/program/recorded-files.ts"
import { keptStartOf } from "../../src/program/retry.ts"
import { presumedSnapshot } from "../../src/program/review.ts"
import { WorktreeUnready } from "../../src/program/session-context.ts"
import { stepEnded } from "../../src/program/session.ts"
import {
  type StatusObserved,
  statusObserved,
} from "../../src/program/status.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { regularFilePresent } from "../../src/runtime/file-presence.ts"
import { eventsOf, type Harness, withHarness } from "./session-harness.ts"
import {
  append,
  failureHold,
  open,
  opened,
  quotaHold,
  tranche,
} from "./session-steps.ts"

/** A HEAD other than the one the harness's worktree check reads. */
const movedHead = Revision.make("a".repeat(40))

/** `next`'s summary over `context`. */
const summaryOver = (harness: Harness, context: StatusContext) =>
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

/** The checks of `command`, built in this test from `status`'s reads as owner ruling 2 states them. */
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

/** Whether the open session's reports and briefs are intact, by the ruled predicates over `context`. */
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
const verdictsAreAllowed = (harness: Harness, context: StatusContext) =>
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

/** `harness.status` with `change` applied to its capabilities. */
const varied = (
  harness: Harness,
  change: (
    capabilities: StatusContext["capabilities"],
  ) => Partial<StatusContext["capabilities"]>,
): StatusContext => ({
  ...harness.status,
  capabilities: {
    ...harness.status.capabilities,
    ...change(harness.status.capabilities),
  },
})

/** Asserts the verdicts over `context` are `allowed`'s and differ from `healthy`. */
const changesAVerdict = (
  harness: Harness,
  context: StatusContext,
  healthy: ReadonlyArray<unknown>,
) =>
  Effect.map(verdictsAreAllowed(harness, context), (verdicts) => {
    expect(verdicts).not.toEqual(healthy)
  })

/** The handoff files the harness's state directory holds. */
const handoffFiles = (harness: Harness) =>
  Arr.filter(readdirSync(harness.dir), (name) => name.endsWith(".handoff.md"))

const afterImplementVaried = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const healthy = yield* verdictsAreAllowed(harness, harness.status)
    yield* changesAVerdict(
      harness,
      varied(harness, () => ({
        checkWorktree: () => Effect.succeed(movedHead),
      })),
      healthy,
    )
    yield* changesAVerdict(
      harness,
      varied(harness, (capabilities) => ({
        readClientVersion: (client) =>
          client === Clients.Codex
            ? Effect.succeed({
                exitCode: 0,
                stdout: "codex-cli 0.0.1\n",
                stderr: "",
              })
            : capabilities.readClientVersion(client),
      })),
      healthy,
    )
    expect(handoffFiles(harness)).not.toEqual([])
    Arr.forEach(handoffFiles(harness), (name) => {
      writeFileSync(`${harness.dir}/${name}`, "Replaced.\n")
    })
    yield* changesAVerdict(harness, harness.status, healthy)
  })

const holdsVaried = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    yield* implement(harness.context, { waive: false })
    const healthy = yield* verdictsAreAllowed(harness, harness.status)
    yield* append(harness, [quotaHold(Clients.Codex)])
    const quota = yield* verdictsAreAllowed(harness, harness.status)
    expect(quota).not.toEqual(healthy)
    yield* append(harness, [failureHold])
    yield* changesAVerdict(harness, harness.status, quota)
  })

const incompleteAttempt = (harness: Harness) =>
  Effect.gen(function* () {
    yield* open(harness)
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    yield* Effect.exit(implement(harness.context, { waive: false }))
    harness.inject.appendFails = Option.none()
    const summary = yield* summaryOver(harness, harness.status)
    expect(
      Arr.filter(Arr.filter(summary.lines, Schema.is(JudgedCommand)), (line) =>
        Schema.is(StepEnded)(line.command),
      ),
    ).toHaveLength(1)
    yield* verdictsAreAllowed(harness, harness.status)
  })

/** The verdict `next` shows over `context` for the first command `guard` accepts, if it lists one. */
const verdictOf = (
  harness: Harness,
  context: StatusContext,
  guard: (command: SessionCommand) => boolean,
) =>
  Effect.map(summaryOver(harness, context), (summary) =>
    Option.map(
      Arr.findFirst(
        Arr.filter(summary.lines, Schema.is(JudgedCommand)),
        (line) => guard(line.command),
      ),
      (line) => line.verdict,
    ),
  )

/** The refusal tags of a verdict; none when it allows. */
const refusalsOf = (verdict: unknown): ReadonlyArray<string> =>
  Schema.is(NextRefused)(verdict) ? verdict.refusals : []

/** Whether `command` is a back-up to `target`'s tag and, for an attempt, its op. */
const backUpTo =
  (opId: Option.Option<OpId>) =>
  (command: SessionCommand): boolean =>
    Schema.is(BackUp)(command) &&
    Option.match(opId, {
      onNone: () => Schema.is(BackUpToOpen)(command.target),
      onSome: (op) =>
        Schema.is(BackUpToAttempt)(command.target) &&
        command.target.opId === op,
    })

/**
 * Opens a session and runs `implement` with batch F failing, so the
 * attempt stays incomplete with its start tree kept, then the owner's
 * `step-ended`: the session is interrupted with a start to retry.
 */
const endedImplement = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    harness.inject.appendFails = Option.some((events) =>
      events.some(Schema.is(Finished))
        ? Option.some(new ProjectLogError({ reason: "injected" }))
        : Option.none(),
    )
    expect(
      Exit.isFailure(
        yield* Effect.exit(implement(harness.context, { waive: false })),
      ),
    ).toBe(true)
    harness.inject.appendFails = Option.none()
    const intent = yield* Effect.fromOption(
      Arr.findFirst(yield* eventsOf(harness), Schema.is(Intended)),
    )
    yield* stepEnded(harness.context, {
      opId: intent.opId,
      grantId: intent.grantId,
    })
  })

/** After an owner-ended attempt whose start was kept: `retry` is allowed, as `allowed` says. */
const retryKeptStartRead = (harness: Harness) =>
  Effect.gen(function* () {
    yield* endedImplement(harness)
    const observed = yield* statusObserved(harness.status)
    expect(
      Option.isSome(keptStartOf(observed.events, observed.report.state)),
    ).toBe(true)
    yield* verdictsAreAllowed(harness, harness.status)
    expect(yield* verdictOf(harness, harness.status, Schema.is(Retry))).toEqual(
      Option.some(new NextAllowed()),
    )
  })

/** After an owner-ended attempt whose start was never kept: `retry` is refused with `NoKeptStart` alone. */
const retryWithoutKeptStart = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = OpId.make("op-old")
    const grantId = GrantId.make("g-old")
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role: Roles.Implementer, round: 0 },
        baseRevision: harness.base,
        grantId,
        client: Clients.Claude,
        waiverId: Option.none(),
      }),
      new StepEndedByOwner({ opId, grantId, endedAt: 1 }),
    ])
    const observed = yield* statusObserved(harness.status)
    expect(keptStartOf(observed.events, observed.report.state)).toEqual(
      Option.none(),
    )
    yield* verdictsAreAllowed(harness, harness.status)
    expect(yield* verdictOf(harness, harness.status, Schema.is(Retry))).toEqual(
      Option.some(new NextRefused({ refusals: ["NoKeptStart"] })),
    )
  })

/** After implement, a worktree check that fails: `status` shows it failed, and the verdicts read it. */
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

/** After implement, its brief replaced and its report left intact: the verdicts read the briefs. */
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
 * A finished implementation appended by hand, whose end tree was never
 * kept: its back-up line is refused with `NoKeptTree`, and the open's,
 * whose tree was kept, is not.
 */
const targetWithoutKeptTree = (harness: Harness) =>
  Effect.gen(function* () {
    yield* opened(harness)
    const opId = OpId.make("op-old")
    yield* append(harness, [
      new Intended({
        opId,
        tranche,
        step: { role: Roles.Implementer, round: 0 },
        baseRevision: harness.base,
        grantId: GrantId.make("g-old"),
        client: Clients.Claude,
        waiverId: Option.none(),
      }),
      new Finished({ opId, outcome: new Success(), endedAt: 1 }),
    ])
    expect(
      (yield* statusObserved(harness.status)).report.noKeptBackUpTree,
    ).toEqual([new BackUpToAttempt({ opId })])
    yield* verdictsAreAllowed(harness, harness.status)
    const toAttempt = yield* verdictOf(
      harness,
      harness.status,
      backUpTo(Option.some(opId)),
    )
    const toOpen = yield* verdictOf(
      harness,
      harness.status,
      backUpTo(Option.none()),
    )
    expect(Option.map(toAttempt, refusalsOf)).toEqual(
      Option.some(expect.arrayContaining(["NoKeptTree"])),
    )
    expect(Option.isSome(toOpen)).toBe(true)
    expect(
      Option.exists(toOpen, (verdict) =>
        refusalsOf(verdict).includes("NoKeptTree"),
      ),
    ).toBe(false)
  })

const heldBackUp = (harness: Harness) =>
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
    yield* verdictsAreAllowed(harness, harness.status)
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

describe("next's verdicts are allowed's, with the presumed checks", () => {
  it.effect(
    "after implement, with the HEAD moved, a pin mismatch and a replaced report",
    () => withHarness({}, afterImplementVaried),
  )
  it.effect("with a quota hold and then a failure hold", () =>
    withHarness({}, holdsVaried),
  )
  it.effect(
    "with an incomplete attempt: one step-ended line with its grant",
    () => withHarness({}, incompleteAttempt),
  )
  it.effect(
    "after an owner-ended attempt with its start kept: retry allowed",
    () => withHarness({}, retryKeptStartRead),
  )
  it.effect(
    "after an owner-ended attempt without a kept start: retry refused with NoKeptStart",
    () => withHarness({}, retryWithoutKeptStart),
  )
  it.effect("after implement, with the worktree check failing", () =>
    withHarness({}, worktreeCheckRefused),
  )
  it.effect(
    "after implement, with the brief changed and the reports intact",
    () => withHarness({}, briefChanged),
  )
  it.effect("with a back-up target whose tree was not kept", () =>
    withHarness({}, targetWithoutKeptTree),
  )
  it.effect("with a held back-up", () => withHarness({}, heldBackUp))
})

describe("next reads each state file once", () => {
  it.effect("so status's integrity and the verdicts agree", () =>
    withHarness({}, readsEachFileOnce),
  )
})
