// Shared steps of dogfood-28's tests of `next` in the command's order
// (rulings 1 to 4): the tag-aware comparison with the command run through
// Program (ruling 7; F8 of review mxf1oz94-b5wl3p), which compares a typed
// failure's tag with the line's one reason, keeps the exact ordered reasons
// of a `CommandRefused` and checks that a refused run appends nothing; and
// a launch stopped once admitted. The variations the tests make to the
// harness are in next-order-harness.ts.
import { expect } from "@effect/vitest"
import {
  Array as Arr,
  Effect,
  Exit,
  Match,
  Option,
  Schema,
  String as Str,
} from "effect"
import {
  CodexHomeRefused,
  CodexLoginMissing,
} from "../../src/domain/codex-home.ts"
import { memberName } from "../../src/domain/member-name.ts"
import {
  JudgedCommand,
  type NextSummary,
  type NextVerdict,
} from "../../src/domain/next.ts"
import { CodexPinUnverified } from "../../src/domain/profiles.ts"
import type { SessionCommand } from "../../src/domain/session.ts"
import {
  GitCommandFailed,
  GitOutputUndecodable,
} from "../../src/domain/worktree-errors.ts"
import { Refusal } from "../../src/features/command-rules.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import type { StatusContext } from "../../src/program/status-context.ts"
import { summaryOver } from "./next-verdicts-fixtures.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"

/** A verdict as the tests compare it: allowed, or refused by name. */
export type Judged =
  | { readonly allowed: true }
  | { readonly refused: ReadonlyArray<string> }
  | { readonly failed: string }

/** Allowed, as compared. */
export const allowed: Judged = { allowed: true }

/** Refused for exactly `names`, in order, as compared. */
export const refused = (...names: ReadonlyArray<string>): Judged => ({
  refused: names,
})

/** The typed failures a line names by their tag (rulings 2 to 4). */
const taggedFailures = [
  CodexPinUnverified,
  CodexHomeRefused,
  CodexLoginMissing,
  GitCommandFailed,
  GitOutputUndecodable,
]

/** `next`'s verdict as compared: either kind of allowed is allowed. */
const nextJudged = (verdict: NextVerdict): Judged =>
  Match.valueTags(verdict, {
    NextAllowed: () => allowed,
    NextAllowedWithWaive: () => allowed,
    NextRefused: (judged): Judged => ({ refused: judged.refusals }),
  })

/**
 * What a run's exit says: allowed once it ran or `reached` says it got past
 * its admission; otherwise as its failure says ({@link errorJudged}).
 */
const runJudged = (
  exit: Exit.Exit<unknown, unknown>,
  reached: { value: boolean },
): Judged =>
  Exit.isSuccess(exit) || reached.value
    ? allowed
    : Option.match(Exit.findErrorOption(exit), {
        onNone: (): Judged => ({ failed: String(exit) }),
        onSome: (error) => errorJudged(error, String(exit)),
      })

/**
 * A run's typed failure as compared: refused with `CommandRefused`'s
 * reasons by name, in order; refused with the tag alone of a typed failure
 * a line names; otherwise failed, named by `shown` so a mismatch shows the
 * cause.
 */
const errorJudged = (error: unknown, shown: string): Judged => {
  const tagged = Option.liftPredicate(
    memberName(taggedFailures, error),
    Str.isNonEmpty,
  )
  return Schema.is(CommandRefused)(error)
    ? { refused: Arr.map(error.reasons, refusalName) }
    : Option.match(tagged, {
        onNone: (): Judged => ({ failed: shown }),
        onSome: (tag): Judged => ({ refused: [tag] }),
      })
}

/** A refusal's name, as `next` shows it. */
const refusalName = (reason: unknown): string =>
  memberName(Refusal.members, reason)

/** The first judged line of `summary` whose command `guard` takes. */
export const lineOf = (
  summary: NextSummary,
  guard: (command: SessionCommand) => boolean,
): Option.Option<JudgedCommand> =>
  Arr.findFirst(Arr.filter(summary.lines, Schema.is(JudgedCommand)), (line) =>
    guard(line.command),
  )

/**
 * Asserts that `next`'s verdict on the line `guard` takes, over `status`,
 * equals what `run` does on the same log, a typed failure compared by its
 * tag; `reached` is set by a run stopped once admitted. A refused run
 * appends nothing. Returns the verdict compared.
 */
export const agreesByTag = (
  harness: Harness,
  status: StatusContext,
  guard: (command: SessionCommand) => boolean,
  run: (reached: { value: boolean }) => Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const summary = yield* summaryOver(harness, status)
    const verdict = Option.map(lineOf(summary, guard), (line) => line.verdict)
    const before = yield* eventsOf(harness)
    const reached = { value: false }
    const judged = runJudged(yield* Effect.exit(run(reached)), reached)
    expect(Option.map(verdict, nextJudged)).toEqual(Option.some(judged))
    const after = yield* eventsOf(harness)
    expect("allowed" in judged ? before : after).toEqual(before)
    return judged
  })

/**
 * `context` with its operation's id replaced by a stop that sets `reached`,
 * so an admitted launch appends nothing (as check-gate-next-parity.ts
 * stops `tl check`).
 */
export const stoppedAtAdmission = (
  context: SessionContext,
  reached: { value: boolean },
): SessionContext => ({
  ...context,
  capabilities: {
    ...context.capabilities,
    newId: Effect.suspend(() => {
      reached.value = true
      return Effect.die("stopped after admission")
    }),
  },
})
