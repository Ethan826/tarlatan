// Shared steps of the `rounds grant` tests: grants, a moved HEAD, the rounds
// after a correction and the limit a session folds to.
import { GrantRounds } from "../../src/domain/session-commands.ts"
import { Revision } from "../../src/domain/ids.ts"
import { String as Str, Option } from "effect"
import { type CommandChecks } from "../../src/features/command-checks.ts"
import { correctionLimit } from "../../src/features/correction-limit.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { approved, intended, finished, opId } from "./session-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"
import { Success, ChangesRequested } from "../../src/domain/outcomes.ts"
import { keptOnTreeA, twiceCorrected } from "./command-fixtures.ts"
import { KeptAtEnd } from "../../src/domain/kept-points.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"

export const grant = (count: number) => new GrantRounds({ count })

/** A HEAD that is not the fixtures' session base. */
export const movedHead = Revision.make(Str.repeat(40)("e"))

export const withMovedHead = (checks: CommandChecks): CommandChecks => ({
  ...checks,
  head: Option.some(movedHead),
})

/**
 * One more round after review `n` asked for changes: its handoff to the
 * corrector, the correction (attempt n + 1) with its end kept on treeA, so
 * the session's current tree stays known (dogfood-22), the handoff to the
 * reviewer and a review (attempt n + 2) that asks for changes again.
 */
export const roundAfter = (n: number): ReadonlyArray<ProjectEvent> => [
  approved(n, Roles.Corrector),
  intended(n + 1, Roles.Corrector),
  finished(n + 1, new Success()),
  keptOnTreeA(new KeptAtEnd({ opId: opId(n + 1) })),
  approved(n + 1, Roles.Reviewer),
  intended(n + 2, Roles.Reviewer),
  finished(n + 2, new ChangesRequested()),
]

/**
 * The fixtures' twice-corrected session (last review op-6), then `grants`,
 * then one round, then another.
 */
export const throughFourCorrections = (grants: ReadonlyArray<ProjectEvent>) => {
  const third = [...twiceCorrected, ...grants]
  const fourth = [...third, ...roundAfter(6)]
  const fifth = [...fourth, ...roundAfter(8)]
  return { third, fourth, fifth }
}

/** The open session's facts, or none. */
export const sessionOf = (
  log: ReadonlyArray<ProjectEvent>,
): Option.Option<OpenSession> => openSessionOf(foldSession(log).state)

/** The open session's correction limit, or none with no session open. */
export const limitOf = (
  log: ReadonlyArray<ProjectEvent>,
): Option.Option<number> => Option.map(sessionOf(log), correctionLimit)
