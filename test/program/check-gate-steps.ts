// Shared steps of the check gate's Program tests (dogfood-27): the session
// harness with a `checks` block configured for the session's commands and
// for status, `tl check` passing or failing through the stand-in run and
// `tl check waive`, an owner's edit logged with `tl change`, and the
// assertion that a command is refused for exactly these reasons with
// nothing appended.
import { expect } from "@effect/vitest"
import { Effect, Exit, Option, Schema } from "effect"
import { writeFileSync } from "node:fs"
import type { ChecksSetting } from "../../src/domain/check-endings.ts"
import type { Revision } from "../../src/domain/ids.ts"
import type { Refusal } from "../../src/features/command-rules.ts"
import { CheckRequired } from "../../src/features/command-refusals-check.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { changed } from "./change-steps.ts"
import {
  checkContextOf,
  checked,
  exitsOne,
  oneCommand,
  waived,
} from "./check-harness.ts"
import { eventsOf } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { failsWith } from "./session-steps.ts"

/** The block the gate tests configure: one command, `test`. */
export const gateChecks: ChecksSetting = oneCommand()

/**
 * `harness` with `checks` configured for its session commands and its
 * status, every other part shared, so the client queue, the trace and the
 * log stay the harness's own.
 */
export const withChecks = (
  harness: Harness,
  checks: Option.Option<ChecksSetting> = Option.some(gateChecks),
): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: { ...harness.context.settings, checks },
  },
  status: {
    ...harness.status,
    settings: { ...harness.status.settings, checks },
  },
})

/** `tl check` over `harness`, every entry exiting 0: `Passed`. */
export const checkPassed = (harness: Harness) =>
  checked(checkContextOf(harness, Option.some(gateChecks)))

/** `tl check` over `harness`, every entry exiting 1: `Failed`. */
export const checkFailed = (harness: Harness) =>
  checked(
    checkContextOf(harness, Option.some(gateChecks), { runEntry: exitsOne }),
  )

/** `tl check --again` over `harness`, every entry exiting 0. */
export const checkedAgain = (harness: Harness) =>
  checked(checkContextOf(harness, Option.some(gateChecks)), true)

/** `tl check waive` over `harness`. */
export const checkWaived = (harness: Harness) =>
  waived(checkContextOf(harness, Option.some(gateChecks)))

/**
 * Writes `text` to `name` in the worktree, a path the implementation never
 * touched, and logs it with `tl change --by owner`.
 */
export const editLogged = (harness: Harness, name: string, text: string) =>
  Effect.suspend(() => {
    writeFileSync(`${harness.worktree.path}/${name}`, text)
    return changed(harness)
  })

/** The open session as the log folds now. */
export const openSessionNow = (harness: Harness) =>
  Effect.flatMap(eventsOf(harness), (events) =>
    Effect.fromOption(openSessionOf(foldSession(events).state)),
  )

/** The open session's current tree as the log folds now. */
export const currentTreeOf = (harness: Harness) =>
  Effect.flatMap(openSessionNow(harness), (session) =>
    Effect.fromOption(session.currentTree),
  )

/** The gate's refusal of tree `tree`. */
export const requiredOn = (tree: Revision) => new CheckRequired({ tree })

/**
 * Asserts that `effect` fails with `CommandRefused` for exactly `reasons`,
 * in order, and appends nothing.
 */
export const refusedExactly = (
  harness: Harness,
  effect: Effect.Effect<unknown, unknown>,
  reasons: ReadonlyArray<Refusal>,
) =>
  Effect.gen(function* () {
    const before = yield* eventsOf(harness)
    const exit = yield* Effect.exit(effect)
    failsWith(exit, Schema.is(CommandRefused))
    const error = Exit.isFailure(exit)
      ? Option.getOrUndefined(Exit.findErrorOption(exit))
      : undefined
    expect(error).toMatchObject({ reasons })
    expect(yield* eventsOf(harness)).toEqual(before)
  })
