// `next` compared with the actual command through Program (dogfood-27
// ruling 8; correction finding F10): at one prefix, `next`'s verdict on a
// line and what the command does when it runs on the same log, with the
// observations `next` presumes held constant (the lock free, `--attest`
// given, no drift, the files intact) and the one it observes, the process
// listing, given to the command as `next` read it. A refused command must
// be refused for the same reasons, by name and in order, and append
// nothing; an allowed one must get past its admission. A check that is not
// the step the test takes is stopped right after its admission, where it
// would draw its operation's id, so it appends nothing either.
import { expect } from "@effect/vitest"
import { Array as Arr, Effect, Exit, Match, Option, Schema } from "effect"
import { memberName } from "../../src/domain/member-name.ts"
import {
  JudgedCommand,
  type NextSummary,
  type NextVerdict,
} from "../../src/domain/next.ts"
import {
  CloseKinds,
  Review,
  type SessionCommand,
  SessionClose,
} from "../../src/domain/session.ts"
import { RunCheck } from "../../src/domain/session-commands.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { checkContextOf, checked } from "./check-harness.ts"
import { gateChecks } from "./check-gate-steps.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** A verdict as the test compares it: allowed, or refused by name. */
export type Judged =
  | { readonly allowed: true }
  | { readonly refused: ReadonlyArray<string> }
  | { readonly failed: string }

/** Allowed, the one way. */
const allowedJudged: Judged = { allowed: true }

/** `next`'s verdict as compared: either kind of allowed is allowed. */
const nextJudged = (verdict: NextVerdict): Judged =>
  Match.valueTags(verdict, {
    NextAllowed: () => allowedJudged,
    NextAllowedWithWaive: () => allowedJudged,
    NextRefused: (refused): Judged => ({ refused: refused.refusals }),
  })

/** Whether a command is `close --finished`. */
const isFinishedClose = (command: SessionCommand) =>
  Schema.is(SessionClose)(command) && command.how === CloseKinds.Finished

/** The lines the parity compares, by name. */
export const lines = {
  check: Schema.is(RunCheck),
  review: Schema.is(Review),
  close: isFinishedClose,
}

/** The verdict of the first line of `summary` whose command `guard` takes. */
const lineVerdict = (
  summary: NextSummary,
  guard: (command: SessionCommand) => boolean,
): Option.Option<NextVerdict> => {
  const judged = Arr.filter(summary.lines, Schema.is(JudgedCommand))
  const line = Arr.findFirst(judged, (each) => guard(each.command))
  return Option.map(line, (found) => found.verdict)
}

/**
 * What a run's exit says of its admission: allowed once it ran or `reached`
 * says it got past its admission, refused with `CommandRefused`'s reasons
 * by name, and otherwise failed, named so a mismatch shows the cause.
 */
const runJudged = (
  exit: Exit.Exit<unknown, unknown>,
  reached: { value: boolean },
): Judged => {
  const error = Exit.findErrorOption(exit)
  const refusal = Option.filter(error, Schema.is(CommandRefused))
  if (Exit.isSuccess(exit) || reached.value) return allowedJudged
  return Option.match(refusal, {
    onNone: (): Judged => ({ failed: String(exit) }),
    onSome: (refused): Judged => ({
      refused: Arr.map(refused.reasons, refusalName),
    }),
  })
}

/** A refusal's name, as `next` shows it. */
const refusalName = (reason: unknown): string =>
  memberName(Refusal.members, reason)

/**
 * Asserts that `next`'s verdict on the line `guard` takes, over `status`,
 * equals what `run` does on the same log; `reached` is set by a run stopped
 * right after its admission. A refused run appends nothing. Returns the
 * verdict compared.
 */
export const agreesWithRun = (
  harness: Harness,
  status: StatusContext,
  guard: (command: SessionCommand) => boolean,
  run: (reached: { value: boolean }) => Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const verdict = lineVerdict(yield* summaryOver(harness, status), guard)
    const before = yield* eventsOf(harness)
    const reached = { value: false }
    const judged = runJudged(yield* Effect.exit(run(reached)), reached)
    expect(Option.map(verdict, nextJudged)).toEqual(Option.some(judged))
    const after = yield* eventsOf(harness)
    expect("allowed" in judged ? before : after).toEqual(before)
    return judged
  })

/**
 * `tl check` admitted alone: the check's context over `harness` with the
 * process listing `status` reads, its operation's id replaced by a stop
 * that sets `reached`, so an admitted check appends nothing.
 */
export const checkAdmittedOnly = (
  harness: Harness,
  status: StatusContext,
  reached: { value: boolean },
) => {
  const newId = Effect.suspend(() => {
    reached.value = true
    return Effect.die("stopped after admission")
  })
  const { readProcesses } = status.capabilities
  const context = checkContextOf(harness, Option.some(gateChecks), {
    readProcesses,
    newId,
  })
  return checked(context)
}
