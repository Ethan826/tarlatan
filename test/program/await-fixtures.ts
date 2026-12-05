// Test helper for `tl await` (dogfood-21): a fake of its two reads, each a
// script that hands out its steps in order and repeats its last, with an
// ordered trace of the calls; UTC listings with the recorded launcher in
// them or not; launcher records; and a run of `awaitOperation` forked
// under `TestClock`, so a test moves time and polls the fiber.
import { Effect, Exit, Option, Result } from "effect"
import { TestClock } from "effect/testing"
import { Clients } from "../../src/domain/clients.ts"
import { ProjectLogError } from "../../src/domain/events.ts"
import { OpId } from "../../src/domain/ids.ts"
import { LauncherRecorded } from "../../src/domain/launcher.ts"
import { ProcessReadFailed } from "../../src/domain/process.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import {
  type ReportedCost,
  StepCostRecorded,
} from "../../src/domain/step-cost.ts"
import { awaitOperation } from "../../src/program/await.ts"
import type { AwaitReads } from "../../src/program/await-reads.ts"

/** One read of the log: its events, or its failure. */
export type LogStep = Result.Result<
  ReadonlyArray<ProjectEvent>,
  ProjectLogError
>

/** One listing: its text, or its failure. */
export type ListingStep = Result.Result<string, ProcessReadFailed>

/** What the fake was asked, in order. */
export type Call = "log" | "ps"

/** The fake reads, their scripts (which a test may extend) and the trace. */
export interface FakeReads {
  readonly reads: AwaitReads<ProjectLogError>
  readonly log: Array<LogStep>
  readonly listings: Array<ListingStep>
  readonly trace: Array<Call>
}

/** The UTC listing's header. */
export const header = "  PID  PGID STAT STARTED                      COMMAND\n"

/** A UTC start text and its epoch seconds (a Thursday). */
export const startText = "Thu Dec  3 09:15:02 2026"
export const startSeconds = 1_796_289_302

/** The launcher pid the fixtures record. */
export const launcherPid = 4242

/** A listed row for `pid` in `state`, started at `start`. */
export const row = (pid: number, state = "S", start = startText) =>
  `${String(pid).padStart(5)} ${String(pid).padStart(5)} ` +
  `${state.padEnd(4)} ${start}     /bin/tl\n`

/** A UTC listing of `rows`. */
export const listingOf = (...rows: ReadonlyArray<string>) =>
  header + rows.join("")

/** A listing step whose text is `text`. */
export const listed = (text: string): ListingStep => Result.succeed(text)

/** A listing step that holds the launcher alive. */
export const alive = (pid = launcherPid): ListingStep =>
  Result.succeed(listingOf(row(pid)))

/** A listing step without the launcher. */
export const gone: ListingStep = Result.succeed(listingOf(row(1)))

/** A listing step that fails with `reason`. */
export const psFails = (reason: string): ListingStep =>
  Result.fail(new ProcessReadFailed({ reason }))

/** A log step holding `events`. */
export const logged = (...events: ReadonlyArray<ProjectEvent>): LogStep =>
  Result.succeed(events)

/** A log step that fails with `reason`. */
export const logFails = (reason: string): LogStep =>
  Result.fail(new ProjectLogError({ reason }))

/** The launcher record of `opId`, with a start unless given none. */
export const launcherOf = (
  opId: string,
  pid = launcherPid,
  startedAt: Option.Option<number> = Option.some(startSeconds),
) => new LauncherRecorded({ opId: OpId.make(opId), pid, startedAt })

/** A Claude cost record of `opId`. */
export const costOf = (opId: string, reported: ReportedCost) =>
  new StepCostRecorded({
    opId: OpId.make(opId),
    client: Clients.Claude,
    reported,
  })

/** The next step of a script: the first, or the last one repeated. */
const nextOf = <A>(steps: Array<A>): Option.Option<A> =>
  Option.fromNullishOr(steps.length > 1 ? steps.shift() : steps[0])

/**
 * The fake reads over `log` and `listings`. An empty listing script is a
 * `ps` that must not be called: calling it is a defect, and the trace
 * records the call.
 */
export const fakeReads = (
  log: ReadonlyArray<LogStep>,
  listings: ReadonlyArray<ListingStep> = [],
): FakeReads => {
  const fake: FakeReads = {
    log: [...log],
    listings: [...listings],
    trace: [],
    reads: {
      readEvents: Effect.suspend(() => {
        fake.trace.push("log")
        return Option.match(nextOf(fake.log), {
          onNone: () => Effect.die("the log script is empty"),
          onSome: Effect.fromResult,
        })
      }),
      readListing: Effect.suspend(() => {
        fake.trace.push("ps")
        return Option.match(nextOf(fake.listings), {
          onNone: () => Effect.die("ps must not be called"),
          onSome: Effect.fromResult,
        })
      }),
    },
  }
  return fake
}

/** The calls of `kind` in the trace. */
export const callsOf = (fake: FakeReads, kind: Call) =>
  fake.trace.filter((call) => call === kind).length

/**
 * `awaitOperation` over `fake` for `opId` (none for no op id) and
 * `timeoutSeconds`, forked, with the clock at 0 and its first round run.
 */
export const startedAwait = (
  fake: FakeReads,
  opId: Option.Option<string>,
  timeoutSeconds: Option.Option<number> = Option.none(),
) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.forkChild(awaitOf(fake, opId, timeoutSeconds))
    yield* TestClock.adjust(0)
    return fiber
  })

/** `awaitOperation` over `fake` for `opId` and `timeoutSeconds`. */
export const awaitOf = (
  fake: FakeReads,
  opId: Option.Option<string>,
  timeoutSeconds: Option.Option<number> = Option.none(),
) =>
  awaitOperation(fake.reads, {
    opId: Option.map(opId, (id) => OpId.make(id)),
    timeoutSeconds,
  })

/** `awaitOperation` run to its end with no time passing, as an exit. */
export const awaitedExit = (
  fake: FakeReads,
  opId: Option.Option<string>,
  timeoutSeconds: Option.Option<number> = Option.none(),
) => Effect.exit(awaitOf(fake, opId, timeoutSeconds))

/** The failure of an exit, or none. */
export const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.findErrorOption(exit)
